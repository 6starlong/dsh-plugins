import { describe, expect, it } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { apply } from '../lib/index.js'
import { readZip } from '../lib/zip.js'
import { homeSandbox, req, res, setupWith } from './helpers.mjs'

const setup = setupWith(apply)

const EXPORT = '/api/starlong/dsh-backup/export'
const RESTORE = '/api/starlong/dsh-backup/restore'
const VERIFY = '/api/starlong/dsh-backup/verify'

const withHome = homeSandbox('dsh-backup-inject-')

async function exportZip(handlers, overrides) {
  const done = res()
  await handlers[EXPORT](req(EXPORT, { overrides, regex: '' }), done)
  expect(done.out.status).toBe(200)
  return done.out.payload
}

function entriesOf(root, name) {
  return readZip(readFileSync(join(root, 'backups', name)))
}

function isBackupZip(rel) {
  return /^dsh-backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.zip$/.test(rel.split('/').pop())
}

describe('备份产物硬排除与预设强制注入', () => {
  it('勾选 backups 时旧备份 zip 也不进包', async () => {
    await withHome(async root => {
      mkdirSync(join(root, 'backups'), { recursive: true })
      writeFileSync(join(root, 'backups', 'dsh-backup_2020-01-01_00-00-00.zip'), 'old junk')
      writeFileSync(join(root, 'settings.yaml'), 'enabled: true')
      const { handlers, cleanup } = setup()
      try {
        const payload = await exportZip(handlers, { backups: true })
        const rels = entriesOf(root, payload.name).map(entry => entry.rel)
        expect(rels.some(isBackupZip)).toBe(false)
        expect(rels).toContain('settings.yaml')
      } finally { cleanup() }
    })
  })

  it('排除 backups 仍把预设注入包内，校验覆盖且不重复', async () => {
    await withHome(async root => {
      mkdirSync(join(root, 'backups', 'presets'), { recursive: true })
      const presetText = JSON.stringify({ overrides: { cache: false }, regex: '' })
      writeFileSync(join(root, 'backups', 'presets', 'z.json'), presetText)
      writeFileSync(join(root, 'settings.yaml'), 'enabled: true')
      const { handlers, cleanup } = setup()
      try {
        const payload = await exportZip(handlers, { backups: false })
        const entries = entriesOf(root, payload.name)
        const presetEntries = entries.filter(entry => entry.rel === 'backups/presets/z.json')
        expect(presetEntries).toHaveLength(1)
        expect(presetEntries[0].data.toString()).toBe(presetText)
        expect(payload.injectedPresets).toBe(1)
        const manifest = JSON.parse(entries.find(entry => entry.rel === '_manifest.json').data.toString())
        expect(manifest.checksums['backups/presets/z.json']).toBeDefined()
        const verified = res()
        await handlers[VERIFY](req(VERIFY, { name: payload.name }), verified)
        expect(verified.out.status).toBe(200)
        expect(verified.out.payload.ok).toBe(true)
      } finally { cleanup() }
    })
  })

  it('勾选 backups 时预设也只入包一次', async () => {
    await withHome(async root => {
      mkdirSync(join(root, 'backups', 'presets'), { recursive: true })
      writeFileSync(join(root, 'backups', 'presets', 'z.json'), '{}')
      const { handlers, cleanup } = setup()
      try {
        const payload = await exportZip(handlers, { backups: true })
        const rels = entriesOf(root, payload.name).map(entry => entry.rel)
        expect(rels.filter(rel => rel === 'backups/presets/z.json')).toHaveLength(1)
      } finally { cleanup() }
    })
  })

  it('还原把预设写回原路径，并保留备份里没有的文件', async () => {
    await withHome(async root => {
      mkdirSync(join(root, 'backups', 'presets'), { recursive: true })
      const presetText = JSON.stringify({ overrides: { cache: false }, regex: '' })
      writeFileSync(join(root, 'backups', 'presets', 'z.json'), presetText)
      writeFileSync(join(root, 'settings.yaml'), 'enabled: true')
      const { handlers, cleanup } = setup()
      try {
        const payload = await exportZip(handlers, { backups: false })
        rmSync(join(root, 'backups', 'presets', 'z.json'))
        writeFileSync(join(root, 'settings.yaml'), 'enabled: false')
        writeFileSync(join(root, 'extra.txt'), 'not in backup')
        const restored = res()
        await handlers[RESTORE](req(RESTORE, { name: payload.name }), restored)
        expect(restored.out.status).toBe(200)
        expect(readFileSync(join(root, 'backups', 'presets', 'z.json'), 'utf8')).toBe(presetText)
        expect(readFileSync(join(root, 'settings.yaml'), 'utf8')).toBe('enabled: true')
        expect(readFileSync(join(root, 'extra.txt'), 'utf8')).toBe('not in backup')
      } finally { cleanup() }
    })
  })
})
