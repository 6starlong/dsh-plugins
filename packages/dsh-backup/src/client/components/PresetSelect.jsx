import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

// 预设名要当文件名，12 个字符够区分，与服务端 PRESET_NAME 上限保持一致。
const PRESET_NAME_MAX = 12

/**
 * 预设下拉：选中即切规则；✎ 就地改名、🗑 删除，都只出现在已保存的预设行上。
 * 改名与删除的真实请求由面板发起，这里只管输入框与菜单的开关状态。
 */
export function PresetSelect({ t, presets, presetName, onSelect, onRefresh, onRename, onDelete }) {
  const [open, setOpen] = useState(false)
  // 正在改名的预设名，空串表示没有在编辑；改名输入框就地出现在该选项行里。
  const [editing, setEditing] = useState('')
  const [draft, setDraft] = useState('')
  const rootRef = useRef(null)
  // 只用页面内的按下事件关闭菜单：窗口失焦（切到别的应用、点开控制台）时不应收起。
  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = ev => { if (!rootRef.current?.contains(ev.target)) setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const cancelRename = () => { setEditing(''); setDraft('') }
  /** 点 ✎ 进入改名；已在改同一个时再点一次即提交，等价于回车。 */
  const startRename = name => {
    if (editing === name) { void commitRename(); return }
    setEditing(name)
    setDraft(name)
  }
  /** 只改文件名，不切当前预设；失败原因由面板记录，这里只负责收起输入框。 */
  const commitRename = async () => {
    const from = editing
    // 只留字母、数字、下划线与连字符，其余（路径分隔符、标点、空格）在落盘前去掉。
    const next = draft.replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, PRESET_NAME_MAX)
    if (!from || !next || next === from) return cancelRename()
    await onRename(from, next)
    cancelRename()
  }

  return jsxs('div', {
    className: 'dsh-backup-select',
    ref: rootRef,
    children: [
      jsxs('button', {
        type: 'button', className: 'dsh-backup-select-trigger',
        'aria-haspopup': 'listbox', 'aria-expanded': open,
        // 展开时顺手刷新清单，磁盘上新出现的预设不用等树扫描。
        onClick: () => setOpen(v => { if (!v) void onRefresh(); return !v }),
        children: [
          jsx('span', { children: presetName || t('backupDefaultPreset') }, 'label'),
          jsx('span', { className: 'dsh-backup-select-caret', children: '▾' }, 'caret'),
        ],
      }, 'trigger'),
      open ? jsx('div', {
        className: 'dsh-backup-select-menu', role: 'listbox',
        children: [
          jsx('div', {
            key: '__default__', className: 'dsh-backup-select-row' + (!presetName ? ' is-selected' : ''),
            children: jsx('button', {
              type: 'button', role: 'option', 'aria-selected': !presetName,
              className: 'dsh-backup-select-option',
              onClick: () => { setOpen(false); onSelect('') },
              children: t('backupDefaultPreset'),
            }, 'opt-default'),
          }, 'row-default'),
          ...presets.map(n => jsx('div', {
            key: n, className: 'dsh-backup-select-row' + (n === presetName ? ' is-selected' : ''),
            children: [
              editing === n
                ? jsx('input', {
                  type: 'text', className: 'dsh-backup-preset-rename', value: draft,
                  'aria-label': t('backupPresetRename'), autoFocus: true, maxLength: PRESET_NAME_MAX,
                  // 逐字过滤会打断中文输入法的组合态，这里只收原文，非法字符留到提交时清洗。
                  onChange: e => setDraft(e.target.value),
                  // 失焦即放弃改名，只有回车或再点一次 ✎ 才提交，避免误触改名。
                  onBlur: () => cancelRename(),
                  onKeyDown: e => {
                    if (e.key === 'Enter') { e.preventDefault(); void commitRename() }
                    if (e.key === 'Escape') { e.preventDefault(); cancelRename() }
                  },
                }, 'rename-input')
                : jsx('button', {
                  type: 'button', role: 'option', 'aria-selected': n === presetName,
                  className: 'dsh-backup-select-option',
                  onClick: () => { setOpen(false); onSelect(n) },
                  children: n,
                }, 'opt-' + n),
              // 按下图标时不抢走输入框焦点，否则先触发失焦提交、再按旧名字执行删除。
              jsx('button', {
                type: 'button', className: 'dsh-backup-preset-action', title: t('backupPresetRename'),
                'aria-label': t('backupPresetRename'),
                onMouseDown: e => e.preventDefault(),
                onClick: () => startRename(n), children: '✎',
              }, 'rename'),
              jsx('button', {
                type: 'button', className: 'dsh-backup-preset-action dsh-backup-danger-text', title: t('backupDeletePreset'),
                'aria-label': t('backupDeletePreset'),
                onMouseDown: e => e.preventDefault(),
                onClick: () => { if (editing === n) cancelRename(); void onDelete(n) }, children: '🗑',
              }, 'delete'),
            ],
          }, 'row-' + n)),
        ],
      }, 'menu') : null,
    ],
  }, 'preset-select-control')
}
