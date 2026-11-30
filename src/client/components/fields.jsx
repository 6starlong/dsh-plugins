import { jsx, jsxs } from 'react/jsx-runtime'

/**
 * 天数输入行：标签 + 数字框 + 后缀，整组右对齐。
 * 归档天数与删除天数共用，钳制范围由 max 决定，回车与失焦都提交。
 */
export function DaysInput({ label, suffix, value, max, disabled, onCommit }) {
  return jsxs('div', {
    style: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' },
    children: [
      jsx('span', { style: { fontWeight: 400, fontSize: '13px' }, children: label }, 'label'),
      jsx('input', {
        type: 'number',
        min: 1,
        max,
        step: 1,
        defaultValue: String(value),
        disabled,
        'aria-label': label,
        style: {
          width: '56px',
          boxSizing: 'border-box',
          height: '28px',
          padding: '0 8px',
          textAlign: 'center',
          border: '0.5px solid var(--dsw-alias-border-l4)',
          borderRadius: 'var(--dsw-radius-md)',
          background: 'var(--dsw-alias-bg-layer-1)',
          color: 'var(--dsw-alias-label-primary)',
          font: 'inherit',
          fontSize: '13px',
        },
        onBlur: event => {
          const parsed = Number.parseInt(event.target.value, 10)
          if (!Number.isFinite(parsed)) {
            event.target.value = String(value)
            return
          }
          const days = Math.min(max, Math.max(1, parsed))
          event.target.value = String(days)
          if (days !== value) onCommit(days)
        },
        onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur() },
      }, String(value)),
      jsx('span', { style: { fontWeight: 400, fontSize: '13px' }, children: suffix }, 'suffix'),
    ],
  }, 'days')
}
