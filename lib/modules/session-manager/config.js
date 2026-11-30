/**
 * 配置与约定常量：阈值、台账文件与删除路由，以及 volatile 解包与配置归一。
 */
export const DAY_MS = 24 * 60 * 60 * 1000
export const CHECK_INTERVAL_MS = 30 * 60 * 1000
export const DEFAULT_IDLE_DAYS = 3
export const DEFAULT_DELETE_DAYS = 90
export const MAX_IDLE_DAYS = 365
export const MAX_DELETE_DAYS = 999
export const LEDGER_NAME = 'session-manager.jsonl'
export const LEDGER_MAX_LINES = 2000
export const LEDGER_KEEP_LINES = 1000
export const DELETE_ROUTE = '/api/starlong/session-manager/delete'
export const DELETE_TOKEN_HEADER = 'x-starlong-delete'

/** 系统写入的标记事件，不代表用户活动。 */
export const MARKER_EVENTS = new Set(['session/end-seed'])

/** 判断是不是 volatile 取值代理（只有一个 get 的普通对象）。 */
function isVolatile(value) {
  return value !== null && typeof value === 'object' && typeof value.get === 'function'
    && Object.getOwnPropertyNames(value).join() === 'get'
}

/** 把配置段里的 volatile 代理解成普通值；适配器也复用它。 */
export function readSection(config) {
  const section = config !== null && typeof config === 'object' && !Array.isArray(config)
    ? config['session-manager']
    : undefined
  if (section === null || typeof section !== 'object') return {}
  return Object.fromEntries(Object.entries(section).map(([key, value]) => [
    key,
    isVolatile(value) ? value.get() : value,
  ]))
}

/** 天数归一：接受数字或数字字符串，限到给定范围。 */
function normalizeDays(value, fallback, max) {
  const requested = typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : value
  if (!Number.isFinite(requested)) return fallback
  return Math.min(max, Math.max(1, Math.round(requested)))
}

/** 配置归一：布尔按原值，天数钳制到各自范围。 */
export function resolveConfig(raw) {
  const section = readSection(raw)
  const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback
  return {
    enabled: bool(section.enabled, true),
    autoArchive: bool(section.autoArchive, true),
    idleDays: normalizeDays(section.idleDays, DEFAULT_IDLE_DAYS, MAX_IDLE_DAYS),
    autoDelete: bool(section.autoDelete, false),
    deleteDays: normalizeDays(section.deleteDays, DEFAULT_DELETE_DAYS, MAX_DELETE_DAYS),
  }
}
