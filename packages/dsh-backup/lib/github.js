/**
 * GitHub Release 同步：默认直连；失败后仅在存在系统代理或配置代理时切换代理重试。
 * 直连走 node:https（不读环境变量代理），代理走 HTTP CONNECT 隧道后 TLS。
 * @module dsh-backup/github
 */
import { createReadStream, createWriteStream } from 'node:fs'
import { stat, unlink } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest, Agent as HttpsAgent } from 'node:https'
import { connect as tlsConnect } from 'node:tls'
import { pipeline } from 'node:stream/promises'

const API_HOST = 'api.github.com'
const UPLOAD_HOST = 'uploads.github.com'
const TAG_PREFIX = 'dsh-backup_'
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const ZIP_PATTERN = /^dsh-backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.zip$/
const TAG_PATTERN = /^dsh-backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/
const PROBE_TIMEOUT_MS = 8000
const REQUEST_TIMEOUT_MS = 10 * 60 * 1000
const STALE_TIMEOUT_MS = 20 * 1000
const USER_AGENT = 'dsh-backup'
const API_VERSION = '2022-11-28'

/** 直连探测用 node:https，绕开进程环境变量里的代理，确保测到的是真实直连。 */
export function measureDirect(targetUrl, timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise(resolve => {
    const target = new URL(targetUrl)
    const started = Date.now()
    let settled = false
    const finish = result => { if (settled) return; settled = true; resolve(result) }
    const req = httpsRequest({
      host: target.hostname,
      port: Number(target.port) || 443,
      path: target.pathname || '/',
      method: 'GET',
      timeout: timeoutMs,
      headers: { Host: target.hostname, 'User-Agent': USER_AGENT },
    }, res => {
      res.resume()
      finish({ ms: Date.now() - started })
    })
    req.on('timeout', () => { req.destroy(); finish({ error: 'timeout' }) })
    req.on('error', error => finish({ error: error?.message || String(error) }))
    req.end()
  })
}

/** 系统代理只认环境变量，与设置页输入框分开。 */
export function systemProxy() {
  return process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || ''
}

/** 代理探测走 CONNECT 隧道，失败只报自己这条线，不回退直连。 */
export function measureProxy(proxyUrl, targetUrl = 'https://' + API_HOST, timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise(resolve => {
    let proxy, target
    const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(proxyUrl) ? proxyUrl : 'http://' + proxyUrl
    try { proxy = new URL(normalized); target = new URL(targetUrl) }
    catch { resolve({ error: 'bad proxy url' }); return }
    if (proxy.protocol !== 'http:' && proxy.protocol !== 'https:') { resolve({ error: 'unsupported proxy protocol' }); return }
    const started = Date.now()
    let settled = false
    const finish = result => { if (settled) return; settled = true; resolve(result) }
    const headers = {}
    if (proxy.username || proxy.password) {
      const auth = decodeURIComponent(proxy.username) + ':' + decodeURIComponent(proxy.password)
      headers['proxy-authorization'] = 'Basic ' + Buffer.from(auth).toString('base64')
    }
    const requester = proxy.protocol === 'https:' ? httpsRequest : httpRequest
    const req = requester({
      host: proxy.hostname,
      port: Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT',
      path: target.hostname + ':' + (target.port || 443),
      headers,
      timeout: timeoutMs,
    })
    req.on('timeout', () => req.destroy())
    req.on('error', error => finish({ error: error?.message || String(error) }))
    req.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); finish({ error: 'proxy ' + res.statusCode }); return }
      const tls = tlsConnect({ socket, servername: target.hostname }, () => {
        tls.write('GET ' + (target.pathname || '/') + ' HTTP/1.1\r\nHost: ' + target.hostname + '\r\nConnection: close\r\nUser-Agent: ' + USER_AGENT + '\r\n\r\n')
      })
      tls.setTimeout(timeoutMs, () => tls.destroy())
      tls.on('error', error => finish({ error: error?.message || String(error) }))
      tls.on('data', () => {
        tls.destroy()
        finish({ ms: Date.now() - started })
      })
    })
    req.end()
  })
}

/** 默认直连开跑；配置代理优先认配置，否则有代理环境变量代理才留作备线。 */
export function chooseTransport(proxyRaw, options = {}) {
  const configured = typeof proxyRaw === 'string' ? proxyRaw.trim() : ''
  const sys = typeof options.systemProxy === 'string' ? options.systemProxy : systemProxy()
  const fallback = configured || sys
  const task = mode => ({ mode, proxyUrl: mode === 'proxy' ? fallback : '', reason: mode === 'direct' ? 'direct first' : 'configured', direct: null, proxy: null })
  const direct = task('direct')
  direct.fallback = fallback ? task('proxy') : null
  return direct
}

