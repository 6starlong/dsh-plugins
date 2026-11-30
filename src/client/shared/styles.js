export const STYLE = {
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' },
  label: { fontWeight: 600 },
  hint: { margin: '4px 0 12px', opacity: 0.7, fontSize: '12px' },
  // 每个模块一张卡片；模块之间靠卡片边框与间距分组。
  card: { border: '1px solid var(--dsw-alias-settings-card-stroke)', borderRadius: '8px', padding: '16px', marginBottom: '12px', background: 'var(--dsw-alias-settings-card-fill)' },
  // 模块关闭时整卡只剩标题行与开关，子设置连同保存按钮一起收起。
  cardTitle: { fontWeight: 600, fontSize: '16px' },
  // 图标外层是带圆角的固定边框盒子，视觉上把裸 SVG 收进一个 48px 方块。
  cardIconBox: { width: '48px', height: '48px', boxSizing: 'border-box', borderRadius: '10px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--dsw-alias-border-l3)' },
  cardIcon: { width: '36px', height: '36px', display: 'block' },
  cardHeadText: { flex: '1', minWidth: '0' },
  cardDesc: { margin: '4px 0 0', opacity: 0.7, fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  // 标题区与子设置之间的分割线。
  divider: { borderTop: '0.5px solid var(--dsw-alias-border-l2)', margin: '14px 0' },
  // 页面顶部留白，避免标题贴边。
  pageHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '16px', marginBottom: '16px' },
  pageTitle: { fontWeight: 700, fontSize: '16px' },
}

/**
 * GitHub 入口的悬停动效：底色渐显、图标变亮、
 * 「GitHub」文字从宽度 0 展开。内联样式写不了 :hover，只能注入样式表。
 */
export const REPO_CSS = `
.dsh-plugins-root{
  --sl-on-accent:var(--dsw-static-neutral-bluish-1000);
  --sl-hover-bg:var(--dsw-alias-brand-primary);
  --sl-badge-bg:color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
  --sl-badge-fg:var(--dsw-alias-state-business-primary);
}
.dsh-plugins-repo{flex:none;display:inline-flex;align-items:center;justify-content:center;height:24px;min-width:24px;padding:0 4px;border-radius:6px;text-decoration:none;transition:background-color .15s ease}
.dsh-plugins-repo svg{fill:var(--dsw-alias-label-secondary);transition:fill .15s ease}
.dsh-plugins-repo-label{max-width:0;margin-left:0;overflow:hidden;opacity:0;white-space:nowrap;font-size:13px;font-weight:500;color:var(--sl-on-accent);transition:max-width .15s ease,margin-left .15s ease,opacity .15s ease}
.dsh-plugins-repo:hover,.dsh-plugins-repo:focus-visible{background-color:var(--sl-hover-bg)}
.dsh-plugins-repo:hover svg,.dsh-plugins-repo:focus-visible svg{fill:var(--sl-on-accent)}
.dsh-plugins-repo:hover .dsh-plugins-repo-label,.dsh-plugins-repo:focus-visible .dsh-plugins-repo-label{max-width:6em;margin-left:6px;opacity:1}
.dsh-plugins-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2);border-radius:5px;padding:6px 12px;font:inherit;font-size:13px;font-weight:500;line-height:1.35;cursor:pointer;transition:background-color .15s ease,border-color .15s ease,transform .1s ease}
.dsh-plugins-btn:disabled{opacity:.5;cursor:not-allowed}
.dsh-plugins-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsh-plugins-btn-cancel{background:transparent;color:var(--dsw-alias-label-secondary)}
.dsh-plugins-btn-cancel:hover:not(:disabled){background:rgba(128,128,128,.12);border-color:rgba(128,128,128,.55)}
.dsh-plugins-btn-danger{background:transparent;border-color:rgba(217,72,65,.55);color:#e06c66}
.dsh-plugins-btn-danger:hover:not(:disabled){background:rgba(217,72,65,.14);border-color:rgba(217,72,65,.85)}
.dsh-plugins-btn-danger:active:not(:disabled){transform:translateY(1px)}
.dsh-plugins-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.dsh-plugins-tab{appearance:none;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:5px 14px;font:inherit;font-size:13px;font-weight:500;line-height:1.4;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);cursor:pointer;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.dsh-plugins-tab:hover:not(.is-active){border-color:var(--dsw-alias-border-l2)}
.dsh-plugins-tab.is-active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);font-weight:600}
.dsh-plugins-tab:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:2px}
.dsh-plugins-root .dsh-plugins-version-badge{margin-left:6px;padding:0 5px;border-radius:999px;background:var(--sl-badge-bg);color:var(--sl-badge-fg);font-size:10px;line-height:14px;font-weight:600}
`