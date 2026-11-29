import { describe, expect, it, mock } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homeSandbox, res, setupWith } from './helpers.mjs'

const spawnCalls = []
mock.module('node:child_process', () => ({
  spawn: (command, args, options) => {
    spawnCalls.push({ command, args, options })
    return { on() {}, unref() {} }
  },
}))

const { apply } = await import('../lib/index.js')

const REVEAL = '/api/starlong/dsh-backup/reveal'

const setup = setupWith(apply)

const withHome = homeSandbox('dsh-backup-reveal-')

/** 只取路由表，鉴权裁决可选；与 setup 的返回形态区分开。 */
function routes(overrides = {}) {
  return setup({}, { reject: overrides.reject }).handlers
}

function request(headers = {}) {
  return {
    headers: { host: '127.0.0.1:51234', 'sec-fetch-site': 'same-origin', ...headers },
    socket: { remoteAddress: '127.0.0.1' },
    on: (ev, cb) => { if (ev === 'end') queueMicrotask(() => cb()) },
    url: REVEAL,
  }
}

describe('打开备份目录路由', () => {
  it('鉴权通过时建目录并调起系统文件管理器，拒绝时不调起', async () => {
    await withHome(async root => {
      spawnCalls.length = 0
      const handlers = routes()
      expect(typeof handlers[REVEAL]).toBe('function')

      const ok = res()
      await handlers[REVEAL](request({ 'x-starlong-backup': '1' }), ok)
      const expected = join(root, 'backups')
      expect(ok.out.status).toBe(200)
      expect(ok.out.payload).toEqual({ ok: true, path: expected })
      expect(existsSync(expected)).toBe(true)
      expect(spawnCalls.length).toBe(1)
      expect(spawnCalls[0].args).toEqual([expected])
      expect(spawnCalls[0].options.detached).toBe(true)

      const denied = res()
      await handlers[REVEAL](request(), denied)
      expect(denied.out.status).toBe(403)
      expect(spawnCalls.length).toBe(1)

      const official = res()
      const officialHandlers = routes({ reject: () => 403 })
      await officialHandlers[REVEAL](request({ 'x-starlong-backup': '1' }), official)
      expect(official.out.status).toBe(403)
      expect(spawnCalls.length).toBe(1)
    })
  })
})
