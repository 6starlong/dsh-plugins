import { DirectCardController, useStore } from './form.js'
import { MESSAGES } from './messages.js'
import { BackupPanel } from './BackupPanel.jsx'
import { BackupSettingsPage } from './SettingsPage.jsx'
import { BACKUP_CSS } from './styles.js'
import { NS, DEFAULT_REPO, DEFAULT_TOKEN, DEFAULT_PASSWORD, DEFAULT_PROXY, DEFAULT_AUTO_BACKUP_HOURS, DEFAULT_RETENTION, DEFAULT_PRESET } from './constants.js'

/** 备份配置直写控制器：字段与动作都留在备份包内部。 */
export class BackupCardController {
  /** @param {object} scope - 已收敛到 dsh-backup 段的配置表单。 */
  constructor(scope) {
    this.card = new DirectCardController(scope, {
      repo: { type: 'string', default: DEFAULT_REPO },
      token: { type: 'string', default: DEFAULT_TOKEN },
      password: { type: 'string', default: DEFAULT_PASSWORD },
      proxy: { type: 'string', default: DEFAULT_PROXY },
      autoBackupHours: { type: 'number', default: DEFAULT_AUTO_BACKUP_HOURS },
      retention: { type: 'number', default: DEFAULT_RETENTION },
      preset: { type: 'string', default: DEFAULT_PRESET },
    })
  }
  inject() {
    return this.card.inject('backupCard', {
      setBackupRepo: 'repo',
      setBackupToken: 'token',
      setBackupPassword: 'password',
      setBackupProxy: 'proxy',
      setAutoBackup: 'autoBackupHours',
      setRetention: 'retention',
      setBackupPreset: 'preset',
    })
  }
  dispose() {
    this.card.dispose()
  }
}

/**
 * 创建可复用的备份面板：独立详情页与根包卡片共用同一份组件。
 * @param {object} ctx - 客户端根上下文。
 * @param {object} scope - 已收敛到 dsh-backup 段的配置表单作用域。
 * @returns {object} 面板组件、文案与注入钩子。
 */
export function create(ctx, scope) {
  ctx.effect(() => ctx.locale.register(NS, MESSAGES), 'dsh-backup 文案')
  ctx.effect(() => {
    const style = document.createElement('style')
    style.textContent = BACKUP_CSS
    document.head.appendChild(style)
    return () => style.remove()
  }, 'dsh-backup 按钮样式')
  const t = ctx.locale.bind(NS)
  const card = new BackupCardController(scope)
  const injected = card.inject()
  const { hooks, ...actions } = injected
  return {
    Component: BackupPanel,
    Page: BackupSettingsPage,
    t,
    inject: () => injected,
    // 独立设置页要的是 props 而不是宿主 hook 表，这里把同一份快照包成 React hook。
    page: () => ({ t, useBackupCard: selector => useStore(hooks.backupCard, selector), ...actions }),
    dispose: () => card.dispose(),
  }
}
