# dsh-backup

DSH 备份模块：按黑名单规则扫描 `~/.dsh`，把需要保留的配置与数据原样打包成 zip。排除的只是可再生文件与运行时产物，进包字节不变，解压即可还原，不重建配置语义。

作为独立 npm 包 `@6starlong/dsh-backup` 开发，装到 DSH 后设置页有「备份同步」入口；套件里由 `lib/modules/backup.js` 适配器接线，客户端卡片由套件提供。

## 它做什么

| 机制 | 做法 |
|---|---|
| 归属优先 | 底座/依赖目录整棵排除，用户数据根整棵保留，形态规则只对未归类路径生效 |
| 形态兜底 | 跨平台通用词表排除大体积二进制、缓存目录、临时与锁文件 |
| 树勾选 | 设置页逐层展开目录并显示物理体积，勾选决定纳入，半勾表示子项有排除，空目录不列出也不进包 |
| 自定义排除 | glob 子集规则（`cache`、`*.log`、`build/`、`sessions/tmp`、`**/node_modules`、`!keep.log`、`#` 注释），逗号或换行分隔，点「应用规则」生效并写入当前预设 |
| 命名预设 | 勾选与排除规则一起存为预设，切换即载入；每次勾选或改规则都自动落盘，没有「保存」这一步，首次编辑自动建 `preset-N`；下拉框右侧可就地改名与删除；树下方汇总手动调整项，可逐条撤销 |
| 本地导出 | 「导出」调系统目录选择器，选完把 zip 写进该目录；「立即备份」固定写到 `<DSH_HOME>/backups/`，保留份数只作用于后者。包内 `_manifest.json` 记录排除清单与统计，文件名形如 `dsh-backup_YYYY-MM-DD_HH-MM-SS.zip` |
| 定时备份 | 按上一次备份时刻判断，DSH 运行期间到点自动导出；启动时已超时立即补一份，未超时不补 |
| 份数轮换 | 每次导出后按保留份数清理最旧的 zip，最少 3 份 |
| 版本概览 | 只读列出备份份数与最近备份时间，显示为「x 份备份 · 最新 HH:MM」 |
| 完整性校验 | 导出时给包内每个文件算 SHA256 写进 `_manifest.json`；校验时重算对比，发现篡改或损坏返回不符清单 |
| 增量还原 | 校验通过后才写盘：同名文件以备份为准覆盖，备份里没有的原样保留，依赖目录整棵跳过，全程不删除；会话投影缓存随 `storages` 入包，还原后标题不丢；`storages/workspace.json` 通过 DSH 官方 workspaceRegistry 实时同步运行态（保留当前默认工作区，按路径复用或创建工作区、备份会话覆盖冲突归属、按会话 cwd 并入已有工作区、不补建缺失目录）；zip 含 workspace.json 且非 dryRun 时没有官方注册表则拒绝还原，提示 workspaceRegistry unavailable；只读文件字节一致则跳过、不一致则临时解锁写回并恢复只读属性；按上传的临时 zip 还原（兼容 `backups` 内文件名） |
| 依赖补齐 | 导出时把各 profile 的 `package.json` 依赖写进 `_manifest.json`；还原末尾用 DSH 内置 pnpm 对有依赖的 profile 执行一次 `install`，有锁文件加 `--frozen-lockfile`；完成后需重启 DSH 生效。进度由服务端按文件写入、依赖安装、完成三阶段实时推送，安装结束才打勾 |
| 防滚雪球 | 备份产物 zip 硬排除，优先于任何勾选与自定义规则；名称匹配的预设 JSON 强制注入包内，勾选与否都带 |
| 访问控制 | 十八个路由只认本机回环，除下载外均校验约定头与同源；预设名与下载文件名走白名单，包内相对路径仍拒绝越界 |
| 导入选包 | 点「导入 ZIP」调系统文件选择器选任意目录的 zip，字节经本地回环流式上传为临时文件，按绝对路径校验并还原，结束即删；不依赖被会话接管的 `pathFor` |
| 云端同步 | 手动上传/恢复走 GitHub Release 附件（单文件不受仓库 100 MiB 限制）；默认直连开跑，失败或卡死才切代理重试（有代理环境变量或配置代理时才有备线），恢复时列远端备份供选择，超出保留份数的旧 Release 自动清理；任务运行中可取消 |

## 判定顺序

按优先级从高到低，前一条命中就不再往下判：

1. **备份产物硬排除**：文件名形如 `dsh-backup_时间戳.zip` 的条目永不入包，优先于勾选与自定义规则，避免备份套备份。
2. **用户勾选**：最长路径优先，既能排除，也能把被规则排除的路径重新纳入，子树还能再精确覆盖；预设注入独立于此。
3. **自定义排除**：glob 子集规则，按书写顺序求值，最后命中者决定去留；无斜杠规则匹配任意层级的同名项，含斜杠或行首 `/` 从根锚定，`!` 重新纳入，优先于内置规则。
4. **归属判断**：能确认是客户端底座或依赖的目录整棵排除，能确认是用户数据的目录整棵保留；形态规则不穿透这两类。
5. **形态兜底**：只对未归类的路径，按跨平台通用约定排除可再生的二进制、缓存目录、临时与锁文件。

音视频、图片、压缩包不按后缀排除，由归属决定——同一份语音在附件里要留、在缓存里要排，光看后缀判不出来。具体词表在 `lib/rules.js` 里维护，这里只说明判定逻辑。

