import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { TrashEngine } from '../lib/trash-engine.js'

const DAY = 86_400_000

function failure(name, message = name) {
  const error = new Error(message)
  error.name = name
  return error
}

async function fixture(t, { deleteSupported = true } = {}) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-session-trash-test-'))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const stateDir = path.join(base, 'state')
  const headers = new Map()
  const live = new Set()
  const active = new Set()
  const archived = new Set()
  const pinned = []
  const workspaces = []
  const hooks = {}
  const nativeDeletes = []
  let failNextDelete
  let partialDelete = false
  let clock = Date.UTC(2026, 0, 1)

  function addSession(id, header = {}) {
    headers.set(id, { id, createdAt: 1, cwd: base, ...header })
  }

  function known(id) {
    return headers.has(id) || live.has(id)
  }

  function forget(id, gone) {
    headers.delete(id)
    archived.delete(id)
    gone.push(id)
  }

  function removeReferences(gone) {
    for (const id of gone) {
      const pin = pinned.indexOf(id)
      if (pin >= 0) pinned.splice(pin, 1)
      for (const workspace of workspaces) workspace._remove(id)
    }
  }

  function deletionSet(rootId) {
    const all = [...headers.values(), ...[...live].filter(id => !headers.has(id)).map(id => ({ id }))]
    const children = new Map()
    for (const header of all) {
      if (typeof header.parentSession !== 'string') continue
      if (header.origin !== 'subagent' && header.origin !== 'side') continue
      const list = children.get(header.parentSession) ?? []
      if (!list.includes(header.id)) list.push(header.id)
      children.set(header.parentSession, list)
    }
    const result = [rootId]
    for (let index = 0; index < result.length; index += 1) {
      for (const child of children.get(result[index]) ?? []) if (!result.includes(child)) result.push(child)
    }
    return result
  }

  function addWorkspace(id, title, sessionIds) {
    const members = [...sessionIds]
    const workspace = {
      id,
      title,
      get sessionIds() { return [...members] },
      async detachSession(sessionId) {
        const index = members.indexOf(sessionId)
        if (index >= 0) members.splice(index, 1)
      },
      async attachSession(sessionId) {
        if (!members.includes(sessionId)) members.unshift(sessionId)
      },
      async insertSessionBefore(sessionId, beforeSessionId) {
        const from = members.indexOf(sessionId)
        if (from < 0) throw new Error('not attached')
        members.splice(from, 1)
        if (beforeSessionId === undefined) members.push(sessionId)
        else {
          const to = members.indexOf(beforeSessionId)
          if (to < 0) throw new Error('anchor missing')
          members.splice(to, 0, sessionId)
        }
      },
      _remove(sessionId) {
        const index = members.indexOf(sessionId)
        if (index >= 0) members.splice(index, 1)
      },
    }
    workspaces.push(workspace)
    return workspace
  }

  const registry = {
    get archivedSessionIds() { return [...archived] },
    get pinnedSessionIds() { return [...pinned] },
    list: () => [...workspaces],
    get: id => workspaces.find(workspace => workspace.id === id),
    async archiveSession(sessionId) {
      if (active.has(sessionId)) {
        const error = failure('WorkspaceActiveSessionError', 'the session is active (turn)')
        error.activity = [{ kind: 'turn' }]
        throw error
      }
      if (!known(sessionId)) throw failure('WorkspaceUnknownSessionError', `unknown session ${sessionId}`)
      if (archived.has(sessionId)) return
      archived.add(sessionId)
      const pin = pinned.indexOf(sessionId)
      if (pin >= 0) pinned.splice(pin, 1)
    },
    async unarchiveSession(sessionId) {
      if (!archived.has(sessionId)) return
      await hooks.onUnarchiving?.(sessionId)
      archived.delete(sessionId)
    },
    async pinSession(sessionId) {
      if (!known(sessionId)) throw failure('WorkspaceUnknownSessionError', `unknown session ${sessionId}`)
      if (archived.has(sessionId)) throw failure('WorkspaceArchivedSessionPinError', 'archived sessions cannot be pinned')
      if (!pinned.includes(sessionId)) pinned.unshift(sessionId)
    },
    async deleteSession(rootId) {
      nativeDeletes.push(rootId)
      if (!known(rootId)) throw failure('WorkspaceUnknownSessionError', `unknown session ${rootId}`)
      if (!deleteSupported) throw failure('WorkspaceSessionDeleteUnsupportedError')
      if (failNextDelete) {
        const error = failNextDelete
        failNextDelete = undefined
        throw error
      }
      const ids = deletionSet(rootId)
      if (partialDelete && ids.length > 1) {
        partialDelete = false
        const gone = []
        forget(ids.at(-1), gone)
        removeReferences(gone)
        throw failure('WorkspaceSessionDeleteFailedError', 'one descendant was already removed')
      }
      if (ids.some(id => live.has(id))) {
        throw failure('WorkspaceSessionReleaseTimeoutError', 'a session is still live')
      }
      const gone = []
      for (const id of [...ids].reverse()) forget(id, gone)
      removeReferences(gone)
      await hooks.onDeleted?.({ sessionIds: gone })
      return ids
    },
  }

  const ctx = {
    sessionPersistence: {
      capabilities: () => ({ delete: deleteSupported }),
      list: async () => [...headers.values()].map(header => ({ header: { ...header }, revision: 'test' })),
      stat: async id => headers.has(id) || live.has(id) ? { header: headers.get(id) ?? { id }, revision: 'test' } : undefined,
    },
    workspaceRegistry: registry,
    agents: { get: id => live.has(id) ? { id } : undefined },
    sessions: {
      get: id => live.has(id) ? { id, header: headers.get(id) ?? { id } } : undefined,
      list: () => [...live].map(id => ({ id, header: headers.get(id) ?? { id } })),
    },
  }

  function makeEngine() {
    return new TrashEngine({
      ctx,
      config: { stateDir },
      env: { DSH_HOME: base, DSH_PROFILE_DIR: path.join(base, 'profile') },
      now: () => clock,
      logger: { warn() {}, error() {} },
    })
  }

  const engine = makeEngine()
  await engine.init()
  t.after(() => engine.dispose())

  return {
    base, stateDir, headers, live, active, archived, pinned, workspaces, hooks, nativeDeletes,
    addSession, addWorkspace, deletionSet, engine, makeEngine,
    advance(ms) { clock += ms },
    now: () => clock,
    failNext(error) { failNextDelete = error },
    partialDeletes() { partialDelete = true },
  }
}

