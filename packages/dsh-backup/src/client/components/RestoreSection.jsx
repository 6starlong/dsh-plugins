import { jsx, jsxs } from 'react/jsx-runtime'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { SettingRow } from './SettingRow.jsx'
import { RestoreOverlay } from './RestoreOverlay.jsx'

/**
 * 导入区：选本地 zip、填口令、流式还原。
 * 文件对象与还原进度由面板持有，这里只渲染当前阶段。
 */
export function RestoreSection({
  t, open, busy, started, validated, phase, result, error, fileName, password,
  fileInputRef, onToggle, onPickFile, onPassword, onClose, onSubmit,
}) {
  return jsxs('div', {
    children: [
      jsx(SettingRow, {
        label: t('backupImportTitle'),
        control: open
          ? jsx(Button, { variant: 'ghost', size: 'sm', disabled: busy, onClick: onToggle, children: t('backupRestoreClose') }, 'close')
          : jsx(Button, { variant: 'ghost', size: 'sm', onClick: onToggle, children: t('backupImportZip') }, 'import'),
      }, 'import-row'),
      open ? jsxs('div', {
        className: 'dsh-backup-restore-inline',
        children: [
          jsx('input', { ref: fileInputRef, type: 'file', accept: '.zip', style: { display: 'none' }, onChange: onPickFile }, 'file-input'),
          jsxs('div', {
            className: 'dsh-backup-restore-fields',
            children: [
              jsx('div', {
                className: 'dsh-backup-restore-field',
                children: [
                  jsx('span', { className: 'dsh-backup-restore-label', children: t('backupRestoreFile') }, 'label'),
                  jsx('span', { className: 'dsh-backup-restore-value', title: fileName || undefined, children: fileName || t('backupRestoreUnselected') }, 'value'),
                  jsx(Button, { variant: 'ghost', size: 'sm', disabled: busy, onClick: () => fileInputRef.current?.click(), children: t('backupRestoreChoose') }, 'choose'),
                ],
              }, 'file-field'),
              jsx('div', {
                className: 'dsh-backup-restore-field',
                children: [
                  jsx('span', { className: 'dsh-backup-restore-label', children: t('backupPassword') }, 'password-label'),
                  jsx('input', {
                    type: 'password',
                    className: 'dsh-backup-restore-input',
                    placeholder: t('backupPasswordPlaceholder'),
                    value: password,
                    disabled: busy,
                    onChange: event => onPassword(event.target.value),
                  }, 'password-input'),
                ],
              }, 'password-field'),
            ],
          }, 'fields'),
          jsx('p', { className: 'dsh-backup-restore-hint', children: t('backupRestoreBody') }, 'hint'),
          !started && error ? jsx('p', { className: 'dsh-backup-restore-error', role: 'alert', children: error }, 'pre-error') : null,
          started && validated ? jsx(RestoreOverlay, {
            t, open, phase,
            result, error, onClose,
          }, 'restore-overlay') : null,
          jsx('div', {
            className: 'dsh-backup-restore-actions',
            children: [
              jsx(Button, { variant: 'ghost', size: 'sm', disabled: busy, onClick: onClose, children: t('backupRestoreCancel') }, 'cancel'),
              jsx(Button, {
                variant: 'outline', size: 'sm', disabled: busy,
                onClick: onSubmit,
                children: phase === 3 ? t('backupReimport') : (busy ? t('backupRestoring') : t('backupImport')),
              }, 'import'),
            ],
          }, 'footer'),
        ],
      }, 'restore-inline') : null,
    ],
  }, 'restore-section')
}