## 文件

| 文件 | 职责 |
|---|---|
| `lib/index.js` | 装配模块，注册 export/download/tree/preset/reveal/versions/verify/restore/restore-stream/upload/test/cloud-list/cloud-upload/cloud-upload-status/cloud-restore/cloud-restore-start/cloud-restore-status/cloud-cancel 十八个路由，含自动备份调度 |
| `lib/github.js` | GitHub Release REST 客户端：直连优先、失败切代理重试、CONNECT 隧道、流式上传/下载附件与下载断点续传 |
| `lib/rules.js` | 默认词表、匹配器、扫描树、目录树描述与统计 |
| `lib/zip.js` | 零依赖 ZIP 读写（store 模式，单包上限 4 GiB），含解析校验用的 readZip |
| `lib/config.js` | 配置 schema，全部 volatile 立即生效 |
| `lib/schema.js` | schemastery 解析与找不到时的空壳兜底 |

## 接口

| 路由 | 用途 |
|---|---|
| `/api/starlong/dsh-backup/tree` | 列出目录子项，按需展开，返回纳入体积与排除原因 |
| `/api/starlong/dsh-backup/preset` | list/save/load/rename/delete 命名预设；save 不传 name 时按已有 `preset-N` 最大号加一新建，rename 目标重名返回 409 |
| `/api/starlong/dsh-backup/export` | 按 overrides+regex 扫描并写 zip；带 `dir` 时写到该目录且不做保留清理 |
| `/api/starlong/dsh-backup/download` | 下载已导出的 zip |
| `/api/starlong/dsh-backup/reveal` | 调起系统文件管理器打开 backups 目录 |
| `/api/starlong/dsh-backup/versions` | 只读返回备份份数与最近备份时间 |
| `/api/starlong/dsh-backup/verify` | 校验备份包完整性，返回缺失/不符清单；支持 `path` 指定本地 zip，不传时按 `name`/latest 取最新一份 |
| `/api/starlong/dsh-backup/restore` | 校验通过后增量还原，并按备份内 profile 依赖清单执行 pnpm install；支持 `path` 绝对路径，`dryRun: true` 只列将写入的路径、不落盘也不安装 |
| `/api/starlong/dsh-backup/restore-stream` | 与 restore 同参，服务端用 SSE 按文件写入、依赖安装、完成推送真实阶段；安装完成才发 done，前端据此推进步骤 |
| `/api/starlong/dsh-backup/upload` | 接收本地 zip 字节，流式写临时文件并返回绝对路径，校验/还原结束即删 |
| `/api/starlong/dsh-backup/test` | 并发探测直连与代理两条线的连通性，各自返回延迟或超时/失败原因，供「测试」按钮展示 |
| `/api/starlong/dsh-backup/cloud/list` | 列出云端 Release 备份附件，按创建时间倒序 |
| `/api/starlong/dsh-backup/cloud/upload` | 导出 zip 后建 Release 上传附件，并按保留份数清理旧备份 |
| `/api/starlong/dsh-backup/cloud/restore` | 按 assetId 下载附件到临时文件，校验后增量还原，结束即删 |
| `/api/starlong/dsh-backup/cloud/upload-status` | 查询云端上传任务进度，前端轮询用 |
| `/api/starlong/dsh-backup/cloud/restore-start` | 后台启动云端恢复任务，立即返回 |
| `/api/starlong/dsh-backup/cloud/restore-status` | 查询云端恢复任务进度，前端轮询用 |
| `/api/starlong/dsh-backup/cloud/cancel` | 取消运行中的云端上传或恢复任务 |

## 配置

插件开关（独立安装时在插件列表，套件内为卡片顶部开关）控制整个模块，关闭后备份接口不再注册；`repo`、`token`、口令、`proxy` 用于 GitHub Release 同步。
云端操作默认直连开跑，失败或卡死才切代理重试：`proxy` 非空时用配置地址，否则仅当 DSH 进程存在代理环境变量（HTTPS_PROXY 等）时才有备线，两者都没有则直连失败即失败。附件上传与下载均为流式，不整包进内存；下载支持断点续传，运行中可取消。
`autoBackupHours` 为自动备份间隔（0/1/6/24/168 小时，0 关闭），`retention` 为保留份数（3/7/14），`preset` 记录当前选中的命名预设（空串为内置默认规则），手动导出与自动备份都按它走；选择入口在「备份清单」行右侧，打开面板自动回读。勾选与正则一改就写进该预设文件，未选预设时首次编辑自动建 `preset-N` 并把 `preset` 指向它，因此自动备份拿到的始终是编辑后的状态。三者均只在本机 DSH 运行期间生效，关闭期间不补跑。

## 待办

- [x] GitHub Release 上传与恢复（含云端备份选择器）
- [x] 密钥加密（口令非空时按 WinZip AES AE-2 加密全部条目，还原时验证口令解密；空口令与自动备份仍为明文包）
- [x] 备份完整性校验（SHA256 清单，下载后先验再还原）
- [x] 本地备份轮换与保留份数
- [x] 一键还原备份包（支持任意目录 zip 本地上传还原）
- [x] 还原预检与 dry-run（列出将覆盖的路径）
- [x] 还原冲突策略（合并 / 覆盖）
- [x] 定时任务调度
- [ ] 完整使用文档
