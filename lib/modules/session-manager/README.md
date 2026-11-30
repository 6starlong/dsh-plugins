# session-manager

会话管理模块：闲置会话自动归档与删除，外加会话右键永久删除（连带清理直系孤儿子代理）。作为 `@6starlong/dsh-plugins` 的模块挂在独立子 fiber 上，配置改值只重挂本模块，不重启套件。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `index.js` | 适配器：装配子插件，配置变化时重挂 |
| `core.js` | 插件身份、`apply` 装配、归档/删除两轮扫描，re-export 公共 API |
| `config.js` | 阈值常量、volatile 解包与配置归一 |
| `session-files.js` | 活动时间判定、转录目录定位、定时任务引用、台账 |
| `http.js` | 本机删除路由的鉴权与注册 |
| `session-operations.js` | 单会话删除及痕迹清理，手动删除连带孤儿子代理 |

`index.js` 与测试仍从 `core.js` 导入公共 API，契约不变。

## 配置

写在 profile 的 `dsh-plugins` → `session-manager` 段下，未列字段走默认值：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 关掉后不挂载 |
| `autoArchive` | `true` | 闲置满 `idleDays` 自动归档（走 DSH 内置接口） |
| `idleDays` | `3` | 归档阈值（天），1–365 |
| `autoDelete` | `false` | 是否自动永久删除 |
| `deleteDays` | `90` | 删除阈值（天），1–999；`session-retention-policy` 可单独覆盖 |

## 行为

- 删除只看闲置天数，不要求已归档；置顶、内存活跃、被定时任务引用的会话不删；本轮刚归档的不进删除轮。
- 转录目录只认官方 JSONL 布局（目录名=会话 id 且在存储根内），否则放弃删除不猜路径。
- 删除链：清投影缓存 → 摘工作区台账 → 删目录 → 清归档标记 → 通知客户端；任一步失败不回滚，只记日志。
- 归档与删除写 `~/.dsh/storages/session-manager.jsonl` 台账（超 2000 行留最近 1000 行）。
- 手动删除路由 `POST /api/starlong/session-manager/delete`：仅本机同源（头 `x-starlong-delete: 1`），DSH connection 优先裁决。
- 启动扫一遍，之后每 30 分钟一次；重复触发串行化。
