import { jsxs, jsx } from 'react/jsx-runtime'

/**
 * 设置页导航图标：云表示备份目标，上下箭头表示上传备份与恢复两个方向。
 * 用 currentColor 描边，跟随导航选中态与主题，不写死颜色。
 */
export function BackupSettingsIcon({ size = 16 }) {
  return jsxs('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    children: [
      jsx('path', { d: 'M4.6 12.4h6.7a2.6 2.6 0 0 0 .3-5.2 3.9 3.9 0 0 0-7.5-1 2.7 2.7 0 0 0 .5 6.2Z' }, 'cloud'),
      jsx('path', { d: 'M6.4 10.6V7.9m0 0-.9.9m.9-.9.9.9' }, 'up'),
      jsx('path', { d: 'M9.6 7.4v2.7m0 0 .9-.9m-.9.9-.9-.9' }, 'down'),
    ],
  })
}
