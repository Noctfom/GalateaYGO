type LocalizedText = { zh: string; en: string };

export type Guide = {
  slug: string;
  title: LocalizedText;
  summary: LocalizedText;
  category: LocalizedText;
  readMinutes: number;
  sections: { title: LocalizedText; body: LocalizedText }[];
};

export const guides: Guide[] = [
  {
    slug: 'getting-started',
    title: { zh: '从找到模型，到开始第一场对局', en: 'From finding a model to your first duel' },
    summary: {
      zh: '了解如何用 Galatea Play 开局，以及怎样选择和下载模型',
      en: 'Set up Galatea Play and learn how to choose and download a model.',
    },
    category: { zh: '快速开始', en: 'Getting started' },
    readMinutes: 3,
    sections: [
      {
        title: { zh: '先确定你想做什么', en: 'Start with your goal' },
        body: {
          zh: '想和 AI 对战，可以在 Windows 上用 Galatea Play 连接 MDPro3。只想观战时，在 Play 的联机大厅加入允许观战的房间即可。Galatea Link 提供模型接入和联机服务，Galatea Core 用于训练、测试和打包模型。',
          en: 'On Windows, use Galatea Play to duel an AI in MDPro3 or join a server room as a spectator. Galatea Link handles model integration and online play. Use Galatea Core for training, evaluation and packaging.',
        },
      },
      {
        title: { zh: '阅读模型页，再选择版本', en: 'Read the model page and choose a release' },
        body: {
          zh: '先看模型用途、作者说明和文件格式，再查看该版本声明的协议与客户端要求。训练轮数较多不一定意味着更适合你的卡组或设备。示例条目只用于展示网站功能，没有可下载的模型，也不代表已经完成评测。',
          en: 'Check the intended use, author notes and file format, then review the release’s protocol and client requirements. More training iterations do not necessarily make a model better for your deck or hardware. Example listings demonstrate the website and contain no downloadable model or measured evaluation results.',
        },
      },
      {
        title: { zh: '从发布者的来源下载', en: 'Download from the publisher’s source' },
        body: {
          zh: '下载入口会带你前往发布者提供的文件来源。保留完整文件名和配套文件，下载完成后可将 SHA256 与发布清单对照。在 Play 的模型库中导入包含 V4 ONNX 的 GKG 4 或 5 包，再检查兼容性。仅含训练权重的包需要作者另行导出 ONNX。',
          en: 'Download links lead to files hosted by the publisher. Keep the complete filenames and companion files, and compare the downloaded file’s SHA256 with the release record. In Play, import a GKG 4 or 5 package with V4 ONNX into the model library and check compatibility. For packages with only training weights, ask the author for an ONNX export.',
        },
      },
      {
        title: { zh: '遇到问题时保留这些信息', en: 'Keep the details needed for troubleshooting' },
        body: {
          zh: '记录模型名称、发布版本、下载来源、客户端版本及具体错误信息。反馈模型使用问题时优先查看作者给出的反馈入口；讨论框架问题时使用对应 Core 或 Link 项目的反馈入口。无需公开本机凭据或私人对局数据。',
          en: 'Record the model name, release, download source, client version and exact error. Use the author’s feedback channel for model-specific issues, or the relevant Core or Link project for framework issues. You do not need to share local credentials or private duel data.',
        },
      },
    ],
  },
  {
    slug: 'choose-model',
    title: { zh: '如何选择适合自己的模型', en: 'How to choose a model' },
    summary: {
      zh: '从用途、资源需求和评测条件出发，理解模型之间的差异',
      en: 'Compare intended use, resource needs and evaluation conditions.',
    },
    category: { zh: '模型使用', en: 'Using models' },
    readMinutes: 4,
    sections: [
      {
        title: { zh: '标签描述方向，不能代替实测', en: 'Tags describe a focus, not a measured result' },
        body: {
          zh: '通用模型通常面向更多卡组；专项模型可能集中训练某种构筑或对局；轻量模型侧重较低的运行负担。它们是作者对用途的描述。模型是否适合你，仍要结合实际支持的卡牌、资源要求和同条件对局表现判断。',
          en: 'General models aim to cover a wider range of decks. Specialist models may focus on particular builds or matchups. Lightweight models prioritize a smaller runtime footprint. These are descriptions of intent; supported cards, resource requirements and comparable matches still matter.',
        },
      },
      {
        title: { zh: '按分支查找词表', en: 'Find a vocabulary branch' },
        body: {
          zh: '在资源库搜索作者、卡组、环境或词表摘要。打开某一版可查看使用同一份卡密映射的模型包。多条分支可能沿用相同编号，仍要核对卡库、语义表和客户端要求。模型包已经携带词表，使用该包时一般无需另行下载。单独的 JSON 只有编号映射，不包含卡片脚本或语义向量。',
          en: 'Search Resources by author, deck, format or mapping digest. Each release links to packages with that exact mapping. Several branches can share token IDs, so check the card database, semantic resources and client requirements. The GKG already includes its vocabulary. Standalone JSON contains IDs only, without card scripts or semantic vectors.',
        },
      },
      {
        title: { zh: '核对语义版本与环境', en: 'Check semantics and format' },
        body: {
          zh: '词表映射一致，说明卡密、编号和容量相同。旧卡的效果语义仍可能更新。打开具体版本的环境清单，对照编译语义与协议摘要，查看是否附带知识库、向量和卡组。卡库、脚本和禁限表版本由作者填写。客户端能否导入还取决于它支持的协议修订和卡片编码。',
          en: 'Matching vocabularies share card codes, token IDs and capacity. Card semantics may still change. Check the version’s environment for semantic and protocol hashes, sources and decks. Database, script and banlist versions are supplied by the author. Check the protocol revision and card encoding your client supports.',
        },
      },
      {
        title: { zh: '关注更新', en: 'Follow updates' },
        body: {
          zh: '在词表详情页选择关注当前分支或该作者的全部词表。网站更新后，在资源库的“我的关注”查看更新标记。关注保存在浏览器内，清除网站数据会移除记录。也可复制分支或作者的 Atom 链接到订阅阅读器。查看新版本不会自动替换本机文件。',
          en: 'Follow a branch or all vocabularies by its author. After a site update, check Following in Resources for new releases. Clearing site data removes local follows. You can also add a branch or author Atom URL to a feed reader. Viewing an update never replaces local files.',
        },
      },
      {
        title: { zh: '比较胜率时，先看测试条件', en: 'Read the test conditions before comparing win rates' },
        body: {
          zh: '对手类型、双方卡组、测试局数、先后手分配、策略模式和温度都会影响结果。镜像 WindBot 对局、常规训练池对局和历史模型对局不能直接合并成同一个实力结论。没有评测报告时，应当把该条目视为尚未提供评测，而不是默认表现较差或较好。',
          en: 'Opponent type, both decks, game count, turn order, policy mode and temperature affect results. WindBot mirror matches, regular deck-pool matches and historical-model matches do not form one interchangeable strength measure. A missing report means evaluation has not been provided, not that the model is necessarily weak or strong.',
        },
      },
      {
        title: { zh: '区分部署和继续训练', en: 'Distinguish deployment from continued training' },
        body: {
          zh: 'ONNX 常用于部署推理，PTH 检查点用于 Core 内的训练或继续训练。GKG 可以把模型与所需词表、运行语义资产和可选附件放在一起。准备继续训练时，确认作者是否提供了合适的检查点；只有 ONNX 文件不等于能够恢复原训练过程。',
          en: 'ONNX is commonly used for deployment inference, while PTH checkpoints support training or continued training in Core. GKG can package models, vocabulary, runtime semantic assets and optional content together. To continue training, check that a suitable checkpoint is supplied; an ONNX file alone does not restore the original training process.',
        },
      },
      {
        title: { zh: '选择与你的环境匹配的发布版本', en: 'Choose a release that matches your environment' },
        body: {
          zh: '相同模型协议不代表所有词表和语义资源都可以互换。查看作者声明的兼容信息，优先使用完整的配套发布文件。设备需求若仅为作者测得结果，应结合其模型规模、运行后端和硬件条件理解。',
          en: 'The same model protocol does not make all vocabularies and semantic resources interchangeable. Review the compatibility information and prefer the complete set of companion assets. Interpret reported hardware requirements in the context of the author’s model size, runtime and test hardware.',
        },
      },
    ],
  },
  {
    slug: 'publish-model',
    title: { zh: '发布模型、词表与卡组', en: 'Publish models, vocabularies and decks' },
    summary: {
      zh: '准备发行文件、描述用途，让其他人能够找到并使用你的成果',
      en: 'Prepare release files and useful documentation so others can use your work.',
    },
    category: { zh: '创作者指南', en: 'For creators' },
    readMinutes: 4,
    sections: [
      {
        title: { zh: '先准备可使用的发行文件', en: 'Prepare a usable release' },
        body: {
          zh: '在 Core 中确认模型可以正常加载，将推理模型或训练检查点打包为 GKG4 或 GKG5。如果 ONNX 使用外置权重，需要同时提供对应文件。可将卡组、回放、说明和预设放入 GKG5；这些附件不会自动成为模型输入，也不会自动应用到用户的训练配置。',
          en: 'Confirm that the model loads in Core, then package your model or checkpoint as GKG4 or GKG5. ONNX models with external weights need their companion files. GKG5 can include decks, replays, documentation and presets; these do not automatically become model inputs or modify a user’s training configuration.',
        },
      },
      {
        title: { zh: '独立更新词表和卡组', en: 'Release resources independently' },
        body: {
          zh: '单独发布编号映射请选择 card_vocab.json，单副卡组选 YDK。要附带语义，在 Core 打包时取消所有模型，导出 GKG。它会包含词表和编译语义。需要让其他人维护时，可同时附上知识库、代码向量及索引。发布多副卡组请在无模型包中添加 YDK，按「卡组与卡组包」投稿。含权重的包走「模型包」。',
          en: 'Use card_vocab.json for IDs alone and YDK for one deck. For semantic data, export a GKG in Core with no models selected. It includes the vocabulary and compiled tables. You may include the knowledge base, vectors and index together for maintenance. For a collection add YDK files and choose Decks & collections. Choose Model package if the file includes weights.',
        },
      },
      {
        title: { zh: '沿用分支或新建分支', en: 'Update an existing branch or create one' },
        body: {
          zh: '从详情页进入投稿，用本人的 GitHub 账号和原目录标识提交新版本。词表 JSON 需要追加新卡。语义包允许保留全部编号，只更新语义、源文件或附件。重新编号或修改容量时请另开分支。卡库、脚本与禁限表可填写版本号，方便使用者复现环境。',
          en: 'Start from the resource page with the same GitHub account and directory ID. A new JSON vocabulary must append cards. A semantic GKG can update tables, sources or attachments while keeping the mapping. Create a new branch for changed IDs or capacity. Add database, script and banlist versions to help users reproduce your setup.',
        },
      },
      {
        title: { zh: '准备固定版本下载地址', en: 'Use a versioned download link' },
        body: {
          zh: '把文件放在自己的公开 GitHub Release，GalateaYGO 收录说明和下载地址。GKG 上限 2 GiB，词表 JSON 上限 16 MiB，YDK 上限 1 MiB。提供指向固定版本标签的下载地址，不使用 latest。较大的包需要先拆分发布，其他托管来源暂未接入自动审核。',
          en: 'Host your files in a public GitHub Release. Limits are 2 GiB for GKG, 16 MiB for vocabulary JSON and 1 MiB for YDK. Use a fixed release tag and a new URL for each version.',
        },
      },
      {
        title: { zh: '把用途和来源写清楚', en: 'Explain the purpose and provenance' },
        body: {
          zh: '说明模型适用的任务、训练方向、已知限制、使用方法和许可证。如果模型基于其他作者的成果继续训练，请注明来源。评测报告应写清对手、卡组、局数和策略设置。没有测过的指标留空即可，不要把示例值填成实测成绩。',
          en: 'Describe the intended tasks, training focus, known limitations, usage and license. Credit the original work when continuing another author’s model. Evaluation reports should specify opponents, decks, game counts and policy settings. Leave unmeasured metrics empty instead of presenting examples as real results.',
        },
      },
      {
        title: { zh: '生成投稿资料', en: 'Prepare submission information' },
        body: {
          zh: '在发布页选择本地文件，网页会在后台读取并计算摘要，不上传或运行文件。按实际情况填写特化卡组、适用环境、DIY 卡及词表来源。多模型包可以选择主要展示的版本。填写介绍、许可证和下载地址后保存 JSON，复制到 GitHub 投稿表单并确认提交。管理员检查实际包体和来源，批准并合并后才会出现在目录。每次文件内容变化都新增发布记录，旧摘要的批准不能用于新文件。',
          en: 'Choose a file on the publishing page. Your browser reads it locally and computes the digest. Add relevant decks, formats, custom card tags, license and versioned download links. Copy the saved JSON into the GitHub submission form. An administrator reviews the file before approving and merging the listing. Changed files require a new release and review.',
        },
      },
    ],
  },
  {
    slug: 'understand-formats',
    title: { zh: '读懂 GKG、ONNX 与版本标识', en: 'Understand GKG, ONNX and version identifiers' },
    summary: {
      zh: '分清模型协议、包格式与发布版本，避免把不同的版本号混为一谈',
      en: 'Separate model protocols, package formats and release versions.',
    },
    category: { zh: '格式与兼容', en: 'Formats & compatibility' },
    readMinutes: 4,
    sections: [
      {
        title: { zh: 'V4 和 GKG5 说的是不同的事', en: 'V4 and GKG5 describe different things' },
        body: {
          zh: '模型协议 V4 描述模型与框架之间的数据约定。GKG4 和 GKG5 是容器版本，两者都能只带资源，也能带 V4 模型。GKG5 还可以附带卡组、回放、说明和预设。',
          en: 'Model protocol V4 describes the data contract between a model and its framework. GKG4 and GKG5 are container versions. Both can carry resources alone or include a V4 model. GKG5 adds decks, replays, documentation and presets.',
        },
      },
      {
        title: { zh: '模型文件之外还有配套资源', en: 'A model may need companion resources' },
        body: {
          zh: '词表决定卡片身份如何编码，运行语义资产提供卡片语义查表数据。它们需要与模型制品的声明相匹配。只有模型主文件、缺少外置权重或配套资产时，可能无法完整部署。客户端会按自己的支持范围核对这些信息。',
          en: 'The vocabulary determines card identity encoding, and runtime semantic assets provide card-semantic lookup data. They need to match the model artifact’s declared requirements. A primary model file without its external weights or companion assets may be insufficient for deployment. Clients verify these requirements within their supported formats.',
        },
      },
      {
        title: { zh: 'UUID 保留身份，发布版本定位文件', en: 'A UUID tracks identity; a release identifies files' },
        body: {
          zh: 'Core 的模型 UUID 用于保留训练身份和相关制品关系。继续训练或兼容的语义资源维护可能保留该身份，但文件内容已经变化。因此社区会分别记录模型项目、发布版本和文件 SHA256。摘要可用于比对文件内容，不等于作者签名或模型实力证明。',
          en: 'A Core model UUID preserves training identity and related artifacts. Continued training or compatible semantic-resource maintenance can preserve that identity while changing file contents. The community therefore distinguishes the model project, release and file SHA256. A digest compares file contents; it is not an author signature or evidence of playing strength.',
        },
      },
      {
        title: { zh: '附件的能力取决于读取它的客户端', en: 'Attachment support depends on the client' },
        body: {
          zh: '卡组可作为可选导入内容；回放可以下载后用支持其格式的工具读取；预设目前只携带和查看，不会自动应用。包中存在回放也不代表网页能重新运行模型生成预测曲线。已有预测记录与重新推理是两种不同能力。',
          en: 'Decks can be optional imports, and downloaded replays need a reader that supports their format. Presets are currently carried and viewed, not automatically applied. A replay inside a package does not mean the website can rerun the model to generate prediction curves. Displaying recorded predictions and running new inference are separate capabilities.',
        },
      },
    ],
  },
];
