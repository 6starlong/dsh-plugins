/**
 * 会话管理核心：插件身份、apply 装配与闲置归档/删除两轮扫描。
 *
 * 归档走 DSH 内置 workspaceRegistry.archiveSession；DSH 没有删除会话的业务 API，
 * 删除由 session-operations.js 完成：定位转录目录 → 清投影缓存行 → 摘工作区台账
 * → 删目录 → 清归档标记 → 通知客户端刷新。
 *
 * 职责已拆到同目录：config/session-files/http/session-operations；这里只放装配与主流程。
 * @module dsh-plugins/modules/session-manager/core
 */
import { CHECK_INTERVAL_MS, resolveConfig } from './config.js'
import { appendLedger, deleteDaysFor, isIdle, readLastActivity, scheduledSessionIds } from './session-files.js'
import { registerDeleteRoute } from './http.js'
import { createSessionOperations } from './session-operations.js'

// 公共 API 重导出：index.js 与 test/plugin.test.mjs 仍从 core.js 导入。
export { readSection, resolveConfig } from './config.js'
export { ledgerPath, appendLedger, lastActivityAt, isIdle } from './session-files.js'

/** 子插件身份：挂在根套件下，随 volatile 配置重挂。 */
export const name = 'dsh-plugins-session-manager'
/** 必需服务：归档注册表、持久化会话。其余服务用 ctx.get 取，缺失时降级。 */
export const inject = ['sessionPersistence', 'workspaceRegistry']

/** 归档轮：置顶/已归档/本轮跳过的不碰，逐个调内置接口保留活跃会话准入拒绝。 */
async function archiveSweep(deps, skipIds) {
  const { ctx, persistence, registry, cfg, state } = deps
  const pinned = new Set(registry.pinnedSessionIds ?? [])
  const archived = new Set(registry.archivedSessionIds ?? [])
  if (state.disposed) return
  const snapshots = await persistence.list()
  if (state.disposed) return
  const now = Date.now()
  const candidates = []
  const archivedTitles = new Map()
  const archivedCwds = new Map()

  // 扫描阶段只读会话时间；全部筛完再进入归档阶段，避免边扫边写。
  for (const snapshot of snapshots) {
    if (state.disposed) break
    const id = snapshot?.header?.id
    if (id === undefined || archived.has(id) || pinned.has(id) || skipIds.has(id)) continue
    const lastActivity = await readLastActivity(ctx, persistence, snapshot)
    if (!isIdle(lastActivity, now, cfg.idleDays)) continue
    candidates.push(id)
    archivedTitles.set(id, snapshot.header.title)
    archivedCwds.set(id, snapshot.header.cwd)
  }
  if (state.disposed) return

  for (const id of candidates) {
    if (state.disposed) break
    try {
      // 不带 stopActivity：活跃会话让内置准入拒绝，而不是替用户停掉工作。
      await registry.archiveSession(id)
      skipIds.add(id)
      ctx.logger?.info?.('[dsh-plugins] 已归档闲置会话 %s', id)
      await appendLedger({
        at: new Date().toISOString(),
        action: 'archive',
        id,
        title: archivedTitles.get(id),
        cwd: archivedCwds.get(id),
        idleDays: cfg.idleDays,
      })
    } catch (error) {
      // 活跃/未知都是预期结果，不刷日志；其余异常才提示。
      if (error?.name === 'WorkspaceActiveSessionError'
        || error?.name === 'WorkspaceUnknownSessionError') continue
      ctx.logger?.warn?.('[dsh-plugins] 归档会话失败: %s', error)
    }
  }
}

/** 删除轮：只删非置顶、非内存活跃、非定时任务引用且闲置满阈值的会话。 */
async function deleteSweep(deps, skipIds) {
  const { ctx, persistence, registry, cfg, state, deleteSession, isLive } = deps
  const pinned = new Set(registry.pinnedSessionIds ?? [])
  if (state.disposed) return
  const scheduled = await scheduledSessionIds(ctx)
  if (scheduled === undefined || state.disposed) return
  const snapshots = await persistence.list()
  if (state.disposed) return
  const now = Date.now()
  const candidates = []

  for (const snapshot of snapshots) {
    if (state.disposed) break
    const id = snapshot?.header?.id
    if (id === undefined || skipIds.has(id) || pinned.has(id) || scheduled.has(id)) continue
    if (isLive(id)) continue
    const lastActivity = await readLastActivity(ctx, persistence, snapshot)
    const idleDays = deleteDaysFor(ctx, id, cfg.deleteDays)
    if (!isIdle(lastActivity, now, idleDays)) continue
    candidates.push({ snapshot, lastActivity, idleDays })
  }
  if (state.disposed) return

  for (const candidate of candidates) {
    if (state.disposed) break
    try {
      await deleteSession(candidate.snapshot, candidate)
    } catch (error) {
      ctx.logger?.warn?.('[dsh-plugins] 删除会话失败: %s', error)
    }
  }
}

/** 一轮扫描：重复触发串行化；本轮归档的会话不进删除轮，避免阈值相同时自相矛盾。 */
async function sweep(deps) {
  const { ctx, cfg, state } = deps
  if (state.disposed || state.sweeping) return
  state.sweeping = true
  try {
    const skipIds = new Set()
    if (!state.disposed && cfg.autoArchive) await archiveSweep(deps, skipIds)
    if (!state.disposed && cfg.autoDelete) await deleteSweep(deps, skipIds)
  } catch (error) {
    ctx.logger?.warn?.('[dsh-plugins] 会话管理扫描失败: %s', error)
  } finally {
    state.sweeping = false
    // 每轮结束打一条 debug：既方便排查，也让测试能等扫描真正收尾。
    ctx.logger?.debug?.('[dsh-plugins] 会话管理扫描结束')
  }
}

/**
 * 装配子插件：启动扫一遍，之后每半小时扫一遍，卸载时停表并置取消标记。
 */
export function apply(ctx, config) {
  const cfg = resolveConfig(config)
  if (!cfg.enabled) return
  const persistence = ctx.sessionPersistence
  const registry = ctx.workspaceRegistry
  if (!persistence || !registry) return

  const state = { sweeping: false, disposed: false }
  const { isLive, deleteSession, deleteSessionWithOrphans } = createSessionOperations({ ctx, persistence, registry })
  const deps = { ctx, persistence, registry, cfg, state, deleteSession, isLive }

  registerDeleteRoute(ctx, deleteSessionWithOrphans)

  void sweep(deps)
  ctx.effect(() => {
    const timer = setInterval(() => { void sweep(deps) }, CHECK_INTERVAL_MS)
    if (typeof timer.unref === 'function') timer.unref()
    return () => {
      state.disposed = true
      clearInterval(timer)
    }
  }, 'dsh-plugins 会话管理')
}
