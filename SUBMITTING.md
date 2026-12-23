# 投稿可执行插件

## 选择作者工具

BiliMusic 官方推荐常规和复杂插件优先使用 Vite 适配器 `@bilimusic/vite-bmplugin`，尤其是 TypeScript 项目和带自定义页面的插件。适配器与脚手架尚未发布到 npm。源码构建、网页预览和实际宿主签名安装见 [官方插件开发者指南](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/DEVELOPER.md#选择开发工具)。

### 官方 CLI

纯声明主题、图标包和轻量脚本可用零配置 CLI。使用 Node.js 22 或更新版本。

运行 `npm install --global @bilimusic/plugin-tools`。SDK 可以用 `npm install @bilimusic/plugin-sdk` 装进自己的项目，CLI 示例已附带 SDK。

如果 [GitHub Releases](https://github.com/licpp/BiliMusic-Desktop/releases) 提供工具附件，下载对应的 SDK 与 Tools tarball。例如：

```sh
npm install --global ./bilimusic-plugin-sdk-1.0.0.tgz ./bilimusic-plugin-tools-1.1.0.tgz
```

也可以使用 BiliMusic 源码中的 CLI。在已安装依赖的宿主根目录运行 `npm run build:plugin-tools`，再用 `node /path/to/BiliMusic-Desktop/packages/plugin-tools/dist/cli.mjs` 执行下面的命令。

```sh
bilimusic-plugin init my-example --id your-name.chapter-editor
cd my-example
npm install
bilimusic-plugin test
bilimusic-plugin validate
bilimusic-plugin build
bilimusic-plugin dev
```

`dev` 启动回环目录并输出可复制的宿主启动命令。在已安装依赖的 BiliMusic 宿主源码根目录运行，使用独立的桌面应用标识、临时公钥和目录地址。平台须在清单声明，支持的值为 `macos`、`windows`、`linux`、`ios`、`android`、`car` 和 `harmony`。引擎要求见[插件开发者指南](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/DEVELOPER.md)。

## 主题材质

[主题材质示例](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/THEME_MATERIALS.md)可跟随当前播放封面。使用含 `material` 的主题时，插件清单和投稿版本记录的 `minAppVersion` 均须至少为 `0.6.0`。可使用 `@bilimusic/plugin-tools@1.3.0` 和 `@bilimusic/plugin-sdk@1.5.0` 或对应的仓库源码构建。已有主题升级时保留旧版本。

只含 `light`、`dark`、`material` 的主题 JSON 可按 L0 规则审核。封面由宿主处理，不需要播放或网络权限。资源、作者归属和权限校验继续生效，受控组织的投稿仍须通过组织身份校验。

## 校验器与权限表

本仓库的发布校验与宿主共用同一份权限定义：

- 来源：`licpp/BiliMusic-Desktop` 的 `packages/plugin-sdk/permissions.json`（生成 `packages/plugin-sdk/permissions.mjs`）与 `scripts/plugins/schema.mjs`；
- 副本：`scripts/plugins/lib/permissions.mjs`，逐字复制生成物，`scripts/plugins/schema.mjs` 从它读取权限名、引入版本与上限；
- 记录：`scripts/plugins/lib/permissions.meta.json` 保存宿主提交、SDK 版本和副本的 sha256；
- 刷新：在宿主仓库运行 `npm run plugins:permissions`，复制新的 `permissions.mjs` 与 `schema.mjs`，更新 meta 里的 `commit`、`sdkVersion` 和 `sha256`，再执行 `node --test scripts/tests/*.mjs`。

测试会拒绝与 meta 记录不一致的副本，避免两仓校验规则悄悄漂移。

## 投稿检查范围

在收录仓运行 `npm ci --ignore-scripts`，再用 `node scripts/plugins/sandbox-smoke.mjs /path/to/plugin.bmplugin` 复现沙箱检查。完整 PR 检查用 `node scripts/plugins/check-submission.mjs <base-sha> <head-sha> --pr-author <github-login>`，包含独立于沙箱的清单、服务路由最低版本、发布包摘要与静态检查。

- 静态风险未排除时跳过执行。沙箱使用锁定的官方 SDK，模拟已连接账号、空存储及内置服务投影，不联网、不使用真实凭据。声明的命令逐个触发，跟进打开的目录、子目录、游标分页、可达的播放解析及歌词搜索。每次最多探索 24 个目录，每个最多 3 页，合计最多 32 页，最多记录 32 项发现。
- 新包的明确契约错误会阻断。历史包仅改资料时，新探测结果供复核。报告中 `partial` 表示需要复核，例如用户选择、界面和事件、外部服务、顺序清单重读、部分明细或超出探测上限。`passed` 只说明已执行路径通过。源码与发行包能否复现、真实登录和业务结果仍需人工判断。
- 视觉贡献使用主仓生成的同一份 `scripts/plugins/lib/contract.mjs`、`scripts/tests/protocols.json` 与 `scripts/tests/m12-parity.json`、`scripts/tests/m13-parity.json` 样本；来源路径、宿主基线、SDK 版本和副本 sha256 记录在 `scripts/plugins/lib/contracts.meta.json`。归档校验声明字段、平台、能力、权限、绘制层、引用、区域和展开上限；缺少必需能力、越权引用、引用环或超限包直接拒绝。平台专有能力按必需或可选声明：`window.floating` 自 0.6.2 起仅适用于桌面平台，窗口创建、更新和属性调整均需该权限。基于内置布局的派生布局（`base`/`adjustments`）是 R47 新能力，清单和版本记录的 `minAppVersion` 必须不低于 `0.6.3`，`replace` 子树可保留目标区域、替换为组件或新增不同名合法区域，但不得占用基底其他已登记区域 ID（即使该区域此前已被 `hide` 或 `remove`）；preset 的 `layout` 不能指向宿主控件，受保护区域继续保留 `requiredAction`。R49 预设可调选项（`presets[].options`）要求清单和版本记录的 `minAppVersion` 不低于 `0.6.4`；归档校验读取同包实际布局、组件和特效文档，核对公开目标贡献引用与实例路径、参数类型/范围/枚举或字符串长度（数值步长以 `min ?? 0` 为起点，缺边界时继承或拒绝目标值域并按目标步长/起点对齐，浮点误差 1e-9）、简单条件图的有界无环与类型匹配、受控局部样式部件与属性（surface 仅允许绑定布局根节点及 background/color，选项绑定的枚举属性仅接受逐属性声明的有限 `values` 白名单，不提供 token、grid-line、track-list 或 function-list 解析器；`transform`/`filter`/`mask-image`/`grid-template-columns` 仅 `none`，`grid-column`/`grid-row` 仅 `auto`，`overflow` 仅单个合法关键字；旧版布局静态 `presentation.set` 保持原有受限安全值语法，不受选项枚举规则影响），以及可选区绑定，禁止跨包不可验证绑定、重复写冲突、未知字段/目标、任意 CSS、权限和必需动作；技术参数默认不展示。旧完整布局、动效、组件和无 `options` 预设仍按 `0.6.0`/`0.6.3` 兼容，已有作者无需迁移；符合 L0 条件的纯声明视觉更新可自动合并，其余按风险分级审核。目录保留旧版发布与索引，客户端按应用版本、平台和必需能力选择兼容版本。
- 主仓支持 0.6.4 预设可调选项的正式版本发布前（当前客户端为 0.6.3），市场只完成 R49 校验与样本准备，不实际接收或合并带 `options` 的新格式投稿；旧版本包和索引继续保留，0.6.3 及以下客户端仍按 `minAppVersion` 选出旧包。现有 L0/L1/L2 审核规则保持不变，维护脚本变更触发的 L2 与维护者例外另行处理，不在校验同步中放宽。交接条件：主仓 R49/M13 合入并发布支持 `0.6.4` 预设选项的客户端后，市场按该提交重新同步契约和共用样本、合入校验变更，再开放新选项格式投稿。
- 维护者同步宿主时，将正式版本的 `src/services/applicationServiceRoutes.json` 复制到 `scripts/plugins/lib/`，按首次可用版本更新 `route-versions.json`。当前基线是 0.6.0（既有路由不追溯更早下限），增量来自 [0.6.1](https://github.com/licpp/BiliMusic-Desktop/commit/4cebc68b3865b793899447aaf2e2a97d30765c24)。同步 SDK 时一起更新精确版本和锁文件，再运行 `node --test scripts/tests/*.mjs`。
- 受控的契约再同步由主仓生成器离线完成：在宿主仓库执行 `pnpm run plugins:contracts -- --market <市场检出目录>`，由同一份 `contracts.mjs` 和 `packages/plugin-sdk` 生成物写入 `scripts/plugins/lib/{contract,webview,limits,permissions}.mjs` 与 `scripts/tests/protocols.json`；再将 `tests/fixtures/m12-parity.json` 与 `tests/fixtures/m13-parity.json` 原样复制为 `scripts/tests/m12-parity.json`、`scripts/tests/m13-parity.json`，核对并更新 `contracts.meta.json` 中的源/副本 sha256 后执行 `node --test scripts/tests/*.mjs`。该流程只读取本地宿主源码，不依赖未发布 npm 包或网络；测试会拒绝与元数据摘要不一致的副本。

## 人工审核标准

维护者审核首次投稿和版本更新时，先核对发布包、权限与变更范围，再根据风险复核相关入口。沿用 [L0、L1、L2 分级](README.md#安全审核)和现有自动检查。必需检查失败时不能以“业务问题”为由跳过。沙箱标记为 `partial` 时，重点核实未覆盖的部分是否影响下列底线。

| 处理方式 | 判断依据 |
| --- | --- |
| 拒绝当前投稿 | 存在恶意行为、刻意混淆以绕过审核、越权访问、未经授权收集或泄露用户信息。 |
| 修复后再合并 | 可导致宿主崩溃、卡死或严重资源泄漏，可能丢失或损坏用户数据，或存在安装失败、包体异常、兼容性声明与实际能力不符等问题。 |
| 暂缓收录 | 只有空壳、主入口不可用或核心功能完全无法使用。仅用于验证投稿流程的版本可保留为草稿。 |
| 可以合并，由作者迭代 | 不触及上述底线的局部业务错误、算法准确性、一般性能、交互和样式问题。维护者可以附上复现信息，代码风格和技术选型由作者决定。 |

按实际影响判断。例如，部分歌曲排序不准可以反馈后收录；如果同一问题会覆盖用户歌单，就需要先修复。遇到风险尚不明确的情况，说明可能受影响的操作和数据，请作者补充针对性的证据。审核不要求逐项验证插件的全部业务结果。

## 准备 PR

先构建并测试，在插件源码仓库发布 GitHub Release，显式上传公开的 `.bmplugin` 资产。使用已登录的 GitHub CLI 按构建方式投稿。

- **Vite 项目**在插件项目目录运行 `pnpm exec vite-bmplugin publish --repo licpp/BiliMusic-Plugins`。命令使用现成包，构建和上传需事先完成。默认按 GitHub `origin`、标签 `plugin-<id>-v<version>` 和文件名 `<id>-<version>.bmplugin` 定位资产。也可用 `--release-url <资产HTTPS地址>` 指定。 [市场资料与投稿选项](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/DEVELOPER.md#投稿流程)
- **CLI 项目**在插件项目目录运行 `npx @bilimusic/plugin-tools publish . --release-url <资产HTTPS地址>`。CLI 校验项目、运行测试、重新构建两次并比对摘要和远端包。
- 两种命令都支持 `--dry-run` 离线预览。
- 首次投稿使用 `<作者>.<插件>` ID，并添加 `plugins/authors/<作者>.json`。作者维护者采用 `{name, github?, url?}`。受控组织由维护者配置，投稿 PR 不能修改白名单。
- `plugins/packages/<插件 ID>/plugin.json` 保存市场资料和版本记录。可填写 GitHub 仓库或其他 HTTPS 源码地址 `repository`、反馈页 `supportUrl` 和插件级 `maintainers`。新增版本的记录附 `releaseUrl`、`sha256` 与 `size`，并与包内清单对齐。更新时追加版本，保留历史记录。
- 可选的市场图标和截图放在 `plugins/assets/<插件 ID>/`，使用可分发的 PNG、JPEG 或 WebP，每张最大 3 MiB。主题随包提供主题描述和资源。
- 在 PR 写明源码提交 SHA、构建方式、依赖锁、已验证平台和权限用途。网络访问须声明具体域名，第三方账号路由需要维护者审核。插件播放使用 B 站来源。

CI 在 PR 更新时报告 L0、L1 或 L2、权限差异、源码检测和沙箱结果。满足条件的 L0 纯声明主题、纯视觉版本更新和展示图片更新可以自动合并。已有作者须提前在作者记录登记其 GitHub 登录名，新作者在投稿时登记自己的登录名。其他分级见 [安全审核](README.md#安全审核)。

本机校验需先执行 `npm ci --ignore-scripts`。可用 `node scripts/plugins/check-submission.mjs <基线SHA> <投稿SHA> --pr-author <GitHub登录名>` 预检 Git 变更。签发在受 `main` 分支限制的发布环境完成。

[SDK 契约](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/SDK.md) · [包和目录格式](https://github.com/licpp/BiliMusic-Desktop/blob/main/docs/plugin-platform/PACKAGE.md)
