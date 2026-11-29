import { jsx, jsxs } from 'react/jsx-runtime'
import { Button, FileTypeIcon, classifyFileType } from '@deepseek-ai/dsh-client-ui-primitives'
import { formatBytes, reasonLabel } from '../format.js'

/**
 * 备份范围区：目录树勾选 + 已调整清单 + 排除规则。
 * 扫描结果与规则都由面板持有，这里只负责渲染与把交互回传。
 */
export function TreeSection({
  t, loading, summary, treeData, expanded, overrides, regex, regexDraft,
  presetControl, treeBoxRef, treeHeight,
  onRefresh, onToggleNode, onToggleExpand, onRemoveOverride, onChangeRegex, onApplyRegex,
}) {
  const iconKindForRel = rel => {
    for (const nodes of Object.values(treeData)) {
      const node = (nodes || []).find(item => item.rel === rel)
      if (node) return node.kind === 'directory' ? 'folder' : classifyFileType(node.name)
    }
    return classifyFileType(rel.split(/[\\/]/).pop() || rel)
  }

  const renderNode = (node, depth) => jsxs('div', {
    key: node.rel,
    className: 'dsh-backup-tree-item',
    children: [
      jsxs('div', {
        className: 'dsh-backup-tree-row',
        style: { paddingLeft: depth * 18 },
        children: [
          jsx('input', {
            type: 'checkbox', checked: node.included,
            ref: el => { if (el) el.indeterminate = !!node.partial },
            onChange: () => onToggleNode(node),
            onClick: event => event.stopPropagation(),
            'aria-label': node.rel,
            title: node.partial ? '部分子项未纳入（复合态）' : undefined,
          }, 'check'),
          node.kind === 'directory'
            ? jsxs('button', {
              type: 'button',
              className: 'dsh-backup-tree-action',
              'aria-expanded': !!expanded[node.rel],
              onClick: () => onToggleExpand(node),
              children: [
                jsx(FileTypeIcon, { kind: 'folder', size: 14, className: 'dsh-backup-tree-icon' }, 'folder'),
                jsx('span', {
                  className: 'dsh-backup-tree-name',
                  style: { opacity: node.included ? 1 : 0.55 },
                  title: node.reason && !node.included ? node.rel + '\n' + reasonLabel(node.reason) : node.rel,
                  children: node.name,
                }, 'name'),
              ],
            }, 'label')
            : jsxs('span', {
              className: 'dsh-backup-tree-action',
              'aria-disabled': true,
              children: [
                jsx(FileTypeIcon, { kind: classifyFileType(node.name), size: 14, className: 'dsh-backup-tree-file-icon' }, 'file-icon'),
                jsx('span', {
                  className: 'dsh-backup-tree-name',
                  style: { opacity: node.included ? 1 : 0.55 },
                  title: node.reason && !node.included ? node.rel + '\n' + reasonLabel(node.reason) : node.rel,
                  children: node.name,
                }, 'name'),
              ],
            }, 'label'),
          jsx('span', { className: 'dsh-backup-tree-size', children: formatBytes(node.size) }, 'size'),
        ],
      }, 'row'),
    ],
  })

  const renderTree = (nodes, depth) => (nodes || []).map(node => jsxs('div', {
    key: node.rel,
    children: [
      renderNode(node, depth),
      node.kind === 'directory' && expanded[node.rel] ? renderTree(treeData[node.rel], depth + 1) : null,
    ],
  }, 'branch'))

  return jsxs('div', {
    className: 'dsh-backup-combined-body',
    children: [
      jsxs('div', {
        className: 'dsh-backup-combined-section',
        children: [
          jsxs('div', {
            className: 'dsh-backup-tree-head',
            children: [
              jsxs('div', {
                className: 'dsh-backup-tree-head-actions',
                children: [
                  jsx(Button, {
                    variant: 'outline', size: 'sm', disabled: loading,
                    onClick: onRefresh,
                    children: loading ? t('backupRefreshing') : t('backupRefresh'),
                  }, 'refresh'),
                ],
              }, 'tree-actions'),
              jsx('span', { className: 'dsh-backup-tree-estimate', children: summary ? t('backupEstimate') + ' ' + formatBytes(summary.includeBytes) : t('backupEstimate') + ' …' }, 'estimate'),
            ],
          }, 'tree-head'),
          jsx('div', {
            className: 'dsh-backup-tree-box',
            ref: treeBoxRef,
            style: treeHeight !== null ? { height: treeHeight } : undefined,
            children: loading
              ? jsxs('div', { className: 'dsh-backup-tree-skeleton', 'aria-hidden': true, children: [70, 54, 76, 48, 62].map((w, i) => jsxs('div', { className: 'dsh-backup-tree-skeleton-row', children: [jsx('span', { className: 'dsh-backup-tree-skeleton-icon' }, 'icon'), jsx('span', { className: 'dsh-backup-tree-skeleton-line', style: { width: w + '%' } }, 'line')] }, 'sk-' + i)) }, 'skeleton')
              : (treeData[''] || []).length
                ? renderTree(treeData[''], 0)
                : jsxs('div', { className: 'dsh-backup-tree-empty', children: [jsx(FileTypeIcon, { kind: 'folder', size: 28, className: 'dsh-backup-tree-empty-icon' }, 'empty-icon'), jsx('span', { children: t('backupEmpty') }, 'empty-title'), jsx('span', { className: 'dsh-backup-tree-empty-hint', children: t('backupEmptyHint') }, 'empty-hint')] }, 'tree-empty'),
          }, 'tree'),
          Object.keys(overrides).length ? jsxs('div', {
            className: 'dsh-backup-tree-adjusted',
            children: Object.entries(overrides).map(([rel, inc]) => jsxs('div', {
              key: rel,
              className: 'dsh-backup-tree-adjusted-row',
              children: [
                jsx(FileTypeIcon, { kind: iconKindForRel(rel), size: 14, className: 'dsh-backup-tree-file-icon' }, 'adjusted-icon-' + rel),
                jsx('span', {
                  title: rel,
                  className: 'dsh-backup-tree-adjusted-name',
                  children: rel,
                }, 'adjusted-rel-' + rel),
                jsx('span', {
                  className: inc ? 'dsh-backup-tree-adjusted-state is-in' : 'dsh-backup-tree-adjusted-state is-out',
                  children: inc ? t('backupInclude') : t('backupExclude'),
                }, 'adjusted-state-' + rel),
                jsx('button', {
                  type: 'button', className: 'dsh-backup-tree-revert',
                  disabled: loading,
                  onClick: () => onRemoveOverride(rel),
                  children: t('backupRevert'),
                }, 'adjusted-revert-' + rel),
              ],
            }, 'adjusted-' + rel)),
          }, 'adjusted-inline') : null,
        ],
      }, 'tree-section'),
      jsxs('div', {
        className: 'dsh-backup-regex-row',
        children: [
          jsx('div', { className: 'dsh-backup-regex-label', children: t('backupRegex') }, 'regex-label'),
          jsxs('div', {
            className: 'dsh-backup-regex-control',
            children: [
              jsx('textarea', {
                value: regexDraft, rows: 2,
                'aria-label': t('backupRegex'), placeholder: t('backupRegexPlaceholder'),
                className: 'dsh-backup-regex-input',
                onChange: e => onChangeRegex(e.target.value),
              }, 'regex'),
              jsx(Button, {
                variant: 'outline', size: 'sm',
                disabled: loading || regexDraft === regex,
                onClick: onApplyRegex,
                children: t('backupRegexApply'),
              }, 'regex-apply'),
            ],
          }, 'regex-control'),
        ],
      }, 'regex-row'),
    ],
  }, 'combined-body')
}
