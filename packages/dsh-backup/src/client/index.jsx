/**
 * dsh-backup 的浏览器半边：apply 只负责配置卡片与独立设置页注册。
 * 配置面板本体拆在 BackupPanel.jsx / controller.js，构建期由 scripts/bundle-client.mjs 内联。
 */
import { PLUGIN_PACKAGE, CONFIG_NS, NS } from './constants.js'
import { create } from './controller.js'
import { BackupSettingsIcon } from './SettingsIcon.jsx'

/** 客户端插件入口：同一份面板也通过 create 供根包卡片嵌入。 */
function apply(ctx) {
  const panel = create(ctx, ctx.configForms.get(CONFIG_NS))
  ctx.effect(() => () => {
    try { panel.dispose() } catch { /* 宿主回收表单服务后，表单已经自己关掉了 */ }
  }, 'dsh-backup 表单')
  ctx.effect(() => ctx.configForms.whileServed([CONFIG_NS], () => {
    const disposers = [
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PLUGIN_PACKAGE,
        locale: NS,
        inject: () => panel.inject(),
      }, panel.Component)),
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: CONFIG_NS,
        order: 60,
        label: () => panel.t('backupPage'),
        locale: NS,
        inject: () => panel.page(),
      }, panel.Page)),
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: CONFIG_NS,
      }, BackupSettingsIcon)),
    ]
    return () => disposers.reverse().forEach(dispose => dispose?.())
  }), 'dsh-backup 卡片与设置页')
}

module.exports.name = PLUGIN_PACKAGE
module.exports.inject = ['slots', 'locale', 'configForms']
module.exports.apply = apply
module.exports.create = create
