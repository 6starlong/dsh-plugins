/**
 * 会话删除链：单会话永久删除及其痕迹清理，手动删除连带直系孤儿子代理。
 */
import { rm } from 'node:fs/promises'
import { appendLedger, sessionDirectory } from './session-files.js'

/**
 * 构造删除操作集合，依赖通过参数注入便于 core.js 装配。
 */
export function createSessionOperations({ ctx, persistence, registry }) {
  /** 会话是否仍被宿主持有；只删冷会话，避免内存里留悬空对象。 */
  const isLive = id => {
    const sessions = ctx.get?.('sessions') ?? ctx.sessions
    if (sessions?.get?.(id) !== undefined) return true
    const agents = ctx.get?.('agents') ?? ctx.agents
    return agents?.get?.(id)?.status === 'running'
  }

  /** 用公开接口把会话从所属工作区的台账摘掉；找不到工作区就跳过。 */
  const detachFromWorkspace = async (id, cwd) => {
    if (typeof cwd !== 'string' || cwd === '' || typeof registry.resolveByPath !== 'function') return
    try {
      const workspace = await registry.resolveByPath(cwd)
      if (workspace === undefined || !workspace.sessionIds.includes(id)) return
      await workspace.detachSession(id)
    } catch (error) {
      ctx.logger?.warn?.('[dsh-plugins] 摘除工作区记录失败: %s', error)
    }
  }

  /** 永久删除一个冷会话及其全部痕迹。任何一步失败都不回滚，只记日志。 */
  const deleteSession = async (snapshot, meta = {}) => {
    const id = snapshot?.header?.id
    if (typeof id !== 'string' || id === '') return false
    const directory = await sessionDirectory(persistence, snapshot.header)
    if (directory === undefined) {
      ctx.logger?.warn?.('[dsh-plugins] 无法定位会话目录，跳过删除 %s', id)
      return false
    }
    const cache = ctx.get?.('sessionProjectionCache') ?? ctx.sessionProjectionCache
    if (cache !== undefined && typeof cache.requireTable === 'function') {
      try {
        await cache.requireTable().delete(id)
      } catch (error) {
        ctx.logger?.warn?.('[dsh-plugins] 清理投影缓存失败: %s', error)
      }
    }
    // 先摘台账再删目录：目录消失后工作区实体只能靠 header 缺失被动过滤。
    await detachFromWorkspace(id, snapshot.header.cwd)
    await rm(directory, { recursive: true, force: true })
    try {
      await registry.unarchiveSession?.(id)
    } catch { /* 不在归档集合里就是无操作 */ }
    try {
      ctx.emit?.('api-session/removed', id)
    } catch { /* 通知失败不影响删除结果 */ }
    const source = meta.source ?? 'auto'
    const labels = { manual: '已手动删除会话', orphan: '已清理孤儿子代理', auto: '已删除闲置会话' }
    ctx.logger?.info?.('[dsh-plugins] %s %s', labels[source] ?? labels.auto, id)
    await appendLedger({
      at: new Date().toISOString(),
      action: source === 'auto' ? 'delete' : 'delete-' + source,
      id,
      title: snapshot.header.title,
      cwd: snapshot.header.cwd,
      createdAt: snapshot.header.createdAt,
      lastActivity: meta.lastActivity === undefined ? undefined : new Date(meta.lastActivity).toISOString(),
      idleDays: meta.idleDays,
      source,
      ...(meta.parentId === undefined ? {} : { parentId: meta.parentId }),
    })
    return true
  }

  /**
   * 手动删除：先删目标，再删它的直系子代理（origin==='subagent' 且 parentSession 指向目标）。
   * 不认普通 fork——历史 fork 也带 parentSession，只看它会误删。
   * 子代理仍在内存或运行中则跳过，避免删掉正在工作的会话。
   */
  const deleteSessionWithOrphans = async id => {
    const snapshots = await persistence.list()
    const target = snapshots.find(snapshot => snapshot?.header?.id === id)
    if (target === undefined) return { ok: false, error: 'not-found' }
    const orphans = snapshots.filter(snapshot => {
      const header = snapshot?.header
      if (header === undefined || header.id === id) return false
      return header.origin === 'subagent' && header.parentSession === id && !isLive(header.id)
    })
    if (!await deleteSession(target, { source: 'manual' })) return { ok: false, error: 'locate-failed' }
    const removed = []
    for (const orphan of orphans) {
      if (await deleteSession(orphan, { source: 'orphan', parentId: id })) removed.push(orphan.header.id)
    }
    return { ok: true, orphans: removed }
  }

  return { isLive, deleteSession, deleteSessionWithOrphans }
}
