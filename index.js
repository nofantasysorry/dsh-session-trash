import { TrashEngine, TrashError } from './lib/trash-engine.js'

export const inject = ['sessionPersistence', 'workspaceRegistry', 'sessions', 'agents', 'webServer']

const API_PATH = '/session-trash/api'
const MAX_BODY_BYTES = 64 * 1024
const TICK_INTERVAL_MS = 30_000

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function errorPayload(error) {
  if (error instanceof TrashError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    }
  }
  return { code: 'INTERNAL', message: error instanceof Error ? error.message : String(error) }
}

async function readBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.length
    if (total > MAX_BODY_BYTES) throw new TrashError('INVALID_REQUEST', 'The request body is too large.')
    chunks.push(buffer)
  }
  if (total === 0) return {}
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('not an object')
    }
    return value
  } catch {
    throw new TrashError('INVALID_REQUEST', 'The request body must be a JSON object.')
  }
}

function requestAllowed(req, peer) {
  if (peer?.principal?.kind !== 'owner') return false
  const origin = req.headers.origin
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== req.headers.host) return false
    } catch {
      return false
    }
  }
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false
  if (req.method === 'POST') {
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
    if (!contentType.startsWith('application/json')) return false
  }
  return true
}

export async function apply(ctx, config = {}) {
  const engine = new TrashEngine({ ctx, config })
  await engine.init()

  const refresh = async () => {
    try {
      await engine.tick()
    } catch (error) {
      console.warn('[session-trash] background maintenance failed:', error)
    }
  }

  ctx.effect(() => {
    const timer = setInterval(() => { void refresh() }, TICK_INTERVAL_MS)
    timer.unref?.()
    void refresh()
    return () => {
      clearInterval(timer)
      void engine.dispose()
    }
  })

  ctx.on('workspace/session-unarchiving', request => {
    // Do not return the engine promise: DSH awaits this parallel event and the
    // plugin's own restore holds the engine queue while emitting it.
    void engine.onUnarchiving(request.sessionId).catch(error => {
      console.warn('[session-trash] could not cancel the trash item:', error)
    })
  })

  ctx.on('workspace/session-deleted', () => {
    // DSH announces deletion after changing its registry. Do not return the
    // engine promise: the plugin's own native delete holds the queue here.
    void engine.reconcile().catch(error => {
      console.warn('[session-trash] could not reconcile a permanent deletion:', error)
    })
  })

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_PATH,
    auth: 'required',
    async handler(req, res, peer) {
      try {
        if (!requestAllowed(req, peer)) {
          sendJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'Only the local owner may manage session trash.' } })
          return
        }
        if (req.method === 'GET') {
          sendJson(res, 200, { ok: true, value: await engine.snapshot() })
          return
        }
        if (req.method !== 'POST') {
          res.setHeader('allow', 'GET, POST')
          sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Use GET or POST.' } })
          return
        }
        const request = await readBody(req)
        let value
        switch (request.action) {
          case 'move':
            value = await engine.move(request.sessionId, {
              displayTitle: typeof request.displayTitle === 'string' ? request.displayTitle : '',
            })
            break
          case 'restore':
            value = await engine.restore(request.id)
            break
          case 'deleteNow':
            value = await engine.deleteNow(request.id)
            break
          case 'empty':
            value = await engine.emptyTrash()
            break
          default:
            throw new TrashError('INVALID_REQUEST', 'Unknown trash action.')
        }
        sendJson(res, 200, { ok: true, value })
      } catch (error) {
        sendJson(res, error instanceof TrashError && error.code === 'NOT_FOUND' ? 404 : 400, {
          ok: false,
          error: errorPayload(error),
        })
      }
    },
  }))
}
