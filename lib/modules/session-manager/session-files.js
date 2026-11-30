/**
 * 会话文件与审计台账：活动时间判定、转录目录定位、定时任务引用与删除/归档记录。
 */
import { appendFile, lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative as relativePath, resolve } from 'node:path'
import { DAY_MS, LEDGER_KEEP_LINES, LEDGER_MAX_LINES, LEDGER_NAME, MARKER_EVENTS } from './config.js'

/** 台账路径：放在 storages 下长期保留，能被程序读回审计。 */
export function ledgerPath() {
  const home = process.env.DSH_HOME?.trim() ? process.env.DSH_HOME.trim() : join(homedir(), '.dsh')
  return join(home, 'storages', LEDGER_NAME)
}

/** 台账超限时只保留最近若干行；写失败不影响删除结果。 */
export async function appendLedger(entry) {
  const file = ledgerPath()
  try {
    await mkdir(dirname(file), { recursive: true })
    await appendFile(file, JSON.stringify(entry) + '\n', 'utf8')
    const lines = (await readFile(file, 'utf8')).split('\n').filter(line => line !== '')
    if (lines.length > LEDGER_MAX_LINES) {
      await writeFile(file, lines.slice(-LEDGER_KEEP_LINES).join('\n') + '\n', 'utf8')
    }
  } catch { /* 台账只是审计线索，写不进去也要继续删 */ }
}

/** 事件时间可能是毫秒数或 ISO 字符串，统一成毫秒数。 */
function eventTime(value) {
  const time = typeof value === 'string' ? Date.parse(value) : Number(value)
  return Number.isFinite(time) ? time : undefined
}

/**
 * 最后活动时间：跳过系统标记事件取末条时间，没有可用事件时回退会话创建时间。
 * session/end-seed 会把闲置时长重置成关闭那一刻，必须跳过。
 */
export function lastActivityAt(header, events) {
  if (Array.isArray(events)) {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]
      if (MARKER_EVENTS.has(event?.type)) continue
      const time = eventTime(event?.time)
      if (time !== undefined) return time
    }
  }
  return eventTime(header?.createdAt)
}

/** 是否闲置满阈值。 */
export function isIdle(lastActivity, now, days) {
  const threshold = days * DAY_MS
  return lastActivity !== undefined && threshold > 0 && now - lastActivity >= threshold
}

/**
 * 会话删除阈值：默认走配置天数；session-retention-policy 服务可给特定会话单独定保留期。
 * 每轮扫描现取，模块重挂或后装配都不会丢失。
 */
export function deleteDaysFor(ctx, id, fallback) {
  const policy = ctx.get?.('session-retention-policy')
  const days = typeof policy === 'function' ? policy(id, fallback) : undefined
  return Number.isFinite(days) && days > 0 ? days : fallback
}

/** 只读打开会话取最后活动时间；句柄必须关闭，否则每轮扫描都会在宿主里漏一个。 */
export async function readLastActivity(ctx, persistence, snapshot) {
  const id = snapshot?.header?.id
  let handle
  try {
    handle = await persistence.open(id, 'read')
    const { events } = await handle.read()
    return lastActivityAt(snapshot.header, events)
  } catch (error) {
    if (error?.name !== 'SessionPersistenceNotFoundError') {
      ctx.logger?.warn?.('[dsh-plugins] 读取会话时间失败: %s', error)
    }
    return undefined
  } finally {
    if (handle !== undefined) await handle.close?.().catch(() => {})
  }
}

/** 持久化后端的存储根目录；用于确认待删目录在根内。 */
function persistenceRoot(persistence) {
  const root = persistence.root ?? persistence.config?.root
  return typeof root === 'string' && isAbsolute(root) ? resolve(root) : undefined
}

/**
 * 解析会话转录目录。只认官方 JSONL 布局（<root>/<project>/<id>/session.vN.jsonl[.zstd]），
 * 目录名必须等于会话 id 且位于存储根内，否则放弃删除而不是猜路径。
 * locate/root 只存在于 JSONL 后端，换后端时走放弃分支而不是误删。
 */
export async function sessionDirectory(persistence, header) {
  if (typeof persistence.locate !== 'function') return undefined
  const root = persistenceRoot(persistence)
  if (root === undefined) return undefined
  let location
  try {
    location = persistence.locate(header)
  } catch {
    return undefined
  }
  if (location === undefined || typeof location.path !== 'string' || !isAbsolute(location.path)) {
    return undefined
  }
  if (!/^session(?:\.v[1-9][0-9]*)?\.jsonl(?:\.zstd)?$/.test(basename(location.path))) return undefined
  const directory = dirname(location.path)
  if (basename(directory) !== header.id) return undefined
  // 用相对路径判边界：startsWith 会把同级的 sessions-evil 也当成根内。
  const relative = relativePath(root, resolve(directory))
  if (relative === '' || relative.startsWith('..') || isAbsolute(relative)) return undefined
  try {
    const info = await lstat(directory)
    if (info.isSymbolicLink() || !info.isDirectory()) return undefined
  } catch {
    return undefined
  }
  return directory
}

/**
 * 激活定时任务投递的会话。只认 status active 且 target 指向已有会话的任务；
 * new 目标还没有实体会话，不参与。读取失败返回 undefined，调用方放弃本轮删除。
 */
export async function scheduledSessionIds(ctx) {
  const schedule = ctx.get?.('schedule') ?? ctx.schedule
  if (schedule === undefined || typeof schedule.catalog !== 'function') return new Set()
  try {
    const tasks = await schedule.catalog()
    const ids = new Set()
    for (const task of tasks) {
      if (task?.status !== 'active') continue
      const target = task.target
      if (target === undefined || target.kind === 'new' || typeof target.sessionId !== 'string') continue
      ids.add(target.sessionId)
    }
    return ids
  } catch (error) {
    ctx.logger?.warn?.('[dsh-plugins] 读取定时任务失败，跳过本轮删除: %s', error)
    return undefined
  }
}
