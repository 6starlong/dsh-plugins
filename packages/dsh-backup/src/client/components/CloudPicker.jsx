import { jsx, jsxs } from 'react/jsx-runtime'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

/** 云端恢复选择器：列出远端备份，选中后交给服务端还原流程。 */
export function CloudPicker({ t, open, items, loading, error, selected, onSelect, onConfirm, onClose, onReload, busy, formatBytes, closing }) {
  if (!open) return null
  const list = Array.isArray(items) ? items : []
  return jsxs('div', {
    className: 'dsh-backup-cloud-picker' + (closing ? ' is-closing' : ''), role: 'dialog', 'aria-label': t('backupCloudList'),
    children: [
      jsxs('div', { className: 'dsh-backup-cloud-head', children: [
        jsx('span', { className: 'dsh-backup-cloud-title', children: t('backupCloudList') }, 'title'),
        jsx(Button, { variant: 'ghost', size: 'sm', disabled: loading || busy, onClick: onReload, children: t('backupCloudReload') }, 'reload'),
      ] }, 'head'),
      loading
        ? jsxs('div', { className: 'dsh-backup-tree-skeleton', role: 'status', 'aria-label': t('backupCloudLoading'), children: [70].map((w, i) => jsxs('div', { className: 'dsh-backup-tree-skeleton-row', children: [jsx('span', { className: 'dsh-backup-tree-skeleton-icon' }, 'icon'), jsx('span', { className: 'dsh-backup-tree-skeleton-line', style: { width: w + '%' } }, 'line')] }, 'sk-' + i)) }, 'skeleton')
        : list.length === 0
          ? jsx('p', { className: 'dsh-backup-cloud-empty', children: t('backupCloudEmpty') }, 'empty')
          : jsx('ul', { className: 'dsh-backup-cloud-list', children: list.map(item => jsx('li', {
              className: 'dsh-backup-cloud-item' + (selected === item.assetId ? ' is-selected' : ''),
              children: jsxs('button', {
                type: 'button', className: 'dsh-backup-cloud-item-main', disabled: busy,
                onClick: () => onSelect(item.assetId),
                children: [
                  jsx('span', { className: 'dsh-backup-cloud-name', children: item.name }, 'name'),
                  jsx('span', { className: 'dsh-backup-cloud-meta', children: formatBytes(item.size) }, 'meta'),
                ],
              }, 'pick'),
            }, 'item-' + item.assetId)) }, 'list'),
      error ? jsx('p', { className: 'dsh-backup-restore-error', role: 'alert', children: error }, 'error') : null,
      jsxs('div', { className: 'dsh-backup-restore-actions', children: [
        jsx(Button, { variant: 'ghost', size: 'sm', disabled: busy, onClick: onClose, children: t('backupCloudCancel') }, 'cancel'),
        jsx(Button, { variant: 'outline', size: 'sm', disabled: busy || selected == null || list.length === 0, onClick: onConfirm, children: busy ? t('backupCloudRestoring') : t('backupCloudConfirm') }, 'confirm'),
      ] }, 'actions'),
    ],
  }, 'cloud-picker')
}
