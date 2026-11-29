import { jsx, jsxs } from 'react/jsx-runtime'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { SettingRow } from './SettingRow.jsx'

/** 导出区：可选口令，导出到本地 zip。 */
export function ExportSection({ t, writable, exporting, open, password, confirm, error, onToggle, onChangePassword, onChangeConfirm, onConfirm, onCancel }) {
  return jsxs('div', {
    children: [
      jsx(SettingRow, {
        label: t('backupExportTitle'),
        control: open
          ? jsx(Button, { variant: 'ghost', size: 'sm', disabled: exporting, onClick: onToggle, children: t('backupRestoreClose') }, 'close')
          : jsx(Button, { variant: 'ghost', size: 'sm', onClick: onToggle, children: t('backupExport') }, 'export'),
      }, 'export-row'),
      open ? jsxs('div', {
        className: 'dsh-backup-restore-inline',
        children: [
          jsxs('div', {
            className: 'dsh-backup-restore-fields',
            children: [
              jsx('div', {
                className: 'dsh-backup-restore-field',
                children: [
                  jsx('span', { className: 'dsh-backup-restore-label', children: t('backupPassword') }, 'password-label'),
                  jsx('input', {
                    type: 'password',
                    className: 'dsh-backup-restore-input',
                    placeholder: t('backupPasswordPlaceholder'),
                    value: password,
                    disabled: exporting,
                    onChange: event => onChangePassword(event.target.value),
                  }, 'password-input'),
                ],
              }, 'password-field'),
              jsx('div', {
                className: 'dsh-backup-restore-field',
                children: [
                  jsx('span', { className: 'dsh-backup-restore-label', children: t('backupPasswordConfirm') }, 'confirm-label'),
                  jsx('input', {
                    type: 'password',
                    className: 'dsh-backup-restore-input',
                    placeholder: t('backupPasswordPlaceholder'),
                    value: confirm,
                    disabled: exporting,
                    onChange: event => onChangeConfirm(event.target.value),
                  }, 'confirm-input'),
                ],
              }, 'confirm-field'),
            ],
          }, 'fields'),
          error ? jsx('p', { className: 'dsh-backup-restore-error', role: 'alert', children: error }, 'error') : null,
          jsx('div', {
            className: 'dsh-backup-restore-actions',
            children: [
              jsx(Button, { variant: 'ghost', size: 'sm', disabled: exporting, onClick: onCancel, children: t('backupRestoreCancel') }, 'cancel'),
              jsx(Button, {
                variant: 'outline', size: 'sm', disabled: exporting || !writable,
                onClick: onConfirm,
                children: exporting ? t('backupExporting') : t('backupExport'),
              }, 'export'),
            ],
          }, 'actions'),
        ],
      }, 'export-inline') : null,
    ],
  }, 'export-section')
}