function itemFor(id, sessionId, overrides = {}) {
  return {
    id,
    sessionId,
    title: '',
    workspaceId: 'work',
    workspaceTitle: 'Work',
    pinned: false,
    trashedAt: Date.UTC(2026, 0, 1),
    purgeAt: Date.UTC(2026, 0, 31),
    state: 'pending',
    memberIds: [sessionId],
    ...overrides,
  }
}

test('a cold session is archived in place and restores without touching its log', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  const ws = f.addWorkspace('work', 'Work', ['first', 'main', 'last'])
  f.pinned.push('main')

  const result = await f.engine.move('main', { displayTitle: 'Important work' })
  assert.equal(result.available, true)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].status, 'stored')
  assert.equal(result.items[0].title, 'Important work')
  assert.equal(result.items[0].purgeAt, f.now() + 30 * DAY)
  assert.deepEqual([...f.archived], ['main'])
  assert.deepEqual(f.pinned, [])
  assert.equal(f.headers.has('main'), true)
  assert.deepEqual(ws.sessionIds, ['first', 'main', 'last'])

  const restored = await f.engine.restore(result.items[0].id)
  assert.deepEqual(restored.warnings, [])
  assert.equal(restored.items.length, 0)
  assert.equal(f.archived.has('main'), false)
  assert.deepEqual(f.pinned, ['main'])
  assert.deepEqual(ws.sessionIds, ['first', 'main', 'last'])
  assert.equal(f.headers.has('main'), true)
  assert.equal(f.nativeDeletes.length, 0)
})

