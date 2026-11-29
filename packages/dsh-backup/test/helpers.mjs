import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BACKUP_TOKEN_HEADER } from '../src/client/api.js'

/**
 * 由调用方传入 apply，本模块不静态导入入口文件：
 * 需要 mock 依赖的测试必须先装 mock 再动态导入入口，静态导入会提前执行。
 * 假宿主把注册的路由收进 handlers；config 默认合并进 'dsh-backup' 配置段，
 * flat 为 true 时按独立安装的形态直接平铺（loader 把条目 config 原样传入）。
 * reject 模拟官方鉴权裁决，workspaceRegistry 供工作区相关路由取用。
 */
export function setupWith(apply) {
  return function setup(config = {}, { reject, workspaceRegistry, flat = false } = {}) {
    const handlers = {}
    const webServer = { register: ({ path, handler }) => { handlers[path] = handler; return () => {} } }
    let dispose
    const ctx = {
      effect: fn => { dispose = fn(); return () => dispose?.() },
      get: key => (key === 'webServer' ? webServer : key === 'workspaceRegistry' ? workspaceRegistry : undefined),
      connection: { requestRejection: reject ?? (() => undefined) },
      logger: { debug() {}, warn() {}, info() {} },
    }
    apply(ctx, flat ? { enabled: true, ...config } : { 'dsh-backup': { enabled: true, ...config } })
    return { handlers, cleanup: () => dispose?.() }
  }
}

/** 带鉴权头与回环来源的假请求，end 事件在微任务里补发请求体。 */
export function req(route, body = {}, headers = {}) {
  const listeners = {}
  return {
    headers: { host: '127.0.0.1:51234', 'sec-fetch-site': 'same-origin', [BACKUP_TOKEN_HEADER]: '1', ...headers },
    socket: { remoteAddress: '127.0.0.1' },
    url: route,
    on: (ev, cb) => {
      ;(listeners[ev] ||= []).push(cb)
      if (ev === 'end') queueMicrotask(() => {
        const payload = JSON.stringify(body)
        for (const data of listeners.data || []) data(payload)
        for (const end of listeners.end || []) end()
      })
    },
  }
}

/** 假响应：记录状态码，end 时把 JSON 载荷解析出来。 */
export function res() {
  const out = { status: null, payload: null }
  return { out, writeHead: status => { out.status = status }, end: data => { out.payload = data ? JSON.parse(data.toString()) : null } }
}

/** 把 DSH_HOME 指向一次性临时目录，退出时恢复原值并删除目录。 */
export function homeSandbox(prefix) {
  return async function withHome(fn) {
    const prev = process.env.DSH_HOME
    const root = mkdtempSync(join(tmpdir(), prefix))
    process.env.DSH_HOME = root
    try { return await fn(root) } finally {
      if (prev === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = prev
      rmSync(root, { recursive: true, force: true })
    }
  }
}
