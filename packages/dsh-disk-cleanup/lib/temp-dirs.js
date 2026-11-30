/**
 * 系统临时目录里 DSH 沙箱私有根的清理。
 *
 * 沙箱为每个 [会话, 工作区] 建一个 dsh-XXXXXX 当临时根，异常收尾会残留。
 * 只认这一个命名空间：其它 dsh-* 前缀各有拥有者，删了会破坏锁、技能包与工具输出。
 * @module dsh-disk-cleanup/temp-dirs
 */
import { readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/** 沙箱私有根的命名：dsh- 加 6 位字母数字。 */
const SANDBOX_DIR = /^dsh-[A-Za-z0-9]{6}$/

/** 当前进程 TEMP/TMP 指向的目录名，命中命名规则也不能删。 */
function currentTempNames() {
  return [process.env.TEMP, process.env.TMP]
    .map(value => typeof value === 'string' ? basename(value) : '')
    .filter(name => name !== '')
}

/**
 * 清掉系统临时目录里过期的沙箱私有根。
 *
 * 根路径用 os.tmpdir()，与创建方同一个解析口径，跨平台；mtime 超期当作「不再活跃」
 * 的代理：正在写的目录会刷新它，空目录可能停在创建时刻，误删的代价是重跑一次命令。
 * @param {object} options - 清理输入。
 * @param {string} [options.dir] - 临时目录根，默认 os.tmpdir()。
 * @param {number} options.maxAgeDays - 保留天数。
 * @param {string[]} [options.keep] - 额外保留的目录名，默认排除当前 TEMP/TMP。
 * @param {boolean} [options.dryRun] - 只统计不删除。
 * @param {number} [options.now] - 参照时刻（毫秒），测试用。
 * @returns {Promise<{removed: number, failed: number, kept: number}>} 统计结果。
 */
export async function cleanStaleTempDirs({
  dir = tmpdir(),
  maxAgeDays,
  keep = currentTempNames(),
  dryRun = false,
  now = Date.now(),
} = {}) {
  const result = { removed: 0, failed: 0, kept: 0 }
  if (typeof dir !== 'string' || dir === '') return result
  const reserved = new Set(keep)
  const cutoff = now - maxAgeDays * 24 * 60 * 60 * 1000
  let names
  try {
    names = await readdir(dir)
  } catch (error) {
    if (error?.code !== 'ENOENT') result.failed += 1
    return result
  }
  for (const name of names) {
    if (!SANDBOX_DIR.test(name) || reserved.has(name)) {
      result.kept += 1
      continue
    }
    const path = join(dir, name)
    try {
      const info = await stat(path)
      if (!info.isDirectory() || info.mtimeMs >= cutoff) {
        result.kept += 1
        continue
      }
      if (dryRun) {
        result.removed += 1
        continue
      }
      await rm(path, { recursive: true, force: true })
      result.removed += 1
    } catch {
      result.failed += 1
    }
  }
  return result
}
