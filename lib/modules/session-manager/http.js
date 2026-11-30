/**
 * 本机删除路由：请求鉴权、JSON 收发与路由注册。
 */
import { DELETE_ROUTE, DELETE_TOKEN_HEADER } from './config.js'

/** 请求头取值：host 可能被代理改写成 :authority。 */
function requestHost(request) {
  const headers = request?.headers ?? {}
  const raw = headers.host ?? headers[':authority']
  return typeof raw === 'string' ? raw : ''
}

/** 回环地址判定：含 localhost、127.x、::1 与 IPv4 映射的 ::ffff:127.x。 */
function isLoopbackHost(value) {
  const raw = String(value ?? '').toLowerCase().replace(/^\[|\]$/g, '')
  if (raw === '::1') return true
  const host = raw.startsWith('::ffff:') ? raw.slice(7) : raw.split(':')[0]
  return host === 'localhost' || host === 'localhost.' || /^127(?:\.\d{1,3}){3}$/.test(host)
}

/**
 * 只接受本机同源请求：约定头 + 回环来源 + 同源站点头 + origin 与 host 对齐。
 * 缺 origin 时按 host 的回环归属放行，兼容同源 GET/POST 不带 origin 的客户端。
 */
function isTrustedLocalRequest(request) {
  if (request?.headers?.[DELETE_TOKEN_HEADER] !== '1') return false
  if (!isLoopbackHost(request?.socket?.remoteAddress)) return false
  const site = request?.headers?.['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin') return false
  const origin = request?.headers?.origin
  if (origin === undefined || origin === '') {
    const host = requestHost(request)
    try { return host !== '' && isLoopbackHost(new URL(`http://${host}`).hostname) } catch { return false }
  }
  try {
    const url = new URL(origin)
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && isLoopbackHost(url.hostname) && url.host === requestHost(request)
  } catch { return false }
}

/** 读 JSON 请求体；不是合法 JSON 时返回 undefined。 */
function readJsonBody(request) {
  return new Promise(resolve => {
    let raw = ''
    let overflow = false
    request.on?.('data', chunk => {
      if (overflow) return
      raw += chunk
      if (raw.length > 64 * 1024) { overflow = true; resolve(undefined) }
    })
    request.on?.('end', () => {
      if (overflow) return
      try { resolve(JSON.parse(raw)) } catch { resolve(undefined) }
    })
    request.on?.('error', () => resolve(undefined))
  })
}

/** 写 JSON 响应；响应对象缺方法时静默跳过，不让路由抛错。 */
function sendJson(response, status, value) {
  response?.writeHead?.(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response?.end?.(JSON.stringify(value))
}

/** DSH 官方鉴权：connection 服务存在时按其裁决；缺失时返回 undefined 退回本地校验。 */
function connectionRejection(ctx, request) {
  let connection
  try { connection = Reflect.get(ctx, 'connection') } catch { return undefined }
  if (connection === undefined || typeof connection.requestRejection !== 'function') return undefined
  try { return connection.requestRejection(request) } catch { return undefined }
}

/** 官方鉴权优先，非 undefined 时按状态码拒绝。 */
function rejectByConnection(ctx, request, response) {
  const status = connectionRejection(ctx, request)
  if (status === undefined) return false
  response?.writeHead?.(status)
  response?.end?.()
  return true
}

/**
 * 在 webServer 上注册删除路由，返回 ctx.effect 的 disposer。
 * 服务缺失或注册失败只降级，不影响自动归档/删除。
 */
export function registerDeleteRoute(ctx, deleteSessionWithOrphans) {
  ctx.effect(() => {
    const webServer = ctx.get?.('webServer') ?? ctx.webServer
    if (webServer === undefined || typeof webServer.register !== 'function') return () => {}
    let disposeRoute
    try {
      disposeRoute = webServer.register({
        kind: 'exact',
        path: DELETE_ROUTE,
        handler: async (request, response) => {
          if (rejectByConnection(ctx, request, response)) return
          if (request.method !== 'POST') {
            response?.writeHead?.(405, { allow: 'POST' })
            response?.end?.()
            return
          }
          if (!isTrustedLocalRequest(request)) {
            sendJson(response, 403, { ok: false, error: 'forbidden' })
            return
          }
          const body = await readJsonBody(request)
          const id = typeof body?.sessionId === 'string' ? body.sessionId : ''
          if (id === '') {
            sendJson(response, 400, { ok: false, error: 'invalid session id' })
            return
          }
          try {
            const result = await deleteSessionWithOrphans(id)
            sendJson(response, result.ok ? 200 : 404, result)
          } catch (error) {
            ctx.logger?.warn?.('[dsh-plugins] 手动删除会话失败: %s', error)
            sendJson(response, 500, { ok: false, error: 'delete failed' })
          }
        },
      })
    } catch (error) {
      ctx.logger?.warn?.('[dsh-plugins] 注册删除路由失败: %s', error)
    }
    return () => {
      try { disposeRoute?.() } catch { /* 宿主已回收服务 */ }
    }
  }, 'dsh-plugins 会话删除路由')
}
