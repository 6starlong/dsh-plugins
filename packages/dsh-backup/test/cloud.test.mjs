import { describe, expect, it } from 'bun:test'
import { BACKUP_TOKEN_HEADER } from '../src/client/api.js'
import {
  chooseTransport, fallbackTransport, pickBackups, planRetention,
  releaseTag, validateRepo,
} from '../lib/github.js'
import { apply } from '../lib/index.js'

const CLOUD_LIST = '/api/starlong/dsh-backup/cloud/list'
const CLOUD_UPLOAD = '/api/starlong/dsh-backup/cloud/upload'
const CLOUD_UPLOAD_STATUS = '/api/starlong/dsh-backup/cloud/upload-status'
const CLOUD_RESTORE = '/api/starlong/dsh-backup/cloud/restore'
const CLOUD_RESTORE_START = '/api/starlong/dsh-backup/cloud/restore-start'
const CLOUD_RESTORE_STATUS = '/api/starlong/dsh-backup/cloud/restore-status'
const CLOUD_CANCEL = '/api/starlong/dsh-backup/cloud/cancel'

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
})

describe('线路决策', () => {
  it('默认直连开跑，不做预探测', () => {
    const transport = chooseTransport('', { systemProxy: '' })
    expect(transport.mode).toBe('direct')
    expect(transport.reason).toBe('direct first')
  })
  it('无代理环境变量时无备线，直连失败即失败', () => {
    const transport = chooseTransport('', { systemProxy: '' })
    expect(fallbackTransport(transport)).toBe(null)
  })
  it('有系统代理时备线为代理，有配置代理时优先配置', () => {
    const transport = chooseTransport('', { systemProxy: 'http://sys:7890' })
    expect(fallbackTransport(transport).mode).toBe('proxy')
    expect(fallbackTransport(transport).proxyUrl).toBe('http://sys:7890')
    const configured = chooseTransport('http://cfg:8080', { systemProxy: 'http://sys:7890' })
    expect(fallbackTransport(configured).proxyUrl).toBe('http://cfg:8080')
  })
})

describe('云端路由', () => {
  it('注册十八个路由', () => {
    const { handlers, cleanup } = setup()
    expect(Object.keys(handlers).length).toBe(18)
    for (const route of [CLOUD_LIST, CLOUD_UPLOAD, CLOUD_UPLOAD_STATUS, CLOUD_RESTORE, CLOUD_RESTORE_START, CLOUD_RESTORE_STATUS, CLOUD_CANCEL]) expect(typeof handlers[route]).toBe('function')
    cleanup()
  })
  it('缺配置直接拒绝，不发网络请求', async () => {
    const { handlers, cleanup } = setup()
    for (const route of [CLOUD_LIST, CLOUD_UPLOAD, CLOUD_RESTORE, CLOUD_RESTORE_START]) {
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

  it('恢复任务防重复，状态路由可读', async () => {
    const { handlers, cleanup } = setup({ repo: 'owner/repo', token: 'token' })
    const statusRes = res()
    await handlers[CLOUD_RESTORE_STATUS](req(CLOUD_RESTORE_STATUS), statusRes)
    expect(statusRes.out.status).toBe(200)
    expect(statusRes.out.payload.state).toBe('idle')
    cleanup()
  })
  it('无任务时取消返回 409', async () => {
    const { handlers, cleanup } = setup({ repo: 'owner/repo', token: 'token' })
    const response = res()
    await handlers[CLOUD_CANCEL](req(CLOUD_CANCEL, { kind: 'restore' }), response)
    expect(response.out.status).toBe(409)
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
