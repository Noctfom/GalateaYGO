# GalateaYGO 资源订阅接口 v1

开发者可以用两次静态 GET 请求查询某个作者的词表、语义包、卡组或模型。索引列出仍在发布的版本，按需读取单个版本的环境清单即可查看文件地址及兼容信息。接口免登录，返回 UTF-8 JSON。网站对 `/catalog/*` 设置了跨域读取和 300 秒缓存。

## 选择项目和版本

1. 从站点根路径获取 订阅索引 `/catalog/subscriptions-v1.json`，确认 `schemaVersion` 为 `1`。先检查 `withdrawn` 中已撤回文件的 SHA-256，如有命中，停止分发对应文件。
2. 在 `projects` 中用 `author` 查找开发者，用 `kind` 和 `id` 一起固定订阅目标。`author` 是小写 GitHub 账号。项目名称可以更改。`core-main` 指向维护者从 Core 主分支固定的词表提交。
3. `latestReleaseId` 指向最新公开版本。需要编译语义时使用 `latestGkgReleaseId`。同一词表分支可以同时发布 JSON 与 GKG，最新的 JSON 可能比语义包更新。没有可用 GKG 时，后者为 `null`。
4. 在 `releases` 中按 `id` 找到版本，用 `manifest` 给出的站内路径获取清单。核对项目、版本、文件类型和 SHA-256。版本缺失、已撤回或数据不一致时，刷新索引再检查，避免静默切换到其他版本。
5. 下载由作者托管的文件后，对照 `file.sizeBytes` 和 `file.sha256` 检查本地文件。订阅仅提供更新信息，如何导入由客户端和用户决定。

索引中的 `kind` 为 `model`、`vocabulary` 或 `deck`。`releases` 按新到旧排列，列出 `id`、`label`、`createdAt`、`fileType`、`sha256`、`manifest`、`vocabulary` 和 `semantics`。同一张数的版本也可能更新向量或增加附件，请保存版本 ID 和完整文件摘要。

| 分类 | 文件类型 | 典型用途 |
| --- | --- | --- |
| `model` | `gkg` | 含模型权重的部署包 |
| `vocabulary` | `json` | 单独更新词表映射 |
| `vocabulary` | `gkg` | 无模型的词表和编译语义，可附维护用源文件 |
| `deck` | `ydk` | 单副卡组 |
| `deck` | `gkg` | 至少含一副 YDK 的无模型资源包，也包含运行词表和编译语义 |

## 读取环境清单

清单路径为 `/catalog/environments/<kind>-<releaseId>.json`。请使用索引中的 `manifest` 链接，示例和已撤回版本没有公开清单。顶层的 `schemaVersion`、`projectId`、`kind`、`author`、`releaseId`、`label` 和 `createdAt` 标识版本，`sourceUrl` 指向上游项目或发布记录。

| 字段 | 含义 |
| --- | --- |
| `file` | `type`、文件名 `name`、下载链接 `url`、字节数 `sizeBytes` 和完整文件 `sha256` |
| `protocol` | GKG 格式 `packageFormat`、模型协议 `modelProtocol`、输入规范修订 `schemaRevision` 和摘要 `schemaHash` |
| `vocabulary` | 词表映射摘要 `hash`、已分配卡数 `cardCount`、容量 `capacity` |
| `semantics` | 编译语义摘要 `hash`、查表格式 `format`、覆盖卡数 `cardCount`、向量维数 `codeDimension`、向量行数 `codeRows` 和特征编码 `featureEncoding` |
| `semantics.sources` | 是否带知识库、代码向量及索引，供维护语义数据使用 |
| `semantics.verified` | 审核时能否从编译表重新计算并确认清单中的语义摘要。此项不评价卡片效果解释、对局能力或训练数据质量 |
| `assets` | 无模型 GKG 的源文件、泛用卡、哈希报告、向量生成记录和兼容性记录标志 |
| `attachmentCounts`、`decks` | 各类附件数量及实际扫描到的 YDK 相对路径和文件 SHA-256 |
| `declared`、`declaredDatabaseSha256` | 作者填写的卡库 `database`、脚本 `scripts`、禁限表 `banlist` 版本，以及资源中声明的来源卡库摘要。本站不分发相应的 CDB、Lua 或禁限表文件 |
| `formats`、`diyCards`、`diyEnvironment` | 作者标注的适用环境、DIY 卡及自定义规则 |

无相关内容的字段可能为空或 `null`。例如单份 JSON 缺少编译语义，旧包也可能没有特征编码记录。缺失字段表示无法据此确认兼容性。

## 判断本地资源是否需要更新

- `file.sha256` 变化说明文件内容变化。补充文档、卡组或语义源文件也会改变它。
- 比较 `vocabulary.hash`、`cardCount` 和 `capacity` 可识别同一编号映射。映射变化时，客户端仍需验证旧编号是否保留。单看卡数无法判断追加兼容。
- 同一映射下 `semantics.hash` 变化表示编译语义有更新。使用模型前还应核对输入协议、编码器及本地客户端支持的版本。
- 只更新作者说明、环境标签或附件时，不能由此推断模型权重、词表或语义发生变化。

原有 `/catalog/v1.json` 继续提供模型目录，`/catalog/resources-v1.json` 仅列出独立 JSON 和 YDK。面向阅读器的词表订阅可在资源详情页复制 Atom 地址。审核与撤回流程见[投稿审核](moderation.md)。