test('active work is refused and the persisted intent is rolled back', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  f.live.add('main')
  f.active.add('main')

  await assert.rejects(f.engine.move('main', { displayTitle: 'Busy' }), error => error.code === 'SESSION_ACTIVE')
  assert.equal(f.archived.size, 0)
  assert.equal(f.headers.has('main'), true)
  assert.equal((await f.engine.snapshot()).items.length, 0)
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.stateDir, 'index.json'), 'utf8')).items, [])
})

test('a loaded idle session is trashed now but permanently deleted only after release', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  const ws = f.addWorkspace('work', 'Work', ['main'])
  f.live.add('main')

  let state = await f.engine.move('main', { displayTitle: 'Open now' })
  assert.equal(state.items[0].status, 'stored')
  assert.equal(f.archived.has('main'), true)
  state = await f.engine.deleteNow(state.items[0].id)
  assert.equal(state.items[0].status, 'awaiting-live')
  assert.equal(state.items[0].purgeRequested, true)
  assert.deepEqual(f.nativeDeletes, [])
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, [])

  f.live.delete('main')
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, ['main'])
  assert.equal(f.headers.has('main'), false)
  assert.equal(f.archived.has('main'), false)
  assert.deepEqual(ws.sessionIds, [])
  assert.equal((await f.engine.snapshot()).items.length, 0)
})

test('expiry is exactly 30 days and waits for every live subagent and side descendant', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  await f.addSession('child', { origin: 'subagent', parentSession: 'main' })
  await f.addSession('side', { origin: 'side', parentSession: 'child' })
  f.addWorkspace('work', 'Work', ['main'])
  f.live.add('side')
  await f.engine.move('main', { displayTitle: 'Waiting' })
  f.advance(30 * DAY - 1)
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, [])
  assert.equal((await f.engine.snapshot()).items.length, 1)

  f.advance(1)
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, [])
  assert.equal((await f.engine.snapshot()).items[0].status, 'awaiting-live')

  f.live.delete('side')
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, ['main'])
  assert.equal(f.headers.has('main'), false)
  assert.equal(f.headers.has('child'), false)
  assert.equal(f.headers.has('side'), false)
  assert.equal((await f.engine.snapshot()).items.length, 0)
})

test('ordinary forks and rewind children stay outside the native deletion set', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  await f.addSession('fork', { parentSession: 'main', isSeeded: true })
  await f.addSession('rewind', { parentSession: 'main', origin: 'rewind' })
  f.addWorkspace('work', 'Work', ['main', 'fork'])
  f.live.add('fork')
  f.live.add('rewind')
  const state = await f.engine.move('main', { displayTitle: 'Tree' })
  await f.engine.deleteNow(state.items[0].id)

  assert.deepEqual(f.nativeDeletes, ['main'])
  assert.equal(f.headers.has('main'), false)
  assert.equal(f.headers.has('fork'), true)
  assert.equal(f.headers.has('rewind'), true)
  assert.equal(f.live.has('fork'), true)
  assert.equal(f.live.has('rewind'), true)
})

test('restore cancels a requested deletion and never calls the native deleter', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  const ws = f.addWorkspace('work', 'Work', ['main'])
  f.pinned.push('main')
  f.live.add('main')
  let state = await f.engine.move('main', { displayTitle: 'Open' })
  state = await f.engine.deleteNow(state.items[0].id)
  assert.equal(state.items[0].purgeRequested, true)

  const restored = await f.engine.restore(state.items[0].id)
  assert.equal(restored.items.length, 0)
  assert.equal(f.archived.has('main'), false)
  assert.deepEqual(f.pinned, ['main'])
  assert.deepEqual(ws.sessionIds, ['main'])
  f.live.delete('main')
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, [])
})

