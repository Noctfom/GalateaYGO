# GalateaYGO

GalateaYGO 是面向 Galatea 模型使用者与创作者的官网和模型目录，提供中文优先、支持英文的模型介绍、版本浏览和使用文档

网站：[galateaygo.link](https://galateaygo.link/zh/) · [Galatea Core](https://github.com/Noctfom/Galatea-Core) · [Galatea Link](https://github.com/Noctfom/Galatea-Link)

网站采用 Astro 静态构建，面向 Cloudflare Pages 部署。模型文件由发布者自行存放在 公开 GitHub Releases，网站保留轻量目录与下载来源

## 本地运行

建议使用 Node.js 22.18 或兼容版本，Windows 可双击 `启动预览.bat`

```sh
npm ci
npm run dev
```

打开终端输出的本地地址。开发模式包含明确标记的示例模型，供预览目录、筛选和详情页面；示例没有下载文件，不代表真实发布或实测成绩

```sh
# 构建正式网站
npm run build

# 查看最近一次构建
npm run preview

# 构建包含示例模型的预览网站
npm run build:demo
```

正式构建使用 `registry/models.json` 中的真实目录。没有审核通过的权重时，模型广场等待首次发布，不会把示例伪装成社区模型。预览构建用于本地评审，不作为正式模型目录分发

## 当前功能

- 首页、模型广场、模型详情与版本浏览
- Galatea Play 的[中文下载页](src/pages/%5Blang%5D/play.astro)和英文下载页，提供开局指南和实机截图
- 中文和英文页面
- 本地搜索与筛选，以及模型使用说明
- 资源库支持无模型语义包与卡组包、独立词表和单副卡组，按摘要关联具体版本
- 开发者主页汇总模型、词表与语义、卡组和最近发布，支持浏览器关注和词表 Atom 订阅
- 每个版本生成环境清单，客户端可以读取静态订阅索引，详见[订阅接口](docs/subscriptions.md)
- 按特化卡组、环境、DIY 内容、词表和制品格式筛选模型版本
- 独立的版本化模型清单
- GKG4/5 本地读取、文件摘要与投稿资料生成
- GitHub Issue 投稿、giscus 模型讨论与人工批准的包体审核
- Cloudflare Pages 静态构建产物

当前版本为 0.5.0。社区仓库为 [Noctfom/GalateaYGO](https://github.com/Noctfom/GalateaYGO)，作者生成投稿资料后复制 JSON 并前往 GitHub 确认提交。网站不代作者创建 Issue，也不运行模型推理或自动安装本地客户端

首页使用项目维护者提供的游戏王卡图：左侧为卡背，DM 和自奏各从五张候选图中随机显示一张。网页每次打开只加载选中的图片，不轮播；素材来源与权利说明见第三方来源文档

## Galatea Play 桌面版

通过主导航的 **客户端下载** 打开 `/zh/play/` 或 `/en/play/`。只在打开下载页或点击重新查询时，浏览器才为 Play 查询 [Noctfom/GalateaYGO 的公开发布记录](https://github.com/Noctfom/GalateaYGO/releases)。下载链接直接指向 GitHub，官网不保存程序、模型、卡组或录像。页面内的三张预览图来自 Play 实机界面，构建时由 Astro 输出为 WebP。

正式发布使用 `play-vX.Y.Z` 标签和唯一的 `Galatea-Play-X.Y.Z-win-x64.zip` 附件。比如标签 `play-v0.7.0` 对应 `Galatea-Play-0.7.0-win-x64.zip`。只上传正式便携包，保留 Play 源码和带 `-local` 的联调包在开发机。GitHub 自动生成的源码归档来自本网站仓库。发布软件无需修改模型注册表或重新部署网站。

[版本选择逻辑](src/lib/play.ts) 按数字比较正式版，跳过草稿、预发布、其他产品、非官方地址和超过 512 MiB 的附件。没有匹配版本时显示待发布，无法访问 GitHub 时显示重试入口。最新匹配包缺少 GitHub 的 SHA-256 时仅显示版本页入口，不提供直链。发布后对照网页中的文件名、显示大小和摘要，确认与本地正式包相符。

## 目录数据

`registry/models.json` 保存真实发布条目，`registry/examples.json` 保存展示示例。两类数据分开维护

模型项目标识、Core 模型 UUID 和某次发布版本是不同概念。文件内容改变时，应保留新的发布记录和 SHA256，而不是仅依赖文件名或 UUID 区分内容

技术字段应来自对应制品或部署包的清单；简介、许可证、用途和评测说明由作者填写。不要直接运行外部 PTH 文件来生成网页内容，也不要把大模型文件加入网站仓库

`/catalog/v1.json` 是当前可读取的静态目录接口，始终只输出真实目录，即使使用演示构建也不会包含示例。发布条目可携带 `technical` GKG 信息和 `primaryArtifact` 展示制品，旧目录基础字段保持兼容

新增条目时运行注册表校验和测试，之后构建页面检查显示结果

```sh
npm run validate
npm test
npm run build
```

正式和演示构建都会自动检查站内链接与示例隔离。开发服务器运行时，可用 `npx playwright test` 验证页面交互；Windows 已安装 Chrome 时设置 `PLAYWRIGHT_CHANNEL=chrome`，否则按 Playwright 文档安装 Chromium

为兼容 Node.js 22.18，字体依赖 `unifont` 锁定在 Astro 声明支持范围内的 0.7.4；更高补丁版引入的 `undici` 要求更高 Node 版本。请使用锁文件安装，升级依赖时重新检查运行环境

模型文件使用发布者的外链。优先链接具体版本；多个镜像声称为同一文件时，大小和 SHA256 应一致。网站上的协议说明不能代替 Core 或 Link 导入时的最终兼容检查

## 资源库与主线索引

`/zh/resources/` 和 `/en/resources/` 同时展示 Core 主线与审核通过的社区资源。`/catalog/v1.json` 仅输出模型，`/catalog/resources-v1.json` 保留单文件 JSON 和 YDK。完整资源包及模型的历史版本和环境清单由 `/catalog/subscriptions-v1.json` 提供。每个社区资源以 GitHub 作者与目录标识区分。独立词表和 YDK 可以分别更新，无需重发模型。社区资源和模型共用审核日志，详见[投稿审核](docs/moderation.md)。

词表通过卡密映射摘要、卡牌数与容量关联到具体的 GKG 版本。GKG 可能随附比训练时更新的词表，页面会单独列出这种权重的编号范围。随包卡组与单独投稿的 YDK 按相同文件 SHA256 关联。卡组与环境标签由作者填写。卡组匹配只说明包内存在相同文件，模型表现请参照评测。

关注保存在浏览器。分支和作者的 Atom 订阅分别使用 `/feeds/branch-<资源 ID>.xml` 与 `/feeds/author-<小写 GitHub 账号>.xml`。读者可直接使用词表详情页的链接。

主线索引固定到 [Galatea-Core](https://github.com/Noctfom/Galatea-Core) 的具体提交，不保存词表正文。维护者先同步 Core 仓库的 `origin/main`，再在本站目录执行以下命令。脚本只读本地 Git 历史并检查编号连续性，审核 `registry/core-vocabulary.json` 的差异后可单独发布索引。

```sh
npm run sync:core-vocab -- /path/to/Galatea-Core
npm run build
```

## 作者投稿

| 投稿分类 | 文件 | 打包方式 |
| --- | --- | --- |
| 模型包 | GKG4、GKG5 | 选择一个或多个模型制品，可同时携带语义和卡组 |
| 词表与语义 | card_vocab.json、GKG4、GKG5 | 发布单份编号映射，或在 Core 中取消选择全部模型并导出语义包 |
| 卡组与卡组包 | YDK、GKG5 | 单副 YDK，或取消选择全部模型并在附件中加入一副或多副卡组 |

语义包包含词表、编译语义目录和数组。发布维护用源文件时同时加入知识库、代码向量与索引。同一词表分支允许在编号不变时用 GKG 更新语义或附件。单独的词表 JSON 更新需要追加新卡。需要重新编号或改变容量时，使用新的目录标识。每个文件只需投一个分类。包内 YDK 按文件摘要关联到已收录的独立卡组。

可选填卡库、脚本、禁限表版本。页面分别展示作者声明和文件核验结果，查看清单、关注和订阅都不会自动安装文件。

1. 在 Core 中准备可用的 GKG4/5 部署包，也可以单独准备词表 JSON 或 YDK。上传到自己的公开 GitHub Release
2. 打开网站的「发布」，选择类型和本地文件。浏览器后台线程读取清单，按 4 MiB 数据块计算整包 SHA256，不上传文件，也不展开或执行模型权重
3. 多制品包选择本次主要展示的模型，其余制品仍保留在技术清单中。PPO 与 BC 轮次分别来自 Core 接续信息，旧 BC 来源不足时需要重新打包
4. 填写介绍、稳定的目录标识、许可证、具体版本发布页与文件下载地址，生成 JSON。可补充另一种语言；没有译文时显示原文
5. 复制 JSON，打开 GitHub 投稿，登录并确认提交。提交本身不会立即出现在目录中，维护者收录后由静态构建发布

也可在命令行单独读取包信息，无需 Python 或 Torch：

```sh
npm run inspect:gkg -- /path/to/model.gkg --output metadata.json
```

该报告用于核对包清单与文件摘要，不代替完整 Core 导入检查，也不证明作者身份或授权关系。命令行生成的技术报告与网站完整投稿 JSON 是两种文件，前者不含作者介绍和下载地址

## 维护者审核

完整操作步骤见 [模型投稿审核](docs/moderation.md)，包括首次 GitHub 权限设置、分支保护、检查、批准与撤回

在 GitHub Actions 的 **Review model or resource submission** 工作流中，先用 `scan` 检查 Issue；核对来源与报告后，用 `publish` 确认包和投稿两个摘要。系统重新下载并检查，生成待合并 PR；合并到 main 后才发布。`withdraw` 可撤回指定摘要，保留原发布资料与原因

`registry/moderation-policy.json` 配置管理员和检查范围，当前只授权 Noctfom，AI 审核关闭。`registry/moderation-log.json` 保留发布与撤回记录；正式构建拒绝缺少匹配批准记录的条目。审核任务使用临时隔离容器，模型与附件不会进入网站托管

审核支持公开 GitHub Release 中不超过 2 GiB 的 GKG、16 MiB 的词表 JSON 或 1 MiB 的 YDK。PDF、SVG 等复杂附件暂不接收。文件检查通过不等于模型没有训练投毒，也不代替作者授权、许可证及评测说明的人工核对

`npm run submission -- submission.json registry.candidate.json` 仍可用于本地草稿对比，生成的新候选文件没有批准记录，不能直接替换正式目录上线

## 连接 GitHub 社区

网站源码、模型投稿和讨论共用公开仓库 [Noctfom/GalateaYGO](https://github.com/Noctfom/GalateaYGO)，本目录就是仓库根目录。Issues 与 Discussions 已开启；投稿表单来自默认分支中的 `.github/ISSUE_TEMPLATE/model-submission.yml`。不需要 GitHub Token 或独立账户系统

正式仓库与讨论入口已作为公开默认值保存在 `src/lib/community.ts`，本地运行和 Cloudflare 构建都不依赖未提交的 `.env`。派生站点可复制 `.env.example` 为本地 `.env`，或设置构建环境变量覆盖：

```dotenv
PUBLIC_COMMUNITY_REPOSITORY=你的账号/GalateaYGO
PUBLIC_GITHUB_DISCUSSIONS_ENABLED=true
```

正式站点已接入 giscus 的 `Announcements` 分类，公开仓库 ID 与分类 ID 随源码部署，无需再次配置环境变量。模型页只在用户点击后加载评论；暂无真实模型时，没有对应的模型评论页

派生站点覆盖仓库时，不继承本站 giscus 分类。需为自己的仓库安装 [giscus GitHub App](https://github.com/apps/giscus)，在 [giscus 配置页](https://giscus.app/zh-CN) 获取仓库 ID、分类名称和分类 ID，填写三项环境变量。未开启讨论时设置 `PUBLIC_GITHUB_DISCUSSIONS_ENABLED=false`，并清空三项 giscus 覆盖值

模型页只有用户点击「加载讨论」后才连接 giscus，中英文和不同发布版本共用同一模型目录 ID 的讨论。示例条目不会连接真实讨论。访问 GitHub 投稿或加载 giscus 时遵循对应服务的身份与隐私规则

修改配置后重新构建即可生效。这些配置不含密钥；不要填入 GitHub Token。更换仓库时，giscus 的仓库 ID 与分类 ID 也必须来自新仓库

## Cloudflare Pages 部署

在自己的 Cloudflare 账户中创建 Pages 项目，连接 GitHub 仓库 `Noctfom/GalateaYGO`，生产分支选择 `main`

| 设置 | 值 |
| --- | --- |
| 框架 | Astro 或静态网站 |
| 构建命令 | `npm run build` |
| 输出目录 | `dist` |
| Node.js | `22.18.0` |
| 网站根目录 | 留空，使用仓库根目录 |

部署时使用正式构建命令，不使用 `build:demo`。如果在单仓库中维护多个项目，将 Pages 的根目录设置为 GalateaYGO 所在目录

Pages 只托管网页、索引和小型静态资源。模型二进制不上传到 Pages；发布者的文件可从原托管地址直接下载

首次部署成功后使用 Cloudflare 分配的 `pages.dev` 地址访问，也可在项目中绑定自有域名。之后主分支变更由 Pages 自动重新构建发布

## 与 Core 和 Link 的关系

GalateaYGO 作为独立网站运行，无需 Python、Torch 或决斗内核。它遵循 Core 的公开制品规范，后续可向 Link 提供静态模型目录

- 模型协议 V4 与 GKG4/5 容器版本分别展示
- 兼容资源维护可能保留模型 UUID，但生成新的文件内容
- GKG5 可包含卡组、回放、说明和预设；预设不自动应用
- 评测结果需注明对手、卡组、局数、先后手和策略设置
- 当前普通 ONNX 输出不等于完整终局胜率辅助头的在线预测能力

Core 的公开规范：[GKG 部署包说明](https://github.com/Noctfom/Galatea-Core/blob/dev/docs/deployment_packages.md)

## 参考来源

实际依赖与设计参考分开记录在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

- [Astro 官方文档](https://docs.astro.build/) · [源码](https://github.com/withastro/astro)
- [Cloudflare Pages 部署 Astro](https://docs.astro.build/en/guides/deploy/cloudflare/) · [Pages 限制](https://developers.cloudflare.com/pages/platform/limits/)
- [GitHub Releases 文件托管说明](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- [Hugging Face 模型卡规范](https://huggingface.co/docs/hub/en/model-cards) · [公共存储政策](https://huggingface.co/docs/hub/en/storage-limits)
- [Modrinth](https://modrinth.com/) · [源码](https://github.com/modrinth/code)
- [Starlight 文档框架](https://starlight.astro.build/) · [源码](https://github.com/withastro/starlight)
- [giscus 评论组件](https://giscus.app/) · [源码](https://github.com/giscus/giscus)

托管方案按 2026-11-06 的公开文档选型；正式发布前请核对服务方当时的额度和要求
