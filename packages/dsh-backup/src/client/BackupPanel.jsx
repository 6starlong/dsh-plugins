import { useState, useEffect, useRef } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { STYLE } from './styles.js'
import { SyncInput } from './fields.jsx'
import { formatBytes, formatBackupTime } from './format.js'
import { SettingRow } from './components/SettingRow.jsx'
import { CloudPicker } from './components/CloudPicker.jsx'
import { DisclosureRow } from './components/DisclosureRow.jsx'
import { PresetSelect } from './components/PresetSelect.jsx'
import { TreeSection } from './components/TreeSection.jsx'
import { ExportSection } from './components/ExportSection.jsx'
import { RestoreSection } from './components/RestoreSection.jsx'
import { BACKUP_EXPORT_ROUTE, BACKUP_TOKEN_HEADER, BACKUP_TREE_ROUTE, BACKUP_PRESET_ROUTE, BACKUP_REVEAL_ROUTE, BACKUP_VERSIONS_ROUTE, BACKUP_VERIFY_ROUTE, BACKUP_RESTORE_STREAM_ROUTE, BACKUP_UPLOAD_ROUTE, BACKUP_TEST_ROUTE, BACKUP_CLOUD_LIST_ROUTE, BACKUP_CLOUD_UPLOAD_ROUTE, BACKUP_CLOUD_UPLOAD_STATUS_ROUTE, BACKUP_CLOUD_RESTORE_START_ROUTE, BACKUP_CLOUD_RESTORE_STATUS_ROUTE, BACKUP_CLOUD_CANCEL_ROUTE, resolveApiUrl } from './api.js'
import { SegmentedControl } from './components/SegmentedControl.jsx'

/**
 * 备份同步卡片：持有全部面板状态与请求，渲染拆到 components/ 下的分区块组件。
 * 云端任务与目录树、预设共享同一份状态，仍留在本组件内串联。
 */
