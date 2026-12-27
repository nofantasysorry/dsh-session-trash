import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const DAY_MS = 86_400_000
const INDEX_VERSION = 2

export class TrashError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'TrashError'
    this.code = code
    this.details = details
  }
}

async function pathExists(file) {
  try {
    await fs.lstat(file)
    return true
  } catch (error) {
    if (error && error.code === 'ENOENT') return false
    throw error
  }
}

function isPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return Boolean(error && error.code === 'EPERM')
  }
}

function errorInfo(error) {
  if (error instanceof TrashError) {
    return { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) }
  }
  const name = error && typeof error === 'object' && typeof error.name === 'string' ? error.name : ''
  switch (name) {
    case 'WorkspaceSessionDeleteUnsupportedError':
      return { code: 'UNSUPPORTED_BACKEND', message: 'The session backend does not support permanent deletion.' }
    case 'WorkspaceSessionDeleteOriginError':
      return { code: 'NOT_TOP_LEVEL', message: 'A subagent session is deleted together with the session that created it.' }
    case 'WorkspaceSessionDeleteFailedError':
      return { code: 'DELETE_FAILED', message: error instanceof Error ? error.message : 'The session could not be deleted.' }
    default:
      return { code: 'INTERNAL', message: error instanceof Error ? error.message : String(error) }
  }
}

function assertItemId(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new TrashError('INVALID_REQUEST', 'The trash item id is invalid.')
  }
}

function validateItem(item) {
  assertItemId(item && item.id)
  if (typeof item.sessionId !== 'string' || item.sessionId.length === 0
    || typeof item.workspaceId !== 'string'
    || typeof item.trashedAt !== 'number' || typeof item.purgeAt !== 'number'
    || !Array.isArray(item.memberIds) || !item.memberIds.every(id => typeof id === 'string')
    || !['pending', 'stored', 'restoring', 'deleting'].includes(item.state)) {
    throw new TrashError('CORRUPT_INDEX', 'The trash index contains an incomplete item.')
  }
}

async function readJson(file) {
  let text
  try {
    text = await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return undefined
    throw error
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new TrashError('CORRUPT_INDEX', 'The trash metadata is not valid JSON.')
  }
}