test('a built-in unarchive cancels the trash item and its pending deletion', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  f.live.add('main')
  f.hooks.onUnarchiving = sessionId => {
    // The Host handler cancels the item and returns undefined to DSH.
    void f.engine.onUnarchiving(sessionId)
    return undefined
  }
  let state = await f.engine.move('main', { displayTitle: 'Open' })
  await f.engine.deleteNow(state.items[0].id)
  await f.engine.ctx.workspaceRegistry.unarchiveSession('main')
  await f.engine.snapshot()
  assert.equal((await f.engine.snapshot()).items.length, 0)

  f.live.delete('main')
  await f.engine.tick()
  assert.deepEqual(f.nativeDeletes, [])
  assert.equal(f.headers.has('main'), true)
})

test('restore does not deadlock while an unarchiving listener schedules reconciliation', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  let engineRef
  f.hooks.onUnarchiving = () => {
    // This is what the Host listener does: enqueue behind the restore and return undefined.
    void engineRef.onUnarchiving('main')
    return undefined
  }
  const state = await f.engine.move('main', { displayTitle: 'Open' })
  engineRef = f.engine
  const restored = await Promise.race([
    f.engine.restore(state.items[0].id),
    new Promise((_, reject) => setTimeout(() => reject(new Error('restore deadlocked')), 1000)),
  ])
  assert.equal(restored.items.length, 0)
  assert.equal(f.archived.has('main'), false)
})

test('a permanent deletion performed outside the plugin removes its stale item', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  const state = await f.engine.move('main', { displayTitle: 'Gone elsewhere' })
  await f.engine.ctx.workspaceRegistry.deleteSession('main')
  await f.engine.reconcile()
  assert.equal((await f.engine.snapshot()).items.length, 0)
  await assert.rejects(f.engine.restore(state.items[0].id), error => error.code === 'NOT_FOUND')
})

test('native deletion errors retain the item and a later tick retries it', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  const state = await f.engine.move('main', { displayTitle: 'Retry' })
  f.failNext(failure('WorkspaceSessionDeleteFailedError', 'temporary failure'))

  let after = await f.engine.deleteNow(state.items[0].id)
  assert.equal(after.items.length, 1)
  assert.equal(after.items[0].status, 'error')
  assert.equal(after.items[0].error.code, 'DELETE_FAILED')
  assert.equal(f.headers.has('main'), true)

  await f.engine.tick()
  assert.equal(f.nativeDeletes.length, 2)
  assert.equal((await f.engine.snapshot()).items.length, 0)
  assert.equal(f.headers.has('main'), false)
})

test('a write lock held elsewhere defers deletion without marking an error', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  const state = await f.engine.move('main', { displayTitle: 'Owned elsewhere' })
  f.failNext(failure('SessionAlreadyOwnedError', 'another process owns the write lock'))

  let after = await f.engine.deleteNow(state.items[0].id)
  assert.equal(after.items.length, 1)
  assert.equal(after.items[0].error, undefined)
  await f.engine.tick()
  assert.equal(f.nativeDeletes.length, 2)
  assert.equal((await f.engine.snapshot()).items.length, 0)
})

test('a partial native deletion keeps the root for retry', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  await f.addSession('child', { origin: 'subagent', parentSession: 'main' })
  f.addWorkspace('work', 'Work', ['main'])
  const state = await f.engine.move('main', { displayTitle: 'Tree' })
  f.partialDeletes()

  const after = await f.engine.deleteNow(state.items[0].id)
  assert.equal(after.items.length, 1)
  assert.equal(after.items[0].status, 'error')
  assert.equal(after.items[0].error.code, 'DELETE_FAILED')
  assert.equal(f.headers.has('child'), false)
  assert.equal(f.headers.has('main'), true)

  await f.engine.tick()
  assert.equal((await f.engine.snapshot()).items.length, 0)
  assert.equal(f.headers.has('main'), false)
})

