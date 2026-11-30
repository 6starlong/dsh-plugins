# @6starlong/dsh-backup

[![npm](https://img.shields.io/npm/v/@6starlong/dsh-backup?color=cb3837)](https://www.npmjs.com/package/@6starlong/dsh-backup) [![downloads](https://img.shields.io/npm/dm/@6starlong/dsh-backup?color=4c1)](https://www.npmjs.com/package/@6starlong/dsh-backup) [![license](https://img.shields.io/npm/l/@6starlong/dsh-backup?color=007ec6)](https://www.npmjs.com/package/@6starlong/dsh-backup)

**将配置以及会话、附件等大容量数据一并备份，保留工作进度，还原后不用从零开始。**

DSH 的备份管理插件，用于备份和恢复 DSH 的数据。它基于预设规则扫描整个 DSH 数据目录，把用户数据打包成 zip，自动跳过依赖和可再生的缓存；备份范围可用命名预设和排除规则调整，并支持口令加密、定时备份，以及通过 GitHub Release 进行云端存储与恢复。

## 功能特性

- 基于预设规则扫描整个 DSH 数据目录，默认打包用户数据、排除依赖与缓存
- 按目录勾选备份内容，支持命名预设和排除规则
- 还原时同步工作区归属，并依据备份清单安装插件
- 支持口令加密、定时备份和旧备份自动清理
- 支持备份上传 GitHub Release，从云端恢复
- 备份含会话、附件等大文件，走 Release 附件单份可达 2GB

## 安装

在 DSH 插件管理页搜索安装，或命令行安装：

```powershell
dsh plugin --profile <profile> add @6starlong/dsh-backup
```

安装后在设置页打开「备份同步」即可使用。

## 功能说明

### 备份内容的选择

在目录树中勾选需要备份的项，每项标注实际大小。常用的勾选方式可保存为预设，下次直接载入。不需要的内容通过排除规则过滤，例如 `*.log`、`cache`；以 `!` 开头的规则可将某项重新纳入。备份文件本身始终被排除，不会重复打包。

### 创建备份

点击「立即备份」将备份存入备份文件夹，或使用「导出」保存到指定位置；输入口令可加密备份。

### 还原备份

选择本地 zip 文件或云端备份进行还原，恢复前先校验备份包。同名的文件以备份为准覆盖，备份中不存在的文件保持原样，不删除现有文件。还原时按会话同步工作区归属，并依据备份清单安装插件。

### 云端同步

填写 GitHub 仓库和令牌后，可将备份上传到 Release，或从云端选择备份恢复。直连失败时可配置代理；传输过程支持取消，后台任务可随时查看进度。

## 配置说明

配置项位于设置页「备份同步」中，按需调整：

| 配置项 | 说明 |
| --- | --- |
| 口令 | 用于加密备份，建议 8 位以上；留空则不加密 |
| 自动备份 | 关闭 / 1 小时 / 6 小时 / 1 天 / 1 周，仅在 DSH 运行期间生效 |
| 保留份数 | 3 / 7 / 14，超出后自动清理最旧的备份 |
| 目标仓库与令牌 | 云端同步时填写，仓库格式 `owner/repo`，令牌用 GitHub 个人访问令牌 |
| 代理 | 直连 GitHub 失败时填写，格式 `http://host:port` |

## 注意事项

- 加密口令需自行保管，遗失后无法打开加密备份。
- 还原采用同名覆盖，不删除现有文件。
