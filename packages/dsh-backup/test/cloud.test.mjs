import { describe, expect, it } from 'bun:test'
import { BACKUP_TOKEN_HEADER } from '../src/client/api.js'
import {
  chooseTransport, describeTransport, pickBackups, planRetention,
  releaseTag, validateRepo,
} from '../lib/github.js'
import { apply } from '../lib/index.js'

const CLOUD_LIST = '/api/starlong/dsh-backup/cloud/list'
const CLOUD_UPLOAD = '/api/starlong/dsh-backup/cloud/upload'
const CLOUD_UPLOAD_STATUS = '/api/starlong/dsh-backup/cloud/upload-status'
const CLOUD_RESTORE = '/api/starlong/dsh-backup/cloud/restore'

function setup(config = {}) {
  const handlers = {}
  const webServer = { register: ({ path, handler }) => { handlers[path] = handler; return () => {} } }
  let dispose
  const ctx = {
    effect: fn => { dispose = fn(); return () => dispose?.() },
    get: key => (key === 'webServer' ? webServer : undefined),
    connection: { requestRejection: () => undefined },
    logger: { debug() {}, warn() {}, info() {} },
  }
  apply(ctx, { 'dsh-backup': { enabled: true, ...config } })
  return { handlers, cleanup: () => dispose?.() }
}