export function BackupPanel(props) {
  const { t, useBackupCard } = props
  const state = useBackupCard(snapshot => snapshot)
  const [treeData, setTreeData] = useState({})
  const [summary, setSummary] = useState(null)
  const [expanded, setExpanded] = useState({})
  const [overrides, setOverrides] = useState({})
  const [regex, setRegex] = useState('')
  const [regexDraft, setRegexDraft] = useState('')
  const [presets, setPresets] = useState([])
  const [presetName, setPresetName] = useState('')
  // 连续点击时闭包里的 presetName 还是旧值，落盘要读 ref，否则第一次自动建预设会被建两遍。
  const presetNameRef = useRef('')
  // 勾选与规则编辑可能同时触发保存，落盘串行排队并读最新规则，避免后到的旧内容覆盖先到的新内容。
  const ruleRef = useRef({ overrides: {}, regex: '' })
  const saveQueueRef = useRef(Promise.resolve())
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportPassword, setExportPassword] = useState('')
  const [exportConfirm, setExportConfirm] = useState('')
  const [exportError, setExportError] = useState('')
  const [backingUp, setBackingUp] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [restorePhase, setRestorePhase] = useState(-1)
  const [restoreResult, setRestoreResult] = useState(null)
  const [restoreError, setRestoreError] = useState('')
  const [restoreFileName, setRestoreFileName] = useState('')
  const [restorePassword, setRestorePassword] = useState('')
  const [restoreStarted, setRestoreStarted] = useState(false)
  const [restoreValidated, setRestoreValidated] = useState(false)
  const restoreStartedRef = useRef(false)
  const fileInputRef = useRef(null)
  const restoreFileRef = useRef(null)
  const [versions, setVersions] = useState({ count: 0, latest: null })
  const [error, setError] = useState(null)
  const [sectionOpen, setSectionOpen] = useState({})
  const [cloudTask, setCloudTask] = useState(null)
  const [cloudError, setCloudError] = useState('')
  const [proxyTesting, setProxyTesting] = useState(false)
  const [proxyTestResult, setProxyTestResult] = useState(null)
  const [cloudPickerOpen, setCloudPickerOpen] = useState(false)
  const [cloudClosing, setCloudClosing] = useState(false)
  const [cloudItems, setCloudItems] = useState([])
  const [cloudLoading, setCloudLoading] = useState(false)
  const [cloudSelected, setCloudSelected] = useState(null)
  const [cloudNotice, setCloudNotice] = useState('')
  const proxyInputRef = useRef(null)
  const repoInputRef = useRef(null)
  const tokenInputRef = useRef(null)
  // 记录最近一次失焦提交，供按钮点击处等待落盘完成。
  const pendingCommitRef = useRef(null)
  const closeTimerRef = useRef(null)
  const cloudUploading = cloudTask?.status === 'running' && cloudTask?.kind !== 'restore'
  const cloudRestoring = cloudTask?.status === 'running' && cloudTask?.kind === 'restore'
  const cloudBusy = cloudUploading || cloudRestoring
  const currentProxy = () => proxyInputRef.current?.value?.trim() || ''
  const cloudStageText = () => {
    const task = cloudTask
    if (!task) return ''
    if (task.status === 'canceled') return t('backupCloudCanceled')
    if (task.status === 'success' && task.kind !== 'restore') {
      const result = task.result || {}
      const extra = Number(result.removed) > 0 ? t('backupCloudPruned').replace('{count}', String(result.removed)) : ''
      return t('backupCloudUploaded').replace('{name}', result.name || '').replace('{size}', formatBytes(result.bytes || 0)) + extra
    }
    if (task.status === 'success' && task.kind === 'restore') {
      const result = task.result || {}
      const installFailed = Number(result.failed) || 0
      return t('backupCloudRestored') + '：' + t('backupRestoreSummary')
        .replace('{added}', String(result.written ?? 0)).replace('{overwritten}', String(result.overwritten ?? 0)).replace('{installed}', String(result.installed ?? 0)) +
        (installFailed > 0 ? t('backupRestorePluginFailed').replace('{count}', String(installFailed)) : '') + t('backupRestoreRestart')
    }
    if (task.status === 'failed') {
      const prefix = t(task.kind === 'restore' ? 'backupCloudRestoreFailed' : 'backupCloudUploadFailed')
      return prefix + (task.code === 'password' ? t('backupPasswordWrong') : (task.error || ''))
    }
    if (task.notice) return task.notice
    const stage = String(task.stage || (task.kind === 'restore' ? 'download' : 'pack'))
    if (stage === 'upload' || stage === 'download') {
      const percent = task.size > 0 ? Math.min(100, Math.round(task.sent / task.size * 100)) + '%' : ''
      return t('backupCloudStage' + stage.charAt(0).toUpperCase() + stage.slice(1)).replace(' {size}', percent ? ' ' + percent : '')
    }
    if (stage === 'verify' || stage === 'files' || stage === 'modules') return t('backupRestorePhase' + stage.charAt(0).toUpperCase() + stage.slice(1))
    return t('backupCloudStage' + stage.charAt(0).toUpperCase() + stage.slice(1))
  }
  const loadCloudList = async () => {
    setCloudLoading(true)
    setCloudNotice('')
    setCloudError('')
    try {
      // 刷新按钮点击时输入框刚失焦，提交仍在进行；先等落盘再读云端配置。
      if (pendingCommitRef.current) await pendingCommitRef.current
      const data = await request(BACKUP_CLOUD_LIST_ROUTE, { proxy: currentProxy() })
      setCloudItems(data.items || [])
      setCloudSelected(null)
      return true
    } catch (e) {
      setCloudError(e?.code === 'repo' ? t('backupCloudBadRepo') : (e?.code === 'config' ? t('backupCloudNeedConfig') : (e?.message || '')))
      setCloudItems([])
      return false
    } finally {
      setCloudLoading(false)
    }
  }
  // 关闭弹框时先挂退出动画，200ms 后再卸载，避免「一下就没了」。
  const closeCloudPicker = () => {
    if (!cloudPickerOpen) return
    setCloudClosing(true)
    closeTimerRef.current = setTimeout(() => { setCloudPickerOpen(false); setCloudClosing(false) }, 200)
  }

  const runCloudRestore = async () => {
    if (cloudSelected === null || cloudBusy) return
    setCloudError('')
    setCloudNotice('')
    try {
      const data = await request(BACKUP_CLOUD_RESTORE_START_ROUTE, { assetId: cloudSelected, proxy: currentProxy() })
      if (!data?.started) throw new Error(t('backupCloudRestoreFailed'))
      setCloudTask({ status: 'running', stage: 'select', sent: 0, size: 0, result: null, error: '', kind: 'restore' })
      closeCloudPicker()
      void pollCloudTask()
    } catch (e) {
      setCloudError(e?.code === 'password' ? t('backupPasswordWrong') : (e?.message || ''))
    }
  }
  const runCloud = async kind => {
    if (cloudBusy) return
    setCloudError('')
    setCloudNotice('')
    // 点击时输入框可能刚失焦、提交仍在进行，先等落盘再判断，否则首次点击会误判为未配置。
    if (pendingCommitRef.current) await pendingCommitRef.current
    const repo = repoInputRef.current ? repoInputRef.current.value.trim() : String(state.repo || '').trim()
    const token = tokenInputRef.current ? tokenInputRef.current.value.trim() : String(state.token || '').trim()
    if (!repo || !token) {
      closeCloudPicker()
      setCloudError(t('backupCloudNeedConfig'))
      return
    }
    if (kind === 'restore') {
      // 列表拿不到就只留行内错误，不弹空壳弹层。
      if (!await loadCloudList()) return
      // 撤掉待执行的关闭定时器，避免刚打开又被上一次动画关掉。
      clearTimeout(closeTimerRef.current)
      setCloudClosing(false)
      setCloudPickerOpen(true)
      return
    }
    try {
      const data = await request(BACKUP_CLOUD_UPLOAD_ROUTE, { proxy: currentProxy() })
      if (!data?.started) throw new Error(t('backupCloudUploadFailed'))
      setCloudTask({ status: 'running', stage: 'select', sent: 0, size: 0, result: null, error: '', kind: 'upload' })
      closeCloudPicker()
      void pollCloudTask()
    } catch (e) {
      setCloudError(e?.code === 'repo' ? t('backupCloudBadRepo') : (e?.code === 'config' ? t('backupCloudNeedConfig') : (e?.message || '')))
    }
  }
  const runProxyTest = async () => {
    if (proxyTesting) return
    setProxyTesting(true)
    setProxyTestResult(null)
    try {
      const proxy = proxyInputRef.current?.value?.trim() || ''
      const data = await request(BACKUP_TEST_ROUTE, { proxy })
      const fmt = r => r?.ms != null ? r.ms + 'ms' : (r?.error === 'timeout' ? t('backupProxyTimeout') : (r?.error ? t('backupProxyFailed') + ' (' + r.error + ')' : t('backupProxyFailed')))
      const proxyPart = t('backupProxyVia') + ' ' + (data.proxyConfigured ? fmt(data.proxy) : t('backupProxyNoProxy'))
      setProxyTestResult(proxyPart + ' · ' + t('backupProxyDirect') + ' ' + fmt(data.direct))
    } catch (e) {
      setProxyTestResult(e?.message || t('backupRestoreFailed'))
    } finally {
      setProxyTesting(false)
    }
  }
  const treeBoxRef = useRef(null)
  const [treeHeight, setTreeHeight] = useState(null)
  const toggleSection = key => setSectionOpen(prev => ({ ...prev, [key]: !prev[key] }))

  useEffect(() => {
    let cancelled = false
    const boot = async () => {
      // 选中预设时交给下面的回读 effect 加载，避免空规则树请求覆盖预设树
      if (state.preset) return
      setLoading(true)
      try {
        const res = await fetch(resolveApiUrl(BACKUP_TREE_ROUTE), {
          method: 'POST',
          headers: { 'content-type': 'application/json', [BACKUP_TOKEN_HEADER]: '1' },
          body: JSON.stringify({ path: '', overrides: {}, regex: '' }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok !== true) throw new Error(data?.error || String(res.status))
        if (cancelled) return
        setTreeData({ '': data.nodes || [] })
        setSummary(data.stats || null)
        setPresets(data.presets || [])
      } catch (e) { if (!cancelled) setError(e?.message || '') }
      finally { if (!cancelled) setLoading(false) }
    }
    void boot()
    return () => { cancelled = true }
  }, [])

  const request = async (route, body) => {
    const res = await fetch(resolveApiUrl(route), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [BACKUP_TOKEN_HEADER]: '1' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.ok !== true) {
      const err = new Error(data?.error || String(res.status))
      err.code = data?.code
      throw err
    }
    return data
  }
  const pollCloudTask = async () => {
    try {
      const [upload, restore] = await Promise.all([
        request(BACKUP_CLOUD_UPLOAD_STATUS_ROUTE, {}),
        request(BACKUP_CLOUD_RESTORE_STATUS_ROUTE, {}),
      ])
      const pick = (a, b) => {
        if (a?.state === 'running') return a
        if (b?.state === 'running') return b
        if (!a || a.state === 'idle') return b
        if (!b || b.state === 'idle') return a
        return (a.task?.finishedAt || '') >= (b.task?.finishedAt || '') ? a : b
      }
      const active = pick(upload, restore)
      const task = active?.state === 'idle' ? null : (active?.task || null)
      setCloudTask(prev => JSON.stringify(prev) === JSON.stringify(task) ? prev : task)
    } catch { /* 状态查询失败时保留上一次状态 */ }
  }
  const cancelCloudTask = async () => {
    try {
      await request(BACKUP_CLOUD_CANCEL_ROUTE, { kind: cloudTask?.kind === 'restore' ? 'restore' : 'upload' })
      await pollCloudTask()
    } catch (e) { setCloudError(e?.message || '') }
  }
  const uploadFile = async file => {
    const res = await fetch(resolveApiUrl(BACKUP_UPLOAD_ROUTE), {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', [BACKUP_TOKEN_HEADER]: '1' },
      body: file,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.ok !== true) throw new Error(data?.error || String(res.status))
    return data
  }
  const streamRestore = async (payload, onStage) => {
    const res = await fetch(resolveApiUrl(BACKUP_RESTORE_STREAM_ROUTE), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept': 'text/event-stream', [BACKUP_TOKEN_HEADER]: '1' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data?.error || String(res.status))
    }
    const reader = res.body?.getReader?.()
    if (!reader) throw new Error('当前环境不支持流式读取')
    const decoder = new TextDecoder()
    let buffer = ''
    let finalResult = null
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let at
      while ((at = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, at)
        buffer = buffer.slice(at + 2)
        const lines = block.split('\n')
        const event = (lines.find(line => line.startsWith('event:')) || '').slice(6).trim() || 'message'
        const raw = (lines.find(line => line.startsWith('data:')) || '').slice(5).trim()
        if (!raw) continue
        const data = JSON.parse(raw)
        if (event === 'stage') onStage?.(data.phase)
        else if (event === 'done') finalResult = data.result
        else if (event === 'error') {
          const err = new Error(data.error || '还原失败')
          err.code = data.code
          throw err
        }
      }
    }
    if (!finalResult) throw new Error('还原结束但未返回结果')
    return finalResult
  }
  const loadVersions = async () => {
    try {
      const data = await request(BACKUP_VERSIONS_ROUTE, {})
      setVersions({ count: data.count || 0, latest: data.latest || null })
    } catch { /* 版本概览失败不影响设置页 */ }
  }
  useEffect(() => { void loadVersions() }, [])
  useEffect(() => {
    void pollCloudTask()
    const timer = setInterval(() => void pollCloudTask(), 2000)
    return () => { clearInterval(timer); clearTimeout(closeTimerRef.current) }
  }, [])
  // 原生文件选择器选 zip；会话内 pathFor 拿不到真实路径，保留 File 供上传字节。
  const pickRestoreFile = event => {
    const input = event?.target
    const file = input?.files?.[0]
    if (input) input.value = ''
    resetRestore()
    if (!file) return
    if (!/\.zip$/i.test(file.name || '')) {
      setRestoreError('请选择 zip 备份文件')
      setRestorePhase(-2)
      setRestoreOpen(true)
      return
    }
    restoreFileRef.current = file
    setRestoreFileName(file.name)
    setRestoreOpen(true)
  }
  const toggleRestoreRow = () => {
    if (restoreOpen) {
      if (restoreBusy) return
      setRestoreOpen(false)
      return
    }
    resetRestore()
    setRestoreOpen(true)
  }
  const resetRestore = () => {
    restoreFileRef.current = null
    restoreStartedRef.current = false
    setRestoreFileName('')
    setRestorePassword('')
    setRestoreStarted(false)
    setRestoreValidated(false)
    setRestoreError('')
    setRestoreResult(null)
    setRestorePhase(-1)
  }
  const verifyRestore = async path => {
    setRestoreValidated(false)
    try {
      await request(BACKUP_VERIFY_ROUTE, { path, password: restorePassword || undefined, passwordOnly: true })
      return true
    } catch (e) {
      setRestoreError(e?.code === 'password' ? t('backupPasswordWrong') : (e?.message || String(e)))
      setRestorePhase(-2)
      return false
    }
  }
  const runRestore = async () => {
    const file = restoreFileRef.current
    if (!file || restoreStartedRef.current) return
    restoreStartedRef.current = true
    setRestoreStarted(true)
    setRestoreError('')
    setRestoreResult(null)
    setRestorePhase(0)
    try {
      const uploaded = await uploadFile(file)
      if (!await verifyRestore(uploaded.path)) {
        restoreStartedRef.current = false
        setRestoreStarted(false)
        return
      }
      setRestoreValidated(true)
      const payload = { path: uploaded.path, password: restorePassword || undefined }
      const result = await streamRestore(payload, phase => {
        if (phase < 3) setRestorePhase(phase)
      })
      setRestoreResult(result)
      setRestorePhase(3)
    } catch (e) {
      setRestoreError(e?.code === 'password' ? t('backupPasswordWrong') : (e?.message || String(e)))
      setRestorePhase(-2)
      setRestoreStarted(false)
    } finally {
      restoreStartedRef.current = false
    }
  }
  const closeRestore = () => { setRestoreOpen(false) }
  const restoreBusy = restoreStarted && restorePhase < 3
  /** 导入按钮：没选文件先提示，还原完成后变成重新导入。 */
  const submitRestore = () => {
    if (!restoreFileRef.current) {
      setRestoreError(t('backupRestoreNeedFile'))
      return
    }
    if (restorePhase === 3) { resetRestore(); return }
    void runRestore()
  }
  useEffect(() => {
    const active = state.preset || ''
    if (active && active !== presetName) {
      presetNameRef.current = active
      setPresetName(active)
      void loadPreset(active)
    }
  }, [state.preset])

  // 预设清单单独拉取：树的请求会因等待扫描而慢，不能让它拖住下拉框里的选项。
  const refreshPresets = async () => {
    try {
      const data = await request(BACKUP_PRESET_ROUTE, { action: 'list' })
      setPresets(data.presets || [])
    } catch { /* 清单拉取失败时保留上一次结果 */ }
  }
  useEffect(() => { void refreshPresets() }, [])
  const loadChildren = async (path, ov, rg) => {
    const data = await request(BACKUP_TREE_ROUTE, { path, overrides: ov, regex: rg })
    setTreeData(prev => ({ ...prev, [path]: data.nodes || [] }))
    setPresets(data.presets || [])
  }
  const reloadAll = async (ov, rg) => {
    setTreeHeight(treeBoxRef.current?.offsetHeight ?? null)
    setLoading(true)
    setError(null)
    try {
      const data = await request(BACKUP_TREE_ROUTE, { path: '', overrides: ov, regex: rg })
      const next = { '': data.nodes || [] }
      for (const path of Object.keys(expanded)) {
        if (path !== '') {
          const sub = await request(BACKUP_TREE_ROUTE, { path, overrides: ov, regex: rg })
          next[path] = sub.nodes || []
        }
      }
      setTreeData(next)
      setSummary(data.stats || null)
      setPresets(data.presets || [])
    } catch (e) { setError(e?.message || '') }
    finally { setLoading(false); setTreeHeight(null) }
  }
  /** 规则一改就落盘；没有当前预设时服务端续号新建，前端只认返回的名字。 */
  const persistPreset = (ov, rg) => {
    ruleRef.current = { overrides: ov, regex: rg }
    if (!state.writable) return saveQueueRef.current
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      try {
        const data = await request(BACKUP_PRESET_ROUTE, {
          action: 'save',
          name: presetNameRef.current || undefined,
          overrides: ruleRef.current.overrides,
          regex: ruleRef.current.regex,
        })
        setPresets(data.presets || [])
        if (data.name && data.name !== presetNameRef.current) {
          presetNameRef.current = data.name
          setPresetName(data.name)
          props.setBackupPreset?.(data.name)
        }
      } catch (e) { setError(e?.message || '') }
    })
    return saveQueueRef.current
  }
  const toggleNode = async node => {
    const next = { ...overrides }
    const prefix = node.rel + '/'
    if (!node.included) {
      // 纳入时清掉子树内更精确的排除覆盖，否则半勾父节点勾选后仍是半勾
      next[node.rel] = true
      for (const key of Object.keys(next)) {
        if (key !== node.rel && key.startsWith(prefix) && next[key] === false) delete next[key]
      }
    } else {
      next[node.rel] = false
    }
    setOverrides(next)
    await persistPreset(next, regex)
    await reloadAll(next, regex)
  }
  const toggleExpand = async node => {
    if (node.kind !== 'directory') return
    const was = !!expanded[node.rel]
    setExpanded(prev => ({ ...prev, [node.rel]: !was }))
    if (was || treeData[node.rel]) return
    try { await loadChildren(node.rel, overrides, regex) } catch (e) { setError(e?.message || '') }
  }
  /** 排除规则只在点「应用规则」时生效：草稿不落盘，避免输入中途就改动备份范围。 */
  const commitRegex = async () => {
    if (regexDraft === regex) return
    setRegex(regexDraft)
    await persistPreset(overrides, regexDraft)
    await reloadAll(overrides, regexDraft)
  }
  /** 只改文件名，不切当前预设；改的是正在用的那个才需要把配置里的 preset 一起换掉。 */
  const renamePreset = async (from, next) => {
    try {
      const data = await request(BACKUP_PRESET_ROUTE, { action: 'rename', name: from, nextName: next })
      setPresets(data.presets || [])
      if (from === presetName) {
        presetNameRef.current = next
        setPresetName(next)
        props.setBackupPreset?.(next)
      }
    } catch (e) {
      // 同名或非法名直接放弃改名，输入框还原成原名，不额外报错。
      if (e?.code !== 'exists') setError(e?.message || '')
    }
  }
  const loadPreset = async name => {
    const target = name ?? presetName
    if (!target) {
      setOverrides({}); setRegex(''); setRegexDraft(''); setExpanded({})
      ruleRef.current = { overrides: {}, regex: '' }
      presetNameRef.current = ''
      props.setBackupPreset?.('')
      await reloadAll({}, '')
      return
    }
    try {
      const data = await request(BACKUP_PRESET_ROUTE, { action: 'load', name: target })
      const ov = data.overrides || {}
      const rg = data.regex || ''
      setOverrides(ov); setRegex(rg); setRegexDraft(rg); setExpanded({})
      ruleRef.current = { overrides: ov, regex: rg }
      presetNameRef.current = target
      props.setBackupPreset?.(target)
      await reloadAll(ov, rg)
    } catch (e) { setError(e?.message || '') }
  }
  const removeOverride = async key => {
    const next = { ...overrides }
    delete next[key]
    setOverrides(next)
    await persistPreset(next, regex)
    await reloadAll(next, regex)
  }
  const deletePreset = async name => {
    const target = name || presetName
    if (!target) return
    try {
      const data = await request(BACKUP_PRESET_ROUTE, { action: 'delete', name: target })
      setPresets(data.presets || [])
      // 删的是当前选中的预设才回落，删别的预设不影响正在用的规则。
      if (target !== presetName) return
      presetNameRef.current = ''
      setPresetName('')
      props.setBackupPreset?.('')
      await loadPreset('')
    } catch (e) { setError(e?.message || '') }
  }
  const revealFolder = async () => {
    try { await request(BACKUP_REVEAL_ROUTE, {}) } catch (e) { setError(e?.message || '') }
  }
  const pickDirectory = async () => {
    const picker = globalThis.__DSH_DIRECTORY_PICKER__
    if (picker && typeof picker.pick === 'function') return picker.pick()
    throw new Error('目录选择器不可用')
  }
  const runExport = async () => {
    if (exporting) return
    let dir
    try { dir = await pickDirectory() } catch (e) { setError(e?.message || '目录选择器不可用'); return }
    if (!dir) return
    setExporting(true)
    setError(null)
    try {
      await request(BACKUP_EXPORT_ROUTE, { overrides, regex, preset: presetName || undefined, dir, password: exportPassword || undefined })
      await loadVersions()
    } catch (e) { setError(e?.message || '') }
    finally { setExporting(false) }
  }
  const toggleExportRow = () => {
    if (exporting) return
    if (exportOpen) { setExportOpen(false); return }
    setExportPassword('')
    setExportConfirm('')
    setExportError('')
    setExportOpen(true)
  }
  const confirmExport = () => {
    if (exportPassword !== exportConfirm) { setExportError(t('backupPasswordMismatch')); return }
    setExportError('')
    void runExport()
  }
  const runBackupNow = async () => {
    if (backingUp) return
    setBackingUp(true)
    setError(null)
    try {
      await request(BACKUP_EXPORT_ROUTE, { overrides, regex, preset: presetName || undefined })
      await loadVersions()
    } catch (e) { setError(e?.message || '') }
    finally { setBackingUp(false) }
  }
  const presetControl = jsx(PresetSelect, {
    t, presets, presetName,
    onSelect: name => { setPresetName(name); void loadPreset(name) },
    onRefresh: refreshPresets,
    onRename: renamePreset,
    onDelete: deletePreset,
  }, 'preset-select')
  return jsxs('div', {
    className: 'dsh-backup-form',
    children: [
      jsx(DisclosureRow, {
        label: t('backupSync'),
        open: !!sectionOpen.sync,
        onToggle: () => toggleSection('sync'),
        actionLabel: sectionOpen.sync ? t('backupRestoreClose') : t('backupConfigure'),
        children: jsxs('div', {
          className: 'dsh-backup-sync-body',
          children: [
            jsxs('div', {
              className: 'dsh-backup-restore-inline',
              children: [
                jsxs('div', {
                  className: 'dsh-backup-restore-fields',
                  children: [
                    jsxs('div', { className: 'dsh-backup-restore-field', children: [
                      jsx('span', { className: 'dsh-backup-restore-label', children: t('backupRepo') }, 'repo-label'),
                      jsx(SyncInput, { label: t('backupRepo'), value: state.repo, placeholder: t('backupRepoDesc'), disabled: !state.writable, inputRef: repoInputRef, onCommit: next => { pendingCommitRef.current = props.setBackupRepo(next) } }, 'repo-input'),
                    ] }, 'repo-field'),
                    jsxs('div', { className: 'dsh-backup-restore-field', children: [
                      jsx('span', { className: 'dsh-backup-restore-label', children: '令牌' }, 'token-label'),
                      jsx(SyncInput, { label: '令牌', type: 'password', value: state.token, placeholder: t('backupTokenPlaceholder'), disabled: !state.writable, inputRef: tokenInputRef, onCommit: next => { pendingCommitRef.current = props.setBackupToken(next) } }, 'token-input'),
                    ] }, 'token-field'),
                    jsxs('div', { className: 'dsh-backup-restore-field', children: [
                      jsx('span', { className: 'dsh-backup-restore-label', children: t('backupPassword') }, 'password-label'),
                      jsx(SyncInput, { label: t('backupPassword'), type: 'password', value: state.password, placeholder: t('backupPasswordPlaceholder'), disabled: !state.writable, onCommit: props.setBackupPassword }, 'password-input'),
                    ] }, 'password-field'),
                    jsxs('div', { className: 'dsh-backup-restore-field', children: [
                      jsx('span', { className: 'dsh-backup-restore-label', children: t('backupProxy') }, 'proxy-label'),
                      jsx(SyncInput, { label: t('backupProxy'), value: state.proxy, placeholder: t('backupProxyPlaceholder'), disabled: !state.writable, onCommit: next => { pendingCommitRef.current = props.setBackupProxy(next) }, inputRef: proxyInputRef }, 'proxy-input'),
                      jsx(Button, { variant: 'outline', size: 'sm', disabled: proxyTesting || !state.writable, onClick: runProxyTest, children: proxyTesting ? t('backupProxyTesting') : t('backupProxyTest') }, 'proxy-test'),
                    ] }, 'proxy-field'),
                  ],
                }, 'fields'),
                proxyTestResult ? jsx('p', { className: 'dsh-backup-restore-hint dsh-backup-text-in', role: 'status', children: proxyTestResult }, 'proxy-test-result') : null,
                cloudNotice ? jsx('p', { className: 'dsh-backup-restore-hint dsh-backup-text-in', role: 'status', children: cloudNotice }, 'cloud-notice') : null,
                cloudTask && cloudTask.status === 'running' ? jsx('p', { className: 'dsh-backup-restore-hint dsh-backup-cloud-stage', role: 'status', children: cloudStageText() + ' · ' + t('backupCloudStageHint') }, 'cloud-stage') : null,
                cloudTask && cloudTask.status !== 'running' ? jsx('p', { className: 'dsh-backup-cloud-stage ' + (cloudTask.status === 'failed' ? 'dsh-backup-restore-error' : 'dsh-backup-restore-hint'), role: cloudTask.status === 'failed' ? 'alert' : 'status', children: cloudStageText() }, 'cloud-result') : null,
                cloudError ? jsx('p', { className: 'dsh-backup-restore-error', role: 'alert', children: cloudError }, 'cloud-error') : null,
                jsx('div', {
                  className: 'dsh-backup-restore-actions',
                  children: [
                    cloudBusy ? jsx('span', { className: 'dsh-backup-cancel-wrap', children: jsx(Button, { variant: 'outline', size: 'sm', onClick: cancelCloudTask, children: t('backupCloudCancel') }, 'cloud-cancel') }, 'cloud-cancel-wrap') : null,
                    jsx(Button, { variant: 'ghost', size: 'sm', disabled: cloudBusy || !state.writable, onClick: () => runCloud('restore'), children: cloudRestoring ? t('backupCloudRestoring') : t('backupCloudRestore') }, 'cloud-restore'),
                    jsx(Button, { variant: 'outline', size: 'sm', disabled: cloudBusy || !state.writable, onClick: () => runCloud('upload'), children: cloudUploading ? t('backupCloudUploading') : t('backupCloudUpload') }, 'cloud-upload'),
                  ],
                }, 'cloud-actions'),
                cloudPickerOpen ? jsx(CloudPicker, {
                  t, open: cloudPickerOpen, items: cloudItems, loading: cloudLoading,
                  selected: cloudSelected, busy: cloudBusy,
                  onSelect: setCloudSelected, onConfirm: runCloudRestore,
                  onClose: closeCloudPicker, onReload: loadCloudList,
                  closing: cloudClosing,
                  formatBytes,
                }, 'cloud-picker') : null,
              ],
            }, 'sync-inline'),
          ],
        }, 'sync-body'),
      }, 'sync-disclosure'),
      jsx(DisclosureRow, {
        label: t('backupList'),
        description: t('backupListDesc'),
        open: !!sectionOpen.tree,
        onToggle: () => toggleSection('tree'),
        actionLabel: sectionOpen.tree ? t('backupRestoreClose') : t('backupConfigure'),
        control: presetControl,
        children: jsx(TreeSection, {
          t, loading, summary, treeData, expanded, overrides, regex, regexDraft,
          treeBoxRef, treeHeight,
          onRefresh: () => reloadAll(overrides, regex),
          onToggleNode: toggleNode,
          onToggleExpand: toggleExpand,
          onRemoveOverride: removeOverride,
          onChangeRegex: setRegexDraft,
          onApplyRegex: () => { void commitRegex() },
        }, 'tree-section'),
      }, 'tree-disclosure'),
      jsx(ExportSection, {
        t, writable: state.writable, exporting, open: exportOpen,
        password: exportPassword, confirm: exportConfirm, error: exportError,
        onToggle: toggleExportRow,
        onChangePassword: setExportPassword,
        onChangeConfirm: setExportConfirm,
        onConfirm: confirmExport,
        onCancel: toggleExportRow,
      }, 'export-section'),
      jsx(RestoreSection, {
        t, open: restoreOpen, busy: restoreBusy, started: restoreStarted, validated: restoreValidated,
        phase: restorePhase, result: restoreResult, error: restoreError,
        fileName: restoreFileName, password: restorePassword, fileInputRef,
        onToggle: toggleRestoreRow,
        onPickFile: pickRestoreFile,
        onPassword: setRestorePassword,
        onClose: closeRestore,
        onSubmit: submitRestore,
      }, 'restore-section'),
      jsx(SettingRow, {
        label: t('backupAutoBackup'),
        description: t('backupAutoBackupDesc'),
        control: jsx(SegmentedControl, {
          label: t('backupAutoBackup'),
          options: [
            { value: 0, label: t('backupAutoOff') },
            { value: 1, label: t('backupHour1') },
            { value: 6, label: t('backupHour6') },
            { value: 24, label: t('backupDay1') },
            { value: 168, label: t('backupWeek1') },
          ],
          value: Number(state.autoBackupHours) || 0,
          disabled: !state.writable,
          onChange: props.setAutoBackup,
        }, 'auto-segment'),
      }, 'auto-row'),
      jsx(SettingRow, {
        label: t('backupRetention'),
        description: t('backupRetentionDesc'),
        control: jsx(SegmentedControl, {
          label: t('backupRetention'),
          options: [3, 7, 14].map(n => ({ value: n, label: String(n) })),
          value: Number(state.retention) || 7,
          disabled: !state.writable,
          onChange: props.setRetention,
        }, 'retention-segment'),
      }, 'retention-row'),
      jsx(SettingRow, {
        label: t('backupFolder'),
        description: t('backupFolderDesc'),
        control: jsx(Button, {
          variant: 'ghost', size: 'sm',
          onClick: revealFolder,
          children: t('backupReveal'),
        }, 'reveal'),
      }, 'folder-row'),
      jsx(SettingRow, {
        label: t('backupVersion'),
        description: versions.count > 0
          ? versions.count + t('backupVersionsCount') + ' · ' + t('backupVersionsLatest') + formatBackupTime(versions.latest)
          : t('backupVersionsNone'),
        control: jsx(Button, {
          variant: 'ghost', size: 'sm',
          disabled: backingUp || !state.writable,
          onClick: runBackupNow,
          children: backingUp ? t('backupExporting') : t('backupBackupNow'),
        }, 'backup-now'),
      }, 'version-row'),
      error ? jsx('p', { className: 'dsh-backup-form-note', role: 'alert', style: { ...STYLE.hint, color: 'var(--dsw-alias-state-error-primary)' }, children: t('backupError') + '：' + error }, 'error') : null,
    ],
  })
}
