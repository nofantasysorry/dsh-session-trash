import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply } from '../index.js'

test('the Host entry registers owner-only trash operations and non-blocking event handlers', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-session-trash-host-test-'))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const previousHome = process.env.DSH_HOME
  const previousProfile = process.env.DSH_PROFILE_DIR
  process.env.DSH_HOME = base
  process.env.DSH_PROFILE_DIR = path.join(base, 'profile')
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    if (previousProfile === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = previousProfile
  })

  const handlers = new Map()
  const effects = []
  let route
  const ctx = {
    sessionPersistence: {
      capabilities: () => ({ delete: true }),
      list: async () => [],
      stat: async () => undefined,
    },
    workspaceRegistry: {
      archivedSessionIds: [],
      pinnedSessionIds: [],
      list: () => [],
      get: () => undefined,
    },
    agents: { get: () => undefined },
    sessions: { get: () => undefined, list: () => [] },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') effects.push(dispose)
      return dispose
    },
    on(event, handler) {
      handlers.set(event, handler)
      return () => handlers.delete(event)
    },
    webServer: {
      register(value) {
        route = value
        return () => { route = undefined }
      },
    },
  }

  await apply(ctx, { stateDir: path.join(base, 'state'), retentionDays: 30 })
  t.after(async () => {
    for (const dispose of effects.reverse()) await dispose()
  })

  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/session-trash/api')
  assert.equal(route.auth, 'required')
  assert.equal(handlers.get('workspace/session-unarchiving')({ sessionId: 'missing' }), undefined)
  assert.equal(handlers.get('workspace/session-deleted')({ sessionIds: ['missing'] }), undefined)

  const req = { method: 'GET', headers: {} }
  const res = {
    writableEnded: false,
    writeHead(status) { this.status = status },
    end(body) { this.body = body; this.writableEnded = true },
  }
  await route.handler(req, res, { principal: { kind: 'owner' } })
  assert.equal(res.status, 200)
  const payload = JSON.parse(res.body)
  assert.equal(payload.ok, true)
  assert.equal(payload.value.available, true)
  assert.deepEqual(payload.value.items, [])

  const denied = {
    writableEnded: false,
    writeHead(status) { this.status = status },
    end(body) { this.body = body; this.writableEnded = true },
  }
  await route.handler({ method: 'GET', headers: {} }, denied, { principal: { kind: 'guest' } })
  assert.equal(denied.status, 403)
  assert.equal(JSON.parse(denied.body).error.code, 'FORBIDDEN')
})