async function writeAtomic(file, value) {
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`
  let handle
  try {
    handle = await fs.open(temporary, 'w')
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await handle.sync()
    await handle.close()
    handle = undefined
    await fs.rename(temporary, file)
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    await fs.rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

/**
 * Recoverable trash over DSH's native session archive and deletion APIs.
 * Logs and workspace accounting stay in DSH; this engine stores only the
 * retention record and coordinates deferred permanent deletion.
 */
export class TrashEngine {
  constructor({ ctx, config = {}, env = process.env, now = () => Date.now(), logger = console }) {
    this.ctx = ctx
    this.config = config ?? {}
    this.env = env
    this.now = now
    this.logger = logger

    const days = this.config.retentionDays === undefined ? 30 : Number(this.config.retentionDays)
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      throw new TrashError('INVALID_CONFIG', 'retentionDays must be an integer from 1 through 3650.')
    }
    this.retentionDays = days
    this.retentionMs = days * DAY_MS

    // Archive markers and workspace accounting belong to one DSH profile.
    const stateBase = this.env.DSH_PROFILE_DIR || this.env.DSH_HOME || process.cwd()
    this.homeDir = path.resolve(this.config.stateDir ?? path.join(stateBase, 'session-trash'))
    this.indexPath = path.join(this.homeDir, 'index.json')
    this.lockPath = path.join(this.homeDir, '.lock')
    this.lockToken = undefined
    this.index = { version: INDEX_VERSION, items: [] }
    this.loaded = false
    this.disposed = false
    this.disabled = undefined
    this.queue = Promise.resolve()
  }

  /** Open the durable index and reconcile it with DSH before serving requests. */
  async init() {
    if (await this._legacyPointer()) {
      this.disabled = {
        code: 'LEGACY_TRASH',
        message: 'Session trash 1.x data was found. Restore its items with version 1.0.0 before using version 2.',
      }
      return
    }
    try {
      await fs.mkdir(this.homeDir, { recursive: true })
      this.lockToken = await this._acquireLock()
      const stored = await readJson(this.indexPath)
      if (stored !== undefined) {
        if (stored?.version !== INDEX_VERSION || !Array.isArray(stored.items)) {
          throw new TrashError('UNSUPPORTED_INDEX', 'The trash index was written by an unsupported version.')
        }
        for (const item of stored.items) validateItem(item)
        this.index = stored
      }
      this.loaded = true
      this._assertEnabled()
      await this._enqueue(() => this._reconcile())
    } catch (error) {
      this.disabled = errorInfo(error)
      this.logger.error?.('[session-trash] cannot open the trash:', error)
      await this._releaseLock().catch(() => {})
    }
  }

  async dispose() {
    this.disposed = true
    await this._releaseLock().catch(() => {})
  }

  async _legacyPointer() {
    const candidates = new Set([path.join(this.homeDir, 'roots.json')])
    for (const key of ['DSH_HOME', 'DSH_PROFILE_DIR']) {
      if (this.env[key]) candidates.add(path.join(path.resolve(this.env[key]), 'session-trash', 'roots.json'))
    }
    for (const candidate of candidates) {
      if (await pathExists(candidate)) return candidate
    }
    return undefined
  }

  async _acquireLock() {
    const token = randomUUID()
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const handle = await fs.open(this.lockPath, 'wx')
        try {
          await handle.writeFile(JSON.stringify({ pid: process.pid, token, at: Date.now() }), 'utf8')
        } finally {
          await handle.close()
        }
        return token
      } catch (error) {
        if (!error || error.code !== 'EEXIST') throw error
        let owner
        try {
          owner = JSON.parse(await fs.readFile(this.lockPath, 'utf8'))
        } catch {
          owner = undefined
        }
        if (owner && isPidAlive(owner.pid)) {
          throw new TrashError('IN_USE', 'Another running DeepSeek Harness instance is using this trash.')
        }
        if (attempt === 0) {
          await fs.rm(this.lockPath, { force: true })
          continue
        }
        throw new TrashError('IN_USE', 'The trash is locked by another process.')
      }
    }
    throw new TrashError('IN_USE', 'The trash is locked by another process.')
  }

  async _releaseLock() {
    const token = this.lockToken
    this.lockToken = undefined
    if (!token) return
    try {
      const owner = JSON.parse(await fs.readFile(this.lockPath, 'utf8'))
      if (owner?.token === token) await fs.rm(this.lockPath, { force: true })
    } catch {
      // A missing or already-retired lock is fine during teardown.
    }
  }

  _assertEnabled() {
    if (this.disabled) throw new TrashError(this.disabled.code || 'UNAVAILABLE', this.disabled.message || 'The trash is unavailable.')
    if (this.disposed) throw new TrashError('UNAVAILABLE', 'The trash service is stopping.')
    if (!this.loaded) throw new TrashError('UNAVAILABLE', 'The trash is not initialized.')
  }

  _enqueue(fn) {
    const result = this.queue.then(fn, fn)
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }

  async _persist() {
    this._assertEnabled()
    await writeAtomic(this.indexPath, this.index)
  }

  _findItem(id) {
    const item = this.index.items.find(candidate => candidate.id === id)
    if (!item) throw new TrashError('NOT_FOUND', 'The trash item no longer exists.')
    return item
  }

  _findItemBySession(sessionId) {
    return this.index.items.find(item => item.sessionId === sessionId)
  }

  _isLive(sessionId) {
    return Boolean(this.ctx.agents?.get?.(sessionId) || this.ctx.sessions?.get?.(sessionId))
  }

  _isLiveAny(sessionIds) {
    return sessionIds.some(id => this._isLive(id))
  }

  _workspaceFor(sessionId) {
    return this.ctx.workspaceRegistry.list().find(workspace => workspace.sessionIds.includes(sessionId))
  }

  async _rootExists(sessionId) {
    if (this._isLive(sessionId)) return true
    const persistence = this.ctx.sessionPersistence
    if (typeof persistence.stat === 'function') return Boolean(await persistence.stat(sessionId))
    return (await this._snapshots()).some(snapshot => snapshot?.header?.id === sessionId)
  }

  async _snapshots() {
    let snapshots
    try {
      snapshots = await this.ctx.sessionPersistence.list()
    } catch (error) {
      throw new TrashError('PERSISTENCE_READ_FAILED', `Cannot read persisted sessions: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (!Array.isArray(snapshots)) throw new TrashError('UNSUPPORTED_BACKEND', 'Session persistence returned an unsupported listing.')
    return snapshots
  }

  async _headerFor(sessionId) {
    const live = this.ctx.sessions?.get?.(sessionId)?.header
    if (live) return live
    return (await this._snapshots()).find(snapshot => snapshot?.header?.id === sessionId)?.header
  }

  /** The current DSH deletion set: the root, its subagent and side descendants. */
  async _deletionSet(rootId) {
    const headers = []
    for (const snapshot of await this._snapshots()) if (snapshot?.header) headers.push(snapshot.header)
    for (const session of this.ctx.sessions?.list?.() ?? []) if (session?.header) headers.push(session.header)
    const children = new Map()
    for (const header of headers) {
      if (typeof header.id !== 'string' || typeof header.parentSession !== 'string') continue
      if (header.origin !== 'subagent' && header.origin !== 'side') continue
      const list = children.get(header.parentSession)
      if (list) {
        if (!list.includes(header.id)) list.push(header.id)
      } else {
        children.set(header.parentSession, [header.id])
      }
    }
    const result = [rootId]
    const seen = new Set(result)
    for (let index = 0; index < result.length; index += 1) {
      for (const child of children.get(result[index]) ?? []) {
        if (seen.has(child)) continue
        seen.add(child)
        result.push(child)
      }
    }
    return result
  }

  _assertDeleteSupported() {
    const capabilities = this.ctx.sessionPersistence.capabilities?.()
    if (!capabilities || capabilities.delete !== true) {
      throw new TrashError('UNSUPPORTED_BACKEND', 'The session backend does not support permanent deletion.')
    }
  }

  move(sessionId, { displayTitle = '' } = {}) {
    return this._enqueue(() => this._move(sessionId, displayTitle))
  }

  async _move(sessionId, displayTitle) {
    this._assertEnabled()
    if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 500) {
      throw new TrashError('INVALID_REQUEST', 'A session id is required.')
    }
    if (this._findItemBySession(sessionId)) {
      throw new TrashError('ALREADY_IN_TRASH', 'This session is already in the trash.')
    }
    if (this.ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) {
      throw new TrashError('ALREADY_ARCHIVED', 'This session is already archived in DeepSeek Harness.')
    }
    const workspace = this._workspaceFor(sessionId)
    if (!workspace) throw new TrashError('NOT_IN_WORKSPACE', 'This session is not part of a workspace.')
    this._assertDeleteSupported()
    const header = await this._headerFor(sessionId)
    if (!header && !(await this._rootExists(sessionId))) {
      throw new TrashError('NOT_PERSISTED', 'This session does not exist yet.')
    }
    if (header?.origin === 'subagent') {
      throw new TrashError('NOT_TOP_LEVEL', 'A subagent session is moved together with its parent.')
    }

    const now = this.now()
    const item = {
      id: randomUUID(),
      sessionId,
      title: String(displayTitle || '').slice(0, 500),
      workspaceId: workspace.id,
      workspaceTitle: workspace.title,
      pinned: this.ctx.workspaceRegistry.pinnedSessionIds?.includes(sessionId) === true,
      trashedAt: now,
      purgeAt: now + this.retentionMs,
      state: 'pending',
      memberIds: await this._deletionSet(sessionId),
    }
    this.index.items.push(item)
    await this._persist()

    try {
      await this.ctx.workspaceRegistry.archiveSession(sessionId)
    } catch (error) {
      this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
      await this._persist().catch(() => {})
      if (error?.name === 'WorkspaceActiveSessionError' || /active/i.test(String(error?.message))) {
        throw new TrashError('SESSION_ACTIVE', 'The session is still running. Stop its work and try again.', {
          activity: error?.activity,
        })
      }
      if (error?.name === 'WorkspaceUnknownSessionError') {
        throw new TrashError('NOT_PERSISTED', 'This session no longer exists.')
      }
      throw error
    }
    item.state = 'stored'
    item.error = undefined
    await this._persist()
    return this._snapshotUnlocked()
  }

  restore(itemId) {
    return this._enqueue(() => this._restoreById(itemId))
  }

  async _restoreById(itemId) {
    this._assertEnabled()
    assertItemId(itemId)
    const item = this._findItem(itemId)
    const warnings = []
    item.state = 'restoring'
    item.error = undefined
    await this._persist()

    if (!(await this._rootExists(item.sessionId))) {
      await this.ctx.workspaceRegistry.unarchiveSession(item.sessionId).catch(() => {})
      this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
      await this._persist()
      throw new TrashError('NOT_FOUND', 'The session was permanently deleted before it could be restored.')
    }

    try {
      await this.ctx.workspaceRegistry.unarchiveSession(item.sessionId)
    } catch (error) {
      item.state = 'stored'
      item.error = errorInfo(error)
      await this._persist().catch(() => {})
      throw error
    }

    if (item.pinned) {
      try {
        await this.ctx.workspaceRegistry.pinSession(item.sessionId)
      } catch (error) {
        warnings.push({ code: 'PIN_NOT_RESTORED', message: error instanceof Error ? error.message : String(error) })
      }
    }
    const workspace = this.ctx.workspaceRegistry.get?.(item.workspaceId)
      ?? this.ctx.workspaceRegistry.list().find(candidate => candidate.id === item.workspaceId)
    if (!workspace || !workspace.sessionIds.includes(item.sessionId)) {
      warnings.push({
        code: 'RESTORED_UNGROUPED',
        message: 'The history was restored, but its workspace no longer accounts it.',
      })
    }

    this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
    await this._persist()
    return { ...this._snapshotUnlocked(), warnings }
  }

  deleteNow(itemId) {
    return this._enqueue(async () => {
      this._assertEnabled()
      assertItemId(itemId)
      const item = this._findItem(itemId)
      if (item.purgeRequestedAt === undefined) item.purgeRequestedAt = this.now()
      item.error = undefined
      await this._persist()
      await this._advance(item)
      return this._snapshotUnlocked()
    })
  }

  emptyTrash() {
    return this._enqueue(async () => {
      this._assertEnabled()
      const now = this.now()
      for (const item of this.index.items) {
        item.purgeRequestedAt ??= now
        item.error = undefined
      }
      await this._persist()
      await this._advanceAll()
      return this._snapshotUnlocked()
    })
  }

  async _purge(item) {
    item.state = 'deleting'
    item.error = undefined
    await this._persist()
    try {
      const deleted = await this.ctx.workspaceRegistry.deleteSession(item.sessionId)
      const gone = Array.isArray(deleted) ? deleted : []
      if (gone.includes(item.sessionId) || !(await this._rootExists(item.sessionId))) {
        this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
        await this._persist()
        return true
      }
      item.state = 'stored'
      item.error = { code: 'PARTIAL_DELETE', message: 'The session was not fully deleted. The item is kept for a retry.' }
      await this._persist()
      return false
    } catch (error) {
      const name = error && typeof error === 'object' ? error.name : ''
      if (name === 'WorkspaceUnknownSessionError' || !(await this._rootExists(item.sessionId))) {
        this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
        await this._persist()
        return true
      }
      item.state = 'stored'
      if (name === 'SessionAlreadyOwnedError' || name === 'WorkspaceSessionReleaseTimeoutError') {
        item.error = undefined
      } else {
        item.error = errorInfo(error)
      }
      await this._persist()
      return false
    }
  }

  async _advance(item) {
    if (item.state !== 'stored') return false
    const due = item.purgeRequestedAt !== undefined || this.now() >= item.purgeAt
    if (!due) return false
    const members = await this._deletionSet(item.sessionId)
    item.memberIds = members
    if (this._isLiveAny(members)) return false
    return this._purge(item)
  }

  async _advanceAll() {
    for (const item of [...this.index.items]) {
      if (!this.index.items.includes(item)) continue
      try {
        await this._advance(item)
      } catch (error) {
        item.state = 'stored'
        item.error = errorInfo(error)
        await this._persist().catch(() => {})
        this.logger.warn?.(`[session-trash] maintenance failed for ${item.sessionId}:`, error)
      }
    }
  }

  async _reconcile() {
    const archived = new Set(this.ctx.workspaceRegistry.archivedSessionIds ?? [])
    let changed = false
    for (const item of [...this.index.items]) {
      const stillArchived = archived.has(item.sessionId)
      const exists = stillArchived || await this._rootExists(item.sessionId)
      let next = item.state
      if (item.state === 'pending' || item.state === 'restoring') {
        next = stillArchived && exists ? 'stored' : 'remove'
      } else if (item.state === 'stored') {
        next = stillArchived && exists ? 'stored' : 'remove'
      } else if (item.state === 'deleting') {
        next = exists ? 'stored' : 'remove'
      }
      if (next === item.state) continue
      changed = true
      if (next === 'remove') {
        this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
      } else {
        item.state = next
      }
    }
    if (changed) await this._persist()
    return changed
  }

  /** Re-read DSH's archive state after an external unarchive or deletion. */
  reconcile() {
    return this._enqueue(async () => {
      if (this.disabled || this.disposed || !this.loaded) return
      await this._reconcile()
    })
  }

  /**
   * DSH is about to make this session available again. Cancel the item before
   * the archive marker disappears so a requested purge cannot race the user.
   * The Host listener must not return this promise to the parallel event.
   */
  onUnarchiving(sessionId) {
    return this._enqueue(async () => {
      if (this.disabled || this.disposed || !this.loaded) return
      const item = this._findItemBySession(sessionId)
      if (!item) return
      this.index.items = this.index.items.filter(candidate => candidate.id !== item.id)
      await this._persist()
    })
  }

  /** Retry deferred deletion and automatic expiry. Safe to call periodically. */
  tick() {
    return this._enqueue(async () => {
      if (this.disabled || this.disposed || !this.loaded) return
      await this._reconcile()
      await this._advanceAll()
    })
  }

  snapshot() {
    return this._enqueue(async () => this._snapshotUnlocked())
  }

  _snapshotUnlocked() {
    if (this.disabled) {
      return {
        available: false,
        error: this.disabled,
        retentionDays: this.retentionDays,
        items: [],
      }
    }
    const now = this.now()
    const items = this.index.items.map(item => {
      const live = this._isLiveAny(item.memberIds) || this._isLive(item.sessionId)
      const due = item.purgeRequestedAt !== undefined || now >= item.purgeAt
      let status = item.state
      if (item.error) status = 'error'
      else if (item.state === 'pending' || item.state === 'restoring') status = 'pending'
      else if (item.state === 'deleting') status = 'purging'
      else if (item.state === 'stored' && due) status = live ? 'awaiting-live' : 'purging'
      return {
        id: item.id,
        sessionId: item.sessionId,
        title: item.title || item.sessionId,
        workspaceTitle: item.workspaceTitle || '',
        trashedAt: item.trashedAt,
        purgeAt: item.purgeAt,
        purgeRequested: item.purgeRequestedAt !== undefined,
        status,
        live,
        pinned: item.pinned,
        error: item.error,
      }
    })
    items.sort((a, b) => b.trashedAt - a.trashedAt)
    return {
      available: true,
      retentionDays: this.retentionDays,
      items,
    }
  }
}

export const internals = { DAY_MS, pathExists, errorInfo }
