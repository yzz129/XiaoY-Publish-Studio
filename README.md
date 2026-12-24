<div align="center">

<img src="./web/public/art/brand.svg" width="72" alt="小Y工坊的云朵标志">

# 小Y发布工坊

**在一个工作台管理 10 个平台的账号，其中 4 个平台支持一键投稿。**

[**下载 Windows x64 免安装版 · v1.1.0**](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/XiaoY-Publish-Studio-v1.1.0-win-x64.zip)　·　[版本说明](https://github.com/yzz129/XiaoY-Publish-Studio/releases/tag/v1.1.0)　·　[SHA-256 校验值](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/SHA256SUMS.txt)

约 301 MiB · 自带独立浏览器和 Node.js · 与网页版共用界面

[快速启动](#快速启动) · [支持的平台](#平台功能) · [图文教程](./小Y发布工坊-使用说明.md) · [桌面版说明](./desktop/README.md) · [开发与命令行](./web/README.md)

</div>

| 可用功能 | 平台 |
| --- | --- |
| **工坊直发** · 编排素材、提交投稿、查询与撤回 | 抖音、小红书、哔哩哔哩（B 站）、快手 |
| **手动管理** · 进入平台操作、记录数据、查看趋势 | 视频号、百家号、头条、知乎、掘金、番茄视频 |

**找不到视频号或知乎？** 点右上角「添加账号」即可看到全部 10 个平台。保存后，在「账号管理」会出现对应的平台分组。[查看操作截图](#手动管理的-6-个平台)

![桌面版工作台，显示四个直发平台的账号分布、最近任务和排期](./docs/guide/desktop-home.png)

在工作台查看最近任务和排期，点开任意一条记录即可查看详情。截图均使用演示账号和模拟数据。

## 快速启动

### Windows 桌面版

1. [下载免安装包](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/XiaoY-Publish-Studio-v1.1.0-win-x64.zip)，完整解压到可写的本地文件夹。使用 Windows x64 和 .NET Framework 4.8，解压后约占 531 MiB。
2. 双击「小Y发布工坊.exe」。请将同目录的 desktop-runtime 一起保留。无需另外安装 Chrome、Edge 或 Node.js。
3. 点右上角「添加账号」，选择平台并保存。直发账号点「扫码登录」，手动管理的账号点「创作者中心」在平台登录。

**已有账号和草稿？** 退出旧工坊，备份 web-data，再把程序和 desktop-runtime 放在它旁边。原账号清单、素材和任务会保留。首次从网页版切换到桌面版，需在独立浏览器中重新扫码。

发行包未做 Windows 代码签名。可将 PowerShell 的 Get-FileHash 输出与[校验文件](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/SHA256SUMS.txt)对照。GitHub 的 Source code 压缩包供开发者构建使用。

<details>
<summary>从源码启动网页版</summary>

**网页版**　在 Windows 上准备 Git、Node.js 24.12 或更高版本，以及 Chrome 或 Edge。打开 PowerShell 运行以下命令。

```powershell
git clone https://github.com/yzz129/XiaoY-Publish-Studio.git
Set-Location -LiteralPath .\XiaoY-Publish-Studio\web
npm.cmd ci
npm.cmd run build
node open.mjs
```

浏览器会打开[本机工作台](http://127.0.0.1:7818/)。下次启动只需在 `web` 目录运行 `node open.mjs`。首次体验可先添加一个账号，导入一份素材，点 **保存草稿** 走完本地编辑流程，无需实际投稿。

</details>

## 平台功能

### 手动管理的 6 个平台

视频号、百家号、头条、知乎、掘金、番茄视频都可以添加多个账号，每个账号单独保存浏览器登录状态。

1. 在「账号管理」找到标有「手动管理」的账号。点「创作者中心」打开平台页面，登录后在平台内投稿。
2. 点「作品」前往平台查看和管理已发布内容。工坊暂未为这 6 个平台提供一键投稿或「查询与撤回」。
3. 在「数据统计」选择账号，点「录入数据」填写粉丝、获赞、评论或收藏。保存后可查看趋势并导出 CSV。

![视频号、百家号、头条、知乎、掘金、番茄视频的账号分组和作品入口](./docs/guide/desktop-manual.png)

### 支持直发的 4 个平台

以下 4 个平台共有 12 种投稿组合。账号需要具备对应投稿权限。桌面版使用内置浏览器，网页版可为直发账号单独选用 Edge。

| 平台 | 可准备的作品 | 专属选项与提交方式 |
| --- | --- | --- |
| <img src="./web/public/art/dy.png" width="19" alt=""> [抖音](./docs/网页-发布助手.png) | 视频、图文、全景视频、文章 | 横竖双封面、合集、保存权限、商品。符合条件的普通视频可交给抖音定时。 |
| <img src="./web/public/art/xhs.png" width="19" alt=""> [小红书](./docs/网页-小红书发布.png) | 视频笔记、图文笔记、长文 | 直发前选择可见范围，视频会核验笔记管理记录。 |
| <img src="./web/public/art/tv.svg" width="19" alt=""> [B 站](./docs/网页-B站投稿.png) | 视频投稿、图文动态、专栏 | 视频和专栏需选分区与稿件类型，转载另填来源。 |
| <img src="./web/public/art/ks.png" width="19" alt=""> [快手](./docs/网页-快手发布.png) | 视频、图文 | 视频可禁止下载或挂商品。图文和视频可指定可见范围。 |

## 从素材到发布

### 1. 添加并区分账号

给同一平台的账号取不同名称。下图展示全部 10 个平台，选中视频号后，窗口下方会提示该平台可用的功能。

<p align="center"><img src="./docs/guide/desktop-platforms.png" width="440" alt="添加媒体账号窗口列出 10 个平台，当前选中视频号"></p>

抖音、小红书、B 站和快手可逐个登录或点「依次扫码」。扫码后保留平台窗口，工坊会自动核对上传入口并尝试同步本人昵称和头像。请在发布前核对账号。

<details>
<summary>查看直发账号的添加步骤和登录状态</summary>

<p align="center"><img src="./docs/guide/add-account.png" width="440" alt="在添加媒体账号窗口选择小红书并填写名称"></p>

![账号管理按平台分组显示已验证、待登录和查询与撤回入口](./docs/guide/desktop-accounts.png)

</details>

### 2. 按平台改文案

例如把「小云朵的四种心情」发到三个平台。导入四张图片，用箭头调整顺序，在右侧勾选抖音、小红书和快手账号。再点上方「小红书」，即可单独设置笔记可见范围、标题和封面。

![桌面版发布助手，四张图片按顺序排列，右侧勾选三个目标账号](./docs/guide/desktop-compose.png)

**顶部平台图标决定正在编辑哪一份内容，右侧勾选决定实际发给哪些账号。** 一组图文选三个账号会生成三条任务。两个视频选三个账号会生成六条。

### 3. 一键发布或先存草稿

**桌面版新建内容默认仅自己可见。** 需要公开时，请分别切换到各个平台核对设置。点「一键发布」会直接向勾选的账号提交任务。平台可能要求额外验证，最终审核与展示状态由平台决定。

还没定稿时，点「保存草稿」。之后在「发布管理」按账号、类型或状态筛选。下图选中了三篇文章，可以先点「核对 3 条」逐条检查，或点「一键发布 3 条」直接入队。

![发布管理中已选中三条文章草稿，可批量核对或直接提交](./docs/guide/desktop-tasks.png)

<details>
<summary>查看同一作品在三个平台的发布确认单</summary>

<p align="center"><img src="./docs/guide/review.png" width="460" alt="三条任务的稿件类型、分区、合集、话题和提交方式"></p>

</details>

- **本机定时**需要电脑开机、联网并保持唤醒。用桌面版设置的排期请保持桌面程序运行，可以最小化。网页版排期请保持网页版服务运行。
- **抖音定时**会在确认后立即上传并向平台提交排期。平台接受排期后，仍需等待作品实际发布。
- **需核对**时先查看平台作品、草稿和审核队列，再记录结果，避免重复投稿。

### 4. 查询与撤回

在「账号管理」找到直发账号，点「查询与撤回」，按作品类型和标题查找。手动管理的账号点「作品」前往平台处理。请对照发布时间、可见范围和作品编号。可用操作以平台实际提供的选项为准。**取消本地排队只会停止尚未执行的任务。平台删除可能无法恢复。**

### 5. 看账号趋势

10 个平台都能手动录入数据。在「所有账号」下点「同步全部账号」，工坊只会尝试读取已验证的直发账号。也可单独选择账号，点「录入数据」补录，核对后点「保存今日数据」。按 7、30 或 90 天查看粉丝、获赞、评论和收藏趋势，或导出 CSV。

![桌面版统计页展示七天粉丝趋势和八个演示账号的最新数据](./docs/guide/desktop-stats.png)

卡片汇总每个账号各项指标最近一次保存的数字，并显示每项的账号覆盖数。柱形图只累加当天有记录的账号。某天明显下降时，可以先查是否有账号漏录。

## 本地数据和自动化

- 两版都只监听本机回环地址。网页版默认端口 7818，桌面版自行分配端口。同一份资料一次由一个工坊管理。数据库、素材副本与浏览器登录资料保存在 `web-data/`，请单独备份，勿上传到仓库或问题反馈。
- 可用 `node assistant.mjs status` 查看账号，用 `prepare` 准备本地草稿。命令行提交需要再次传入核对过的任务编号。详见[计划文件与操作命令](./web/README.md#网页版助手命令)。
- 平台界面和权限可能变化。测试覆盖离线模拟和本机网页流程，首次实际发布建议先用一个账号核对一条作品。

## 项目组成

前端采用 Vue 3、TypeScript 和 Vite，后端采用 Node.js、SQLite 和 Puppeteer Core。浏览器、发布引擎和账号数据的分工见[项目结构](./web/README.md#项目结构)。

发布适配部分基于 lhl 的 MatrixMedia 0.16.4，保留[上游 GPL-2.0-only 许可](./web/vendor/matrixmedia/LICENSE)与[包信息](./web/vendor/matrixmedia/package.json)。适配过程见 [build-engine.mjs](./web/build-engine.mjs)。界面角色和字体沿用[小Y声音工坊](https://github.com/yzz129/Yumi-Sound-Studio)的素材，平台图标用于识别对应服务。