test('a backend without permanent deletion refuses to trash without archiving', async t => {
  const f = await fixture(t, { deleteSupported: false })
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  await assert.rejects(f.engine.move('main', { displayTitle: 'No' }), error => error.code === 'UNSUPPORTED_BACKEND')
  assert.equal(f.archived.size, 0)
  assert.equal(f.headers.has('main'), true)
  assert.equal((await f.engine.snapshot()).items.length, 0)
})

test('startup reconciles an interrupted archive intent and drops an uncommitted one', async t => {
  const f = await fixture(t)
  await f.addSession('archived')
  await f.addSession('uncommitted')
  f.addWorkspace('work', 'Work', ['archived', 'uncommitted'])
  f.archived.add('archived')
  const pending = itemFor(randomUUID(), 'archived')
  const uncommitted = itemFor(randomUUID(), 'uncommitted')
  await fs.writeFile(path.join(f.stateDir, 'index.json'), JSON.stringify({ version: 2, items: [pending, uncommitted] }, null, 2))
  await f.engine.dispose()

  const restarted = f.makeEngine()
  await restarted.init()
  t.after(() => restarted.dispose())
  const state = await restarted.snapshot()
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].status, 'stored')
  assert.equal(state.items[0].sessionId, 'archived')
})

test('startup drops an item unarchived while the plugin was not running', async t => {
  const f = await fixture(t)
  await f.addSession('main')
  f.addWorkspace('work', 'Work', ['main'])
  f.live.add('main')
  await f.engine.move('main', { displayTitle: 'Open' })
  await f.engine.dispose()
  f.archived.delete('main')

  const restarted = f.makeEngine()
  await restarted.init()
  t.after(() => restarted.dispose())
  assert.equal((await restarted.snapshot()).items.length, 0)
  await restarted.tick()
  assert.deepEqual(f.nativeDeletes, [])
})

test('an old roots.json is left untouched and blocks the new index', async t => {
  const f = await fixture(t)
  const legacy = path.join(f.base, 'session-trash', 'roots.json')
  await fs.mkdir(path.dirname(legacy), { recursive: true })
  await fs.writeFile(legacy, '{"version":1,"roots":[]}\n')
  await f.engine.dispose()

  const blocked = f.makeEngine()
  await blocked.init()
  t.after(() => blocked.dispose())
  const state = await blocked.snapshot()
  assert.equal(state.available, false)
  assert.equal(state.error.code, 'LEGACY_TRASH')
  assert.equal(await fs.readFile(legacy, 'utf8'), '{"version":1,"roots":[]}\n')
  await assert.rejects(fs.access(path.join(f.stateDir, 'index.json')))
})

test('two instances cannot own the same profile trash at once', async t => {
  const f = await fixture(t)
  const second = f.makeEngine()
  await second.init()
  t.after(() => second.dispose())
  const state = await second.snapshot()
  assert.equal(state.available, false)
  assert.equal(state.error.code, 'IN_USE')
})

test('emptying the trash deletes cold items and defers loaded ones', async t => {
  const f = await fixture(t)
  await f.addSession('cold')
  await f.addSession('loaded')
  f.addWorkspace('work', 'Work', ['cold', 'loaded'])
  f.live.add('loaded')
  await f.engine.move('cold', { displayTitle: 'Cold' })
  await f.engine.move('loaded', { displayTitle: 'Loaded' })

  let state = await f.engine.emptyTrash()
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].sessionId, 'loaded')
  assert.equal(state.items[0].status, 'awaiting-live')
  assert.equal(f.headers.has('cold'), false)
  assert.equal(f.headers.has('loaded'), true)

  f.live.delete('loaded')
  await f.engine.tick()
  state = await f.engine.snapshot()
  assert.equal(state.items.length, 0)
  assert.equal(f.headers.has('loaded'), false)
})