/** 失败后切换线路：仅当存在备线（环境变量或配置代理）时返回代理线路。 */
export function fallbackTransport(transport) {
  return transport?.fallback || null
}

function normalizeProxy(proxyUrl) {
  const raw = /^[a-z][a-z0-9+.-]*:\/\//i.test(proxyUrl) ? proxyUrl : 'http://' + proxyUrl
  const proxy = new URL(raw)
  if (proxy.protocol !== 'http:' && proxy.protocol !== 'https:') throw new Error('unsupported proxy protocol')
  return proxy
}

/** 建立到目标主机的 CONNECT 隧道，回调交回已握手的 TLSSocket。 */
function connectTunnel(proxyUrl, host, port, callback) {
  let proxy
  try { proxy = normalizeProxy(proxyUrl) }
  catch (error) { callback(error); return }
  const headers = { Host: host + ':' + port }
  if (proxy.username || proxy.password) {
    const auth = decodeURIComponent(proxy.username) + ':' + decodeURIComponent(proxy.password)
    headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(auth).toString('base64')
  }
  const requester = proxy.protocol === 'https:' ? httpsRequest : httpRequest
  let settled = false
  const finish = (error, socket) => { if (settled) return; settled = true; callback(error, socket) }
  const req = requester({
    host: proxy.hostname,
    port: Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80),
    method: 'CONNECT',
    path: host + ':' + port,
    headers,
    timeout: REQUEST_TIMEOUT_MS,
  })
  req.on('timeout', () => { req.destroy(); finish(new Error('proxy connect timeout')) })
  req.on('error', error => finish(error))
  req.on('connect', (res, socket) => {
    if (res.statusCode !== 200) { socket.destroy(); finish(new Error('proxy ' + res.statusCode)); return }
    const tls = tlsConnect({ socket, servername: host }, () => finish(null, tls))
    tls.on('error', error => finish(error))
    tls.setTimeout(REQUEST_TIMEOUT_MS, () => { tls.destroy(); finish(new Error('proxy tls timeout')) })
  })
  req.end()
}

/** 直连时 https.Agent 默认建连；代理时覆盖 createConnection 走隧道。 */
function agentFor(transport) {
  const agent = new HttpsAgent({ keepAlive: false })
  if (transport.mode === 'proxy') {
    const proxyUrl = transport.proxyUrl
    agent.createConnection = (options, callback) => {
      const host = options.host || options.hostname || ''
      const port = Number(options.port) || 443
      connectTunnel(proxyUrl, host, port, callback)
    }
  }
  return agent
}

function collectResponse(res, resolve, reject) {
  const chunks = []
  res.on('data', chunk => chunks.push(chunk))
  res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
  res.on('error', reject)
}

function rawRequestOnce(transport, options) {
  return new Promise((resolve, reject) => {
    const { host, path, method = 'GET', headers = {}, body = null } = options
    const req = httpsRequest({
      host, port: 443, path, method,
      agent: agentFor(transport),
      headers: { Host: host, 'User-Agent': USER_AGENT, ...headers },
      timeout: REQUEST_TIMEOUT_MS,
    }, res => collectResponse(res, resolve, reject))
    req.on('timeout', () => { req.destroy(new Error('request timeout')) })
    req.on('error', reject)
    if (body === null) req.end()
    else req.end(body)
  })
}

/** 网络层失败才换代理重试；HTTP 401/404 等业务错误不重试。 */
async function rawRequest(transport, options) {
  try {
    return await rawRequestOnce(transport, options)
  } catch (error) {
    const next = fallbackTransport(transport)
    if (!next) throw error
    return rawRequestOnce(next, options)
  }
}

/** 主动取消：用带 code 的错误区分用户取消与真实失败，避免误报。 */
function canceledError() {
  const error = new Error('已取消')
  error.code = 'CANCELED'
  return error
}

function openResponse(transport, url, headers, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(canceledError())
    const target = new URL(url)
    const req = httpsRequest({
      host: target.hostname,
      port: Number(target.port) || 443,
      path: target.pathname + target.search,
      method: 'GET',
      agent: agentFor(transport),
      headers: { Host: target.hostname, 'User-Agent': USER_AGENT, ...headers },
      timeout: REQUEST_TIMEOUT_MS,
    }, resolve)
    const onAbort = () => req.destroy(canceledError())
    signal?.addEventListener('abort', onAbort, { once: true })
    const cleanup = () => signal?.removeEventListener('abort', onAbort)
    req.on('timeout', () => { req.destroy(new Error('request timeout')) })
    req.on('error', error => { cleanup(); reject(error) })
    req.on('close', cleanup)
    req.end()
  })
}