function req(route, body = {}, headers = {}) {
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

function res() {
  const out = { status: null, payload: null }
  return { out, writeHead: status => { out.status = status }, end: data => { out.payload = data ? JSON.parse(data.toString()) : null } }
}

describe('GitHub Release 纯函数', () => {
  it('仓库名白名单', () => {
    expect(validateRepo(' owner/repo ')).toBe('owner/repo')
    expect(validateRepo('owner/repo/../x')).toBeNull()
    expect(validateRepo('')).toBeNull()
  })
  it('zip 名转 tag', () => {
    expect(releaseTag('dsh-backup_2026-11-28_08-30-00.zip')).toBe('dsh-backup_2026-11-28_08-30-00')
  })
  it('只挑本模块附件并按时间倒序', () => {
    const items = pickBackups([
      { id: 1, tag_name: 'v1', assets: [{ id: 9, name: 'dsh-backup_2026-11-28_08-30-00.zip', size: 100 }] },
      { id: 2, tag_name: 'dsh-backup_2026-11-27_08-30-00', published_at: '2026-11-27T00:00:00Z', assets: [{ id: 8, name: 'other.txt', size: 1 }, { id: 7, name: 'dsh-backup_2026-11-27_08-30-00.zip', size: 200 }] },
      { id: 3, tag_name: 'dsh-backup_2026-11-29_08-30-00', published_at: '2026-11-29T00:00:00Z', assets: [{ id: 6, name: 'dsh-backup_2026-11-29_08-30-00.zip', size: 300 }] },
      { id: 4, tag_name: 'dsh-backup_other-notes', published_at: '2026-11-30T00:00:00Z', assets: [{ id: 5, name: 'dsh-backup_2026-11-30_08-30-00.zip', size: 400 }] },
    ])
    expect(items.map(item => item.assetId)).toEqual([6, 7])
    expect(items[0].size).toBe(300)
  })
  it('保留排序以发布时间为准，与 commit 提交时间无关', () => {
    const items = pickBackups([
      { id: 1, tag_name: 'dsh-backup_2026-11-30_21-36-48', published_at: '2026-11-30T13:36:50Z', assets: [{ id: 1, name: 'dsh-backup_2026-11-30_21-36-48.zip', size: 100 }] },
      { id: 2, tag_name: 'dsh-backup_2026-11-29_08-30-00', published_at: '2026-11-29T00:30:00Z', assets: [{ id: 2, name: 'dsh-backup_2026-11-29_08-30-00.zip', size: 100 }] },
      { id: 3, tag_name: 'dsh-backup_2026-11-28_08-30-00', published_at: '2026-11-28T00:30:00Z', assets: [{ id: 3, name: 'dsh-backup_2026-11-28_08-30-00.zip', size: 100 }] },
      { id: 4, tag_name: 'dsh-backup_2026-11-27_08-30-00', published_at: '2026-11-27T00:30:00Z', assets: [{ id: 4, name: 'dsh-backup_2026-11-27_08-30-00.zip', size: 100 }] },
    ])
    expect(items.map(item => item.assetId)).toEqual([1, 2, 3, 4])
    expect(planRetention(items, 3)).toEqual([items[3]])
  })
  it('保留份数下限 3 上限 14', () => {
    const list = Array.from({ length: 20 }, (_, index) => ({ releaseId: index }))
    expect(planRetention(list, 1)).toEqual(list.slice(3))
    expect(planRetention(list, 99)).toEqual(list.slice(14))
    expect(planRetention(list.slice(0, 3), 7)).toEqual([])
  })
  it('决策结果不含代理地址与凭据', () => {
    expect(describeTransport({ mode: 'proxy', proxyUrl: 'http://secret:8080', reason: 'configured', direct: null, proxy: null }))
      .toEqual({ mode: 'proxy', directMs: null, proxyMs: null, reason: 'configured' })
  })
})

describe('代理决策', () => {
  const options = (direct, proxy, systemProxy = '') => ({
    systemProxy,
    measureDirect: async () => direct,
    measureProxy: async () => proxy,
  })
  it('配置代理时直接用，不测速', async () => {
    let probed = false
    const transport = await chooseTransport('http://host:7890', {
      measureDirect: async () => { probed = true; return { ms: 1 } },
      measureProxy: async () => { probed = true; return { ms: 1 } },
    })
    expect(transport.mode).toBe('proxy')
    expect(transport.reason).toBe('configured')
    expect(probed).toBe(false)
  })
  it('代理更快走代理，直连更快走直连', async () => {
    expect((await chooseTransport('', options({ ms: 50 }, { ms: 20 }, 'http://p'))).mode).toBe('proxy')
    expect((await chooseTransport('', options({ ms: 20 }, { ms: 50 }, 'http://p'))).mode).toBe('direct')
  })
  it('单线失败取成功那条，双失败报错', async () => {
    expect((await chooseTransport('', options({ error: 'timeout' }, { ms: 30 }, 'http://p'))).mode).toBe('proxy')
    expect((await chooseTransport('', options({ ms: 30 }, { error: 'bad proxy' }, 'http://p'))).mode).toBe('direct')
    await expect(chooseTransport('', options({ error: 'timeout' }, { error: 'bad proxy' }, 'http://p'))).rejects.toThrow('直连与代理均不可用')
  })
})

describe('云端路由', () => {
  it('注册十五个路由', () => {
    const { handlers, cleanup } = setup()
    expect(Object.keys(handlers).length).toBe(15)
    for (const route of [CLOUD_LIST, CLOUD_UPLOAD, CLOUD_UPLOAD_STATUS, CLOUD_RESTORE]) expect(typeof handlers[route]).toBe('function')
    cleanup()
  })
  it('缺配置直接拒绝，不发网络请求', async () => {
    const { handlers, cleanup } = setup()
    for (const route of [CLOUD_LIST, CLOUD_UPLOAD, CLOUD_RESTORE]) {
      const response = res()
      await handlers[route](req(route), response)
      expect(response.out.status).toBe(400)
      expect(response.out.payload.code).toBe('config')
    }
    cleanup()
  })
  it('无约定头返回 403', async () => {
    const { handlers, cleanup } = setup()
    const response = res()
    await handlers[CLOUD_LIST](req(CLOUD_LIST, {}, { [BACKUP_TOKEN_HEADER]: '' }), response)
    expect(response.out.status).toBe(403)
    cleanup()
  })
  it('非法 assetId 直接拒绝', async () => {
    const { handlers, cleanup } = setup({ repo: 'owner/repo', token: 'token' })
    const response = res()
    await handlers[CLOUD_RESTORE](req(CLOUD_RESTORE, { assetId: 'x' }), response)
    expect(response.out.status).toBe(400)
    cleanup()
  })
})
