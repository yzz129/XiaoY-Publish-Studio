# 小Y发布工坊 Windows 桌面版

[**下载 v1.1.0 · Windows x64 免安装版**](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/XiaoY-Publish-Studio-v1.1.0-win-x64.zip) · [校验文件](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/SHA256SUMS.txt) · [图文教程](../小Y发布工坊-使用说明.md) · [返回首页](../README.md)

## 启动

- 在本机原工坊目录，双击「小Y发布工坊.exe」即可沿用账号清单、任务、素材与统计。旁边的 desktop-runtime 目录需要完整保留。
- 在另一台电脑使用时，将 `XiaoY-Publish-Studio-v1.1.0-win-x64.zip` 完整解压到可写的本地文件夹。程序和运行文件约占 531 MiB，另留存放素材和浏览器资料的空间。推荐本机 NTFS 磁盘。
- 需要 Windows x64 和 .NET Framework 4.8。Windows 启动程序会打开独立的 Chromium 应用窗口。界面直接使用网页版的页面、字体、插图和样式。桌面端无需安装 Node.js、浏览器或开发环境。
- 第一次打开，点右上角「添加账号」，从 10 个平台中选择一个，填写备注名后保存。

## 账号管理

**视频号、百家号、头条、知乎、掘金、番茄视频**在添加账号后显示对应分组。点「创作者中心」登录并投稿，点「作品」在平台管理内容。在工坊「数据统计」中可手动录入并导出 CSV。这 6 个平台暂未接入工坊直发、查询和撤回。

![六个手动管理平台的账号和作品入口](../docs/guide/desktop-manual.png)

**抖音、小红书、哔哩哔哩、快手**支持工坊直发。在「账号管理」点「依次扫码」连接这些账号。已连接的账号会跳过。扫码中断时，重新点击可继续连接其余账号。

![账号管理页的「依次扫码」和「查询与撤回」，账号均为演示](../docs/guide/desktop-accounts.png)

## 在工坊直接投稿

| 平台 | 可选类型 |
| --- | --- |
| 抖音 | 视频、图文、文章、全景视频 |
| 小红书 | 视频、图文、长文 |
| 哔哩哔哩 | 视频、图文动态、文章 |
| 快手 | 视频、图文 |

1. 在「发布助手」选择类型，拖入素材或导入目录。填写标题、正文、标签、封面及 AI 声明，选择目标账号。B 站视频和文章还需指定分区与稿件类型。
2. 桌面版新建内容默认「仅自己可见」。公开前手动选择「公开」。点击不同平台，分别设置可见范围、文案和封面。旧草稿沿用原有设置。
3. 「保存草稿」只保存在本机。打开「发布管理」中的草稿，点「编辑草稿」即可修改和改期。保存成功后替换原稿，失败会保留原稿。
4. 「一键发布」提交所选账号的任务。未连接、身份不符、平台要求额外验证、无法明确确认指定权限等情况可能阻止提交。没有明确回执时请核对作品列表，工坊不会自动重发。平台审核与展示状态由平台决定。
5. 本机定时使用电脑上的本地时间。保持程序运行，可最小化。休眠、关机和退出期间会暂停。错过 15 分钟以上的排期会停止。需要修改已排队的任务时，先取消该任务，再创建新任务。
6. 在「账号管理」点「查询与撤回」，按类型、标题查询平台作品。仅显示平台当前已加载或搜索到的记录。可用操作取决于平台，无法唯一识别作品时停止。撤回与删除会另外确认。平台删除可能无法恢复，本地取消任务不会删除已发布作品。

![发布助手中勾选三个账号，分别设置投稿选项](../docs/guide/desktop-compose.png)

## 数据与运行环境

- 双击启动时自动开启仅监听 127.0.0.1 的本机服务。桌面 UI 使用独立端口和每次启动生成的会话，随包浏览器通过专用管道取得会话凭据。关闭主窗口后不再启动下一项投稿，正在进行的操作结束后服务退出。无需另开网页版。发布、登录和查询需要联网。
- 界面暂存内容在 web-data 下的 desktop-ui 中，与各平台登录目录隔离。工坊优先复用上次的本机端口。若端口被占用，切换端口后可能无法找回未保存的临时编辑，重要内容请点「保存草稿」。
- 资料放在程序同目录的 web-data 内。账号登录状态按版本分开，桌面版每个账号独占 profiles-desktop 下的一个目录。首次使用会补充桌面版状态字段，原网页版的 profiles 和 profiles-edge 保留。
- 同一个资料目录只能由一个服务管理。切换前正常退出另一个工坊。关闭浏览器标签可能仍有网页版后台服务在运行。两版都能看到历史任务，排队任务只由各自的版本执行。
- 退出工坊后备份 web-data。不要分享账号库或资料目录。更换程序时保留 web-data。内置浏览器随整包维护。发行包未做 Windows 代码签名，建议下载后核对 SHA-256。

## 核对下载文件

在下载目录打开 PowerShell，运行以下命令，将结果与 [SHA256SUMS.txt](https://github.com/yzz129/XiaoY-Publish-Studio/releases/download/v1.1.0/SHA256SUMS.txt) 第一列对照。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\XiaoY-Publish-Studio-v1.1.0-win-x64.zip
```

## 开发与复测

构建使用 PowerShell 7、Windows x64、.NET Framework 4.8 和 Node.js 24.12 以上版本。先在 web 目录运行 `npm.cmd ci` 准备构建依赖。

GitHub 发行包使用 [ungoogled-chromium-windows 159.0.8154.112-1.1 的 x64 ZIP](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/tag/159.0.8154.112-1.1)。上游压缩包 SHA-256 为 `0605aabc71e05a580023bc660d07ba2bbc704c2605f641d955e35d01d27d311f`。将环境变量 `XIAOY_BROWSER_SOURCE` 指向包含 chrome.exe、chrome.dll 和 locales 的干净解压目录。不要把日常浏览器的用户资料目录作为构建来源。未指定时，开发构建会查找 Playwright 本机缓存中的 Chrome for Testing。

从项目根目录运行以下命令。

~~~powershell
pwsh -File .\desktop\build.ps1
~~~

脚本构建网页版并将同一份 web/dist 放入 desktop-runtime/dist。临时目录内重新解压后验证内置浏览器、资料隔离、队列、六个页面和全新资料库，成功后把压缩包放在项目根目录。加 -DeployLocal 可同时更新根目录中的 exe 和 desktop-runtime。已在 web 目录完成 npm.cmd run build 时，可加 -UseBuiltEngine。所有自检使用隔离的模拟账号和离线页面。

网页版回归测试在 web 目录运行 npm.cmd test 和 npm.cmd run test:ui。运行后者前可设置 XY_CHROME 指向已部署的 desktop-runtime\browser\chrome.exe。