function ghError(result) {
  let message = ''
  try {
    const json = JSON.parse(result.body.toString('utf8'))
    if (typeof json?.message === 'string') message = json.message
  } catch { /* 非 JSON 响应按状态码报错 */ }
  const error = new Error(message || ('GitHub HTTP ' + result.status))
  error.status = result.status
  return error
}

/** GitHub REST 请求，路径与参数都由内部构造，凭据只走 Authorization 头。 */
export async function githubApi(transport, repo, token, suffix, method = 'GET', payload = null) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': API_VERSION,
  }
  let body = null
  if (payload !== null) {
    body = Buffer.from(JSON.stringify(payload), 'utf8')
    headers['Content-Type'] = 'application/json'
    headers['Content-Length'] = String(body.length)
  }
  const result = await rawRequest(transport, { host: API_HOST, path: '/repos/' + repo + suffix, method, headers, body })
  if (result.status < 200 || result.status >= 300) throw ghError(result)
  if (result.status === 204 || result.body.length === 0) return null
  return JSON.parse(result.body.toString('utf8'))
}

export function listReleases(transport, repo, token) {
  return githubApi(transport, repo, token, '/releases?per_page=100')
}

export function createRelease(transport, repo, token, tag, name) {
  const stamp = String(name).replace(/^dsh-backup_/, '').replace(/\.zip$/, '')
  const [date = '', time = ''] = stamp.split('_')
  const [hh = '', mm = ''] = time.split('-')
  return githubApi(transport, repo, token, '/releases', 'POST', {
    tag_name: tag, name: 'dsh-backup ' + date + ' ' + hh + ':' + mm, body: 'Cloud backup created by dsh-backup', draft: false, prerelease: false,
  })
}

export function deleteRelease(transport, repo, token, releaseId) {
  return githubApi(transport, repo, token, '/releases/' + releaseId, 'DELETE')
}

/** 删 Release 不会删 Git tag，需单独删除，避免每次备份残留一个 tag。 */
export function deleteTag(transport, repo, token, tag) {
  return githubApi(transport, repo, token, '/git/refs/tags/' + encodeURIComponent(tag), 'DELETE')
}

/** 附件上传用文件流，避免 200MB 级备份整包进内存；直连失败且存在代理时换线重传。 */
export async function uploadReleaseAsset(transport, repo, token, releaseId, filePath, name, onProgress, signal, onSwitch) {
  const size = (await stat(filePath)).size
  async function attempt(current) {
    const path = '/repos/' + repo + '/releases/' + releaseId + '/assets?name=' + encodeURIComponent(name)
    const headers = {
      Host: UPLOAD_HOST,
      'User-Agent': USER_AGENT,
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': API_VERSION,
      'Content-Type': 'application/zip',
      'Content-Length': String(size),
    }
    const result = await new Promise((resolve, reject) => {
      const req = httpsRequest({
        host: UPLOAD_HOST, port: 443, path, method: 'POST',
        agent: agentFor(current), headers, timeout: REQUEST_TIMEOUT_MS,
      }, res => collectResponse(res, resolve, reject))
      req.on('timeout', () => { req.destroy(new Error('request timeout')) })
      req.on('error', reject)
      const source = createReadStream(filePath)
      let sent = 0
      let lastPercent = -1
      if (typeof onProgress === 'function') {
        source.on('data', chunk => {
          sent += chunk.length
          const percent = Math.floor(sent / size * 100)
          if (percent !== lastPercent) { lastPercent = percent; onProgress(sent, size) }
        })
      }
      const onAbort = () => { req.destroy(canceledError()); source.destroy() }
      signal?.addEventListener('abort', onAbort, { once: true })
      source.on('error', error => { req.destroy(); reject(error) })
      source.pipe(req)
    })
    if (result.status < 200 || result.status >= 300) throw ghError(result)
    const json = JSON.parse(result.body.toString('utf8') || '{}')
    return { assetId: json.id, size, name }
  }
  try {
    return await attempt(transport)
  } catch (error) {
    if (error?.code === 'CANCELED' || signal?.aborted) throw error
    const next = fallbackTransport(transport)
    if (!next) throw error
    onSwitch?.()
    onProgress?.(0, size)
    return await attempt(next)
  }
}

