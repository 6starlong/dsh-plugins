import { jsx } from 'react/jsx-runtime'

/** 同步字段输入：失焦提交、允许清空，沿用导入导出的横排字段样式。 */
export function SyncInput({ label, type = 'text', value, placeholder, disabled, onCommit, inputRef }) {
  return jsx('input', {
    type, key: value, defaultValue: value, placeholder, disabled, ref: inputRef,
    'aria-label': label, className: 'dsh-backup-restore-input',
    onBlur: event => {
      const next = event.target.value.trim()
      if (next !== value) onCommit(next)
      else event.target.value = value
    },
    onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur() },
  }, 'input')
}
