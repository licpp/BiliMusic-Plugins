# BiliMusic 插件收录

在 [BiliMusic 插件市场](https://bilimusic.cn/plugins) 浏览插件，在应用「设置 → 插件」安装和管理。这里收录作者信息、市场资料和 Release 资产引用，审核合入后，工作流签发 v4 目录并发布到官网。

## 开发和投稿

1. 常规和复杂插件首选 BiliMusic 官方推荐的 Vite 适配器 `@bilimusic/vite-bmplugin`，尤其是 TypeScript 项目和带自定义页面的插件。纯声明主题、图标包和轻量脚本可用零配置 CLI `bilimusic-plugin`。 [官方插件开发者指南](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/DEVELOPER.md)
2. 构建并测试插件，在源码仓库发布 GitHub Release，上传公开的 `.bmplugin` 资产。用已登录的 GitHub CLI 向收录仓发起元数据 PR。Vite 投稿使用现成包，CLI 投稿会重新构建。 [投稿指南](SUBMITTING.md#准备-pr)
3. 收录仓 CI 校验资产和历史，并在 PR 报告中展示风险等级、权限变化、SDK 方法、外部域名和冒烟结果。
4. 补齐源码提交、依赖锁、权限用途和已验证平台。维护者按审查结果核对构建和包摘要。

作者 ID 是插件命名空间。作者和插件可填写维护者，插件可附源码仓库和独立反馈页。受控组织归属由维护者在白名单配置中管理。已发布的版本记录和包摘要保持固定。

## 安全审核

市场审核关注安全、隐私、宿主稳定、用户数据安全和基本可用性。L0、L1、L2 决定审核深度，是否收录按[人工审核标准](SUBMITTING.md#人工审核标准)判断。普通业务缺陷可以反馈给作者继续迭代，不要求在上架前逐一修完。

- **🟢 L0** 允许自动合并。可自动合并的范围包括纯声明配色、材质或图标主题版本，使用公开源码仓库、零权限、空入口、无依赖。归档只允许清单、通过校验的主题 JSON、PNG/JPEG/WebP 和允许列表中的纯文本文档。已有作者须提前在作者资料登记投稿人的 GitHub 登录名，新作者在首次投稿时登记自己的登录名。含材质的主题要求最低应用版本 0.6.0。已登记维护者仅更新截图或图标，或更新公开源码的纯声明布局、特效、小组件与预设，也可自动合并（含获准的组织更新）。后者仅允许清单和声明引用的 JSON，空入口、无依赖、无新增权限，最多沿用播放控制。归属和仓库须保持不变。
- **🟡 L1** 由维护者快审，例如沿用本地读取、播放控制、限定 GET 等权限的常规可执行更新。仅打包长行仍展示提示并执行冒烟检查。模拟数据不足、界面和事件未覆盖也列入快审，其他异常继续精审。
- **🔴 L2** 由维护者精审，例如首次非只读权限、文件访问等高敏权限或提权、缺少可验证的公开源码，以及 AST、反混淆或隔离冒烟发现的问题。结构或历史校验失败会阻断检查。仓库公开性目前通过 GitHub API 核验。

声明式视觉贡献（`layouts`、`widgets`、`effects`、`presets`）与宿主共享同一份视觉契约和校验样本（含跨仓共用 `m12-parity.json`、`m13-parity.json`），包括绘制层、共享音频特征、桌面独立歌词窗口 `window.floating` 权限、基于内置布局的派生布局引用，以及 R49 预设可调选项。派生布局要求清单 `minAppVersion >= 0.6.3`，其 `replace` 子树可保留目标区域、替换为组件或新增不同名合法区域，但不得占用基底其他已登记区域 ID（即使该区域此前已被 `hide` 或 `remove`）；预设声明 `options` 时要求清单和版本记录的 `minAppVersion >= 0.6.4`，归档校验会读取同包布局、组件和特效文档核对公开目标、类型/范围与数值步长（按 `min ?? 0` 起点并与目标值域/网格对齐）、条件环与受控样式（surface 仅可绑定布局根节点及 background/color，选项绑定的枚举样式仅接受逐属性声明的有限 `values` 白名单，不提供 token、grid-line、track-list 或 function-list 解析器；`transform`/`filter`/`mask-image`/`grid-template-columns` 仅 `none`，`grid-column`/`grid-row` 仅 `auto`，`overflow` 仅单个合法关键字；旧静态 `presentation.set` 保持原有受限安全值语法不受影响），禁止任意 CSS、权限或必需动作，技术参数默认不展示。无 `options` 的旧预设保持 `0.6.0`/`0.6.3` 兼容，旧完整布局、组件、动效和预设无需迁移，符合 L0 条件的纯声明视觉更新可自动合并，其余按风险分级审核。平台专有权限须标明适用平台及必需或可选；目录保留历史版本与索引，客户端按应用版本、平台和必需能力继续选择兼容的旧包。当前已发布客户端为 0.6.3，宿主支持 0.6.4 的正式版本发布前不实际接收新选项格式投稿，交接条件和离线再同步方式见[投稿检查范围](SUBMITTING.md#投稿检查范围)。

PR 扫描从受信任的 `main` 基线读取脚本和依赖锁。PR 只作为 Git 数据读取，插件入口仅在无凭据、无网络的独立受限进程中使用锁定版本的官方 SDK 和模拟宿主做冒烟检查。冒烟运行需要 GitHub Actions 的 Linux bubblewrap 或本机 macOS 沙箱。合并任务在审核成功后取得写权限，核对 PR 与基线并使用 merge commit 保留原作者提交。

审核报告列出尝试的命令、提供方与目录请求数。新包必需路由的版本不符、SDK 参数错误和明确违反返回契约会阻断投稿。对模拟环境缺少的交互、账号状态、外部服务或部分明细，报告标注人工复核。详见[检查范围和本地复现](SUBMITTING.md#投稿检查范围)。

## 发布

[收录仓工作流](https://github.com/licpp/BiliMusic-Plugins/actions/workflows/plugin-publish.yml)统一执行签发、续签和撤回。`main` 的 `plugins/**` 更新触发构建，L0 自动合并后显式派发同一工作流。生产密钥、签名授权和官网 SSH 配置沿用 `plugin-catalog-production`，恢复私钥保持离线。启用前停用宿主仓旧签发入口，核对官网与旧镜像最后一个已签发版本及摘要一致。旧客户端仍可能读取 Gitee，发布流程不再访问或更新它。

- 工作流从[官网](https://bilimusic.cn/plugin-registry/)读取恢复根授权、签名目录、展示索引、历史包和图片。按公钥验证授权和目录，核对索引投影、包大小、摘要及清单，再把所有文件摘要与服务器 `current` 交叉核对。图片和展示扩展字段没有独立签名，文件摘要用于传输一致性检查。
- 新版本从作者的 GitHub Release 取回。历史包、内置插件既有版本与撤回记录取自已验签快照。修订号递增。工作流每 12 小时检查续签，紧急撤回时手动填写 `revoke` 为 `插件ID@版本`。
- 手动派发默认 `dry_run=true`。验证候选签名，复核官网内容和 SSH 指纹。服务器不写锁、不暂存、不切换。使用 `dry_run=false` 正式发布时，先在服务器暂存，检查文件摘要后原子切换 `current`，再通过 HTTPS 验证公开结果。
- 成功后上传 `plugin-catalog-summary` 和 `verified-v4-<尝试次数>`。快照保留 90 天，仅含公开 v4 文件。演练备份的是当前线上版本。摘要的 `catalog_sha256` 指签名载荷，`catalog_file_sha256` 指候选文件原始字节，`backup_catalog_file_sha256` 指备份中的文件。演练时后两者通常不同。

### 故障处置

发布前无法核实官网快照时停止签发。切换后公网复验失败会尝试恢复原指针，保留已暴露的候选目录和 `.catalog-last-activation.json`，阻止下一次签出同号不同内容。若官网另有变更则先排查，避免覆盖其他发布。

维护者在官网主机核对 `ROOT` 指向实际发布父目录，`PUBLIC_KEY` 来自独立可信的恢复公钥。以下只读命令展示当前指针、上次尝试切换的目录和原始文件摘要，核对并验签保留的目录。

```sh
readlink "$ROOT/current"
TARGET=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["target"])' "$ROOT/.catalog-last-activation.json")
SHA=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["next"]["catalog-v4.json"])' "$ROOT/.catalog-last-activation.json")
printf '%s %s\n' "$TARGET" "$SHA"
sha256sum "$ROOT/$TARGET/catalog-v4.json"
node scripts/plugins/catalog.mjs verify-desktop-v4 --directory "$ROOT/$TARGET" --recovery-public-key "$PUBLIC_KEY"
```

仅当上述核对成功、文件摘要与激活日志中的 `catalog_file_sha256` 相同、原指针仍在且公网故障已排除，才按同一候选恢复。恢复会复核原指针和全部候选文件，再切换并重新从公网验签。

```sh
printf '{"sha256":"%s"}\n' "$SHA" | python3 scripts/plugins/publish-website.py "$ROOT" recover
node scripts/plugins/catalog.mjs verify-desktop-v4 --url https://bilimusic.cn/plugin-registry/ --recovery-public-key "$PUBLIC_KEY"
```

备份或 Artifact 上传失败不会撤回已发布的目录。先运行只读核对，确认 `current` 与上次激活目录一致，公网验签通过后手动运行 `dry_run=true` 重新归档。还原丢失的 v4 文件前，先独立验签完整备份，逐项核对最后一次激活记录的摘要，保留其他版本的文件和链接。缺少最新记录、文件损坏或验签失败时暂停签发，不用较旧的快照覆盖现有目录。