/** 私有仓库附件走 API 下载；302 到签名 URL 后不再带 Token。失败且有代理时换线续传。 */
export async function downloadReleaseAsset(transport, repo, token, assetId, destPath, onProgress, signal, onSwitch) {
  async function fetchAsset(current, offset, dest) {
    let url = 'https://' + API_HOST + '/repos/' + repo + '/releases/assets/' + assetId
    let headers = {
      Accept: 'application/octet-stream',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': API_VERSION,
    }
    if (offset > 0) headers.Range = 'bytes=' + offset + '-'
    for (let hop = 0; hop < 6; hop++) {
      const res = await openResponse(current, url, headers, signal)
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        url = new URL(res.headers.location, url).href
        headers = { Accept: 'application/octet-stream' }
        if (offset > 0) headers.Range = 'bytes=' + offset + '-'
        continue
      }
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume()
        throw new Error('下载备份失败：HTTP ' + res.statusCode)
      }
      const partial = res.statusCode === 206
      if (offset > 0 && !partial) {
        res.resume()
        throw new Error('服务器不支持断点续传')
      }
      const base = partial ? offset : 0
      const size = (Number(res.headers['content-length']) || 0) + base
      let received = 0
      let lastPercent = -1
      if (size > 0 && typeof onProgress === 'function') {
        res.on('data', chunk => {
          received += chunk.length
          const downloaded = base + received
          const percent = Math.floor(downloaded / size * 100)
          if (percent !== lastPercent) { lastPercent = percent; onProgress(downloaded, size) }
        })
      }
      let onAbort = null
      if (signal) {
        if (signal.aborted) throw canceledError()
        onAbort = () => res.destroy(canceledError())
        signal.addEventListener('abort', onAbort, { once: true })
      }
      // 连接建立但长时间无字节视为卡死，主动断开以触发换线
      let staleTimer = null
      const resetStale = () => {
        clearTimeout(staleTimer)
        staleTimer = setTimeout(() => res.destroy(new Error('下载长时间无进展')), STALE_TIMEOUT_MS)
      }
      res.on('data', resetStale)
      try {
        resetStale()
        await pipeline(res, createWriteStream(dest, { flags: partial ? 'a' : 'w', mode: 0o600 }))
      } finally {
        clearTimeout(staleTimer)
        res.off('data', resetStale)
        if (onAbort) signal.removeEventListener('abort', onAbort)
      }
      return { bytes: (await stat(dest)).size }
    }
    throw new Error('下载备份失败：重定向次数过多')
  }
  try {
    return await fetchAsset(transport, 0, destPath)
  } catch (error) {
    if (error?.code === 'CANCELED' || signal?.aborted) throw error
    const next = fallbackTransport(transport)
    if (!next) throw error
    const offset = (await stat(destPath).catch(() => null))?.size || 0
    onSwitch?.()
    onProgress?.(0, offset)
    try {
      return await fetchAsset(next, offset, destPath)
    } catch (retryError) {
      await unlink(destPath).catch(() => {})
      throw retryError
    }
  }
}

/** 仓库名白名单，防路径注入。 */
export function validateRepo(repo) {
  const value = typeof repo === 'string' ? repo.trim() : ''
  return REPO_PATTERN.test(value) ? value : null
}

/** 备份 zip 名转 Release tag：去 .zip 后缀，与本地文件名一一对应。 */
export function releaseTag(zipName) {
  return String(zipName).replace(/\.zip$/, '')
}

/** 只列本模块产出的备份附件，按创建时间倒序。 */
export function pickBackups(releases) {
  const list = Array.isArray(releases) ? releases : []
  const items = []
  for (const release of list) {
    if (!release || typeof release.tag_name !== 'string' || !TAG_PATTERN.test(release.tag_name)) continue
    const assets = Array.isArray(release.assets) ? release.assets : []
    for (const asset of assets) {
      if (!asset || typeof asset.name !== 'string' || !ZIP_PATTERN.test(asset.name)) continue
      items.push({
        releaseId: release.id,
        tag: release.tag_name,
        assetId: asset.id,
        name: asset.name,
        size: Number(asset.size) || 0,
        publishedAt: release.published_at || null,
      })
    }
  }
  const stamp = item => String(item.publishedAt || '') || String(item.name || '').replace(/\.zip$/, '').replace(/^dsh-backup_/, '')
  items.sort((a, b) => stamp(b).localeCompare(stamp(a)) || String(b.name || '').localeCompare(String(a.name || '')))
  return items
}

/** 超出保留份数的旧 Release，最少留 3 份最多留 14 份。 */
export function planRetention(items, keepRaw) {
  const keep = Math.max(3, Math.min(14, Math.round(Number(keepRaw) || 7)))
  return items.slice(keep)
}
