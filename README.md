# @6starlong/dsh-plugins

[![npm](https://img.shields.io/npm/v/@6starlong/dsh-plugins?color=cb3837)](https://www.npmjs.com/package/@6starlong/dsh-plugins)

Starlong 的 DSH 插件套件：一个插件，多个可独立开关的模块。

## Install

```powershell
dsh plugin --profile <profile> add @6starlong/dsh-plugins
```

## Structure

```text
dsh-plugins/
├─ cordis.patch.yml      # 插件行，插入 profile
├─ lib/
│  ├─ index.js           # 入口，装配模块
│  ├─ index.d.ts
│  ├─ config.js          # 设置页 schema
│  ├─ client.js          # 客户端注入
│  ├─ core/              # 模块共享代码
│  └─ modules/           # 功能模块
├─ locale/
├─ test/
└─ README.md
```

## Modules

| 模块 | 作用 |
| --- | --- |
| [@6starlong/dsh-disk-cleanup](./packages/dsh-disk-cleanup/README.md) | 将 Shell 临时文件移出工作区，并补齐对临时目录的写入权限，通过系统提示词说明临时文件落点，再按保留天数清理过期的临时文件和无主附件。 |
| [@6starlong/dsh-backup](./packages/dsh-backup/README.md) | 把 DSH 用户数据（含会话、附件等大文件）打包成 zip，支持按目录勾选、命名预设、加密、完整性校验、增量还原保留工作进度、定时自动备份和 GitHub 云端同步。 |
| [session-manager](./lib/modules/session-manager/README.md) | 会话管理模块：闲置会话自动归档与删除，外加会话右键永久删除（连带清理直系孤儿子代理）。 |
| [mnemon-patch](./lib/modules/mnemon-patch.js) | 运行时补丁：mnemon 后台会话的日志落到独立项目目录并固定 1 天保留期，不改第三方包文件 |

配置写在 profile 的 `dsh-plugins` 条目下，各模块用自己的键；未列字段走默认值：

```yaml
- id: dsh-plugins
  name: '@6starlong/dsh-plugins'
  config:
    dsh-disk-cleanup:
      enabled: true
    session-manager:
      enabled: true
```

## License

[MIT](./LICENSE)
