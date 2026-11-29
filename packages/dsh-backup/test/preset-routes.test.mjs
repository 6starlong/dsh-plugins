import { describe, expect, it } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { apply } from '../lib/index.js'
import { homeSandbox, req, res, setupWith } from './helpers.mjs'

const PRESET = '/api/starlong/dsh-backup/preset'

const setup = setupWith(apply)

const withHome = homeSandbox('dsh-backup-preset-')

async function call(handlers, body) {
  const done = res()
  await handlers[PRESET](req(PRESET, body), done)
  return done.out
}

describe('预设路由', () => {
  it('不传名称时按 preset-N 续号新建，编号跟着磁盘上的最大号走', async () => {
    await withHome(async root => {
      const { handlers, cleanup } = setup()
      try {
        const first = await call(handlers, { action: 'save', overrides: { cache: false }, regex: '' })
        expect(first.status).toBe(200)
        expect(first.payload.name).toBe('preset-1')
        const second = await call(handlers, { action: 'save', overrides: { cache: true }, regex: '' })
        expect(second.payload.name).toBe('preset-2')
        const saved = JSON.parse(readFileSync(join(root, 'backups', 'presets', 'preset-2.json'), 'utf8'))
        expect(saved.overrides).toEqual({ cache: true })
        await call(handlers, { action: 'delete', name: 'preset-2' })
        const third = await call(handlers, { action: 'save', overrides: {}, regex: '' })
        expect(third.payload.name).toBe('preset-2')
      } finally { cleanup() }
    })
  })

  it('改名搬到新文件并删掉旧文件，重名返回 409', async () => {
    await withHome(async root => {
      mkdirSync(join(root, 'backups', 'presets'), { recursive: true })
      writeFileSync(join(root, 'backups', 'presets', 'a.json'), JSON.stringify({ overrides: { cache: false }, regex: 'x' }))
      writeFileSync(join(root, 'backups', 'presets', 'b.json'), JSON.stringify({ overrides: {}, regex: '' }))
      const { handlers, cleanup } = setup()
      try {
        const conflict = await call(handlers, { action: 'rename', name: 'a', nextName: 'b' })
        expect(conflict.status).toBe(409)
        expect(conflict.payload.code).toBe('exists')
        const ok = await call(handlers, { action: 'rename', name: 'a', nextName: 'c' })
        expect(ok.status).toBe(200)
        expect(ok.payload.presets).toEqual(['b', 'c'])
        const moved = JSON.parse(readFileSync(join(root, 'backups', 'presets', 'c.json'), 'utf8'))
        expect(moved).toMatchObject({ name: 'c', overrides: { cache: false }, regex: 'x' })
        expect(() => readFileSync(join(root, 'backups', 'presets', 'a.json'), 'utf8')).toThrow()
        const missing = await call(handlers, { action: 'rename', name: 'zzz', nextName: 'yyy' })
        expect(missing.status).toBe(404)
      } finally { cleanup() }
    })
  })

  it('名称越界被拒，加载不存在的预设返回 404', async () => {
    await withHome(async () => {
      const { handlers, cleanup } = setup()
      try {
        expect((await call(handlers, { action: 'save', name: '../evil', overrides: {}, regex: '' })).status).toBe(400)
        expect((await call(handlers, { action: 'rename', name: 'a', nextName: 'b/c' })).status).toBe(400)
        expect((await call(handlers, { action: 'load', name: 'nope' })).status).toBe(404)
      } finally { cleanup() }
    })
  })
})
