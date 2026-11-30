import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanStaleTempDirs } from '../lib/temp-dirs.js'

const ROOT = mkdtempSync(join(tmpdir(), 'dsh-disk-cleanup-temp-'))
after(() => rmSync(ROOT, { recursive: true, force: true }))

const DAY = 24 * 60 * 60 * 1000

/** 每个用例一个模拟临时目录，避免相互干扰。 */
function tempRoot(tag) {
  const dir = join(ROOT, tag)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** 造一个 dsh-XXXXXX 目录，年龄用 mtime 表示。 */
function sandboxDir(root, name, ageDays, files = []) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  for (const file of files) writeFileSync(join(dir, file), 'x')
  const when = new Date(Date.now() - ageDays * DAY)
  utimesSync(dir, when, when)
  return dir
}

test('只删过期的 6 位沙箱根，新的与其它前缀保留', async () => {
  const root = tempRoot('mixed')
  sandboxDir(root, 'dsh-aaaaaa', 10)
  sandboxDir(root, 'dsh-bbbbbb', 1)
  sandboxDir(root, 'dsh-spill-aaaaaa', 10)
  const result = await cleanStaleTempDirs({ dir: root, maxAgeDays: 7, keep: [] })
  assert.deepEqual(result, { removed: 1, failed: 0, kept: 2 })
  assert.deepEqual(readdirSync(root), ['dsh-bbbbbb', 'dsh-spill-aaaaaa'])
})

test('非空目录也按保留天数整目录删', async () => {
  const root = tempRoot('nonempty')
  sandboxDir(root, 'dsh-cccccc', 10, ['probe.mjs'])
  const result = await cleanStaleTempDirs({ dir: root, maxAgeDays: 7, keep: [] })
  assert.equal(result.removed, 1)
  assert.deepEqual(readdirSync(root), [])
})

test('当前 TEMP/TMP 指向的目录即使过期也保留', async () => {
  const root = tempRoot('reserved')
  sandboxDir(root, 'dsh-dddddd', 10)
  const result = await cleanStaleTempDirs({ dir: root, maxAgeDays: 7, keep: ['dsh-dddddd'] })
  assert.equal(result.kept, 1)
  assert.equal(result.removed, 0)
})

test('dryRun 只统计不删除，目录不存在返回全零', async () => {
  const root = tempRoot('dry')
  sandboxDir(root, 'dsh-eeeeee', 10)
  const dry = await cleanStaleTempDirs({ dir: root, maxAgeDays: 7, keep: [], dryRun: true })
  assert.deepEqual(dry, { removed: 1, failed: 0, kept: 0 })
  assert.deepEqual(readdirSync(root), ['dsh-eeeeee'])
  const missing = await cleanStaleTempDirs({ dir: join(root, 'no-such'), maxAgeDays: 7 })
  assert.deepEqual(missing, { removed: 0, failed: 0, kept: 0 })
})

test('保留期边界：正好在分界线上的不删', async () => {
  const root = tempRoot('edge')
  const dir = sandboxDir(root, 'dsh-ffffff', 0)
  const now = Date.now()
  const when = new Date(now - 7 * DAY)
  utimesSync(dir, when, when)
  const result = await cleanStaleTempDirs({ dir: root, maxAgeDays: 7, now, keep: [] })
  assert.equal(result.removed, 0)
})
