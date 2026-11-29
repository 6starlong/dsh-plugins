import { jsx, jsxs } from 'react/jsx-runtime'
import { BackupPanel } from './BackupPanel.jsx'
import { STYLE } from './styles.js'

/**
 * 独立安装时的设置页入口：启用开关归插件列表，关闭的插件不会注册设置页，
 * 所以这里只承载配置面板，不再判断启用状态。
 */
export function BackupSettingsPage({ t, view, ...panelProps }) {
  if (view === 'summary') return null
  return jsxs('div', {
    children: [
      jsx('div', {
        style: STYLE.pageHead,
        children: jsx('span', { style: STYLE.pageTitle, children: t('backupPage') }, 'title'),
      }, 'page'),
      jsx(BackupPanel, { ...panelProps, t }, 'panel'),
    ],
  })
}
