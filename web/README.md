# 小Y发布工坊网页版

[日常使用](../小Y发布工坊-使用说明.md) · [本机工作台](http://127.0.0.1:7818/)

## 运行与验证

在本目录使用 Node.js 24.12 或以上版本。此机使用 `D:\nvm\v24.18.0\node.exe`。如果迁移 Node，请一起更新网页快捷方式的目标。日常使用现成构建即可，首次从源码构建可在 PowerShell 执行下面几行。

```powershell
Set-Location -LiteralPath 'E:\MatrixMedia\web'
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd run test:ui
npm.cmd start
```

- `node open.mjs` 按需启动服务并让系统浏览器打开工作台。加 `--check` 只启动并检查本机服务。可以通过 `GET /api/health` 检查服务标识。不要同时启动多个服务操作同一个数据库。
- `npm.cmd test` 用独立临时数据和模拟发布器验证接口、数据库和排期。`npm.cmd run test:ui` 用本机 Chrome 测试真实网页、窄屏、批量编辑、登录拦截与 CSV 导出，禁止访问外部平台。界面测试使用文本占位文件，仅测试文件传输和业务逻辑。验证结果并不代表各平台的实际投稿、审核、登录或统计采集已通过。
- 运行时需要 `dist`、`engine`、`server`、`shared`、`package.json` 及生产依赖。网页前端可在验证后重新构建并刷新，后端或发布引擎变动需等待任务结束，关闭浏览器资料窗口后重新启动服务。主页刷新前检查有没有尚未保存的编辑。
- 本机正式服务只监听 `127.0.0.1:7818`，接口不接受跨源页面写入。不要直接映射至外网。其他本机进程也能请求本机接口，请保管好设备和登录资料。

## 网页版助手命令

在本目录运行 `node assistant.mjs status` 获取真实账号编号。以下命令参数都传给 `node assistant.mjs`。

| 命令参数 | 作用 |
| --- | --- |
| `status` | 平台、账号 ID、任务数量和最近记录 |
| `prepare 计划.json` | 导入本机素材并批量建草稿，返回任务编号 |
| `list draft 1` | 按状态和页码查询任务，空参数查全部 |
| `show 编号` | 查看标题、账号、素材和日志 |
| `check 编号1,编号2` | 检查登录标记、排期与素材，返回待确认内容 |
| `submit 编号1,编号2 --confirm 编号1,编号2` | 用户明确授权对应任务后加入执行队列，逗号两侧不加空格 |
| `cancel 编号` | 取消未开始的草稿或排期 |
| `stats` | 已经保存的账号统计快照 |

计划文件使用 UTF-8 JSON，相对路径从计划所在目录解析。下例只说明格式，账号和文件名需要替换。可用 `publishAt` 写带时区的 ISO 时间，省略表示确认后执行。

```json
{
  "accounts": ["从 status 获取的账号 ID"],
  "files": [{"path": "作品.mp4", "title": "我的作品"}],
  "description": "简介",
  "tags": ["创作", "声音"],
  "ai": true,
  "category": ""
}
```

仅在用户指定时填写 `cover` 封面文件、B 站分区 `category` 和 `ai` 声明。B 站稿件类型或分区留空将转入手动投稿。发布命令会真正触发外部操作，核对草稿和准备素材无需调用发布命令。

## 项目结构

| 模块 | 职责 |
| --- | --- |
| `src` | Vue 3、TypeScript、Vite。工作台首屏、其余页面按需加载。通过 SSE 接收任务更新 |
| `server/index.mjs` | Node HTTP、静态站点、同源校验、文件流式导入和视频分段预览 |
| `server/store.mjs` | SQLite WAL、批量事务、去重约束、账号与统计、发布记录 |
| `server/browser.mjs` | 按需加载 Puppeteer Core，复用已安装的 Chrome 或 Edge。各账号独立资料目录，串行队列及二次校验 |
| `shared/channels.js` 和 `server/options.mjs` | 平台作品类型、声明、待选项以及文案、设置校验 |
| `server/channels.mjs` | 小红书、哔哩哔哩和快手的发布页、待确认选项和视频适配 |
| `build-engine.mjs` | 从 `vendor/matrixmedia` 构建四个平台适配器，转换桌面依赖，校验产物 |
| `subset.mjs` 和 `compress.mjs` | 按界面文本提取字体子集，预压缩 JS、CSS 和 SVG |
| `../web-data` | 运行数据及敏感登录资料，禁止提交版本库 |

平台处理器及网址配置源自本机 MatrixMedia 0.16.4，原作者 lhl。保留 [原项目许可](./vendor/matrixmedia/LICENSE)。小Y角色和字体来自本地小Y声音工坊项目。当前构建、使用均不需要旧桌面目录或 Electron 运行时。


## 多平台作品计划

计划的 kind 默认为 video，可选 photo、panorama、article。全景仅支持抖音。图文支持四个平台，文章支持抖音、小红书和哔哩哔哩。非普通视频任务保留人工提交环节。photo 中 files 是有序图片路径，整组按一份作品准备。article 中 title、description 必填，summary 和 files 配图可选。panorama 的 files 表示已有的全景视频文件。助手不会自动把普通视频转成全景。

普通视频计划可通过 horizontalCover 指定横版封面，通过 dy 对象指定 statement、collection、visibility、download、product、shortTitle 和 manual。声明枚举与人工待选字段见 shared/publish.js。cover 指定普通封面。商品需要同时提供完整链接和短标题。dy.friends、dy.location、dy.music、dy.anchor 等均为待选清单，填写后需在抖音页面手动确认。

publishAt 是本机排期，douyinAt 是立即送交抖音排期的 ISO 时间，两者互斥。后者只用于全部目标为抖音且无人工待选项的普通视频。任务 scheduled 状态表示平台排期回执，独立于已核验的作品。请使用 show 核实每条计划的账号、文案、选项、时间和提交方式。


### 独立文案与平台选项

同一作品多平台准备的示例。各平台名称按账号的 pt 填写，B 站使用「哔哩哔哩」。copies 下的 title 覆盖视频标题，多个视频可以提供与 files 等长的 titles 数组。cover 填图片相对路径，空字符串取消该平台封面。省略的字段沿用共用值。

```json
{
  "accounts": ["小红书账号ID", "哔哩哔哩账号ID", "快手账号ID"],
  "files": [{"path": "作品.mp4", "title": "我的作品"}],
  "description": "共用文案",
  "copies": {
    "小红书": {"title": "今天的手作笔记", "tags": ["日常", "手工"]},
    "哔哩哔哩": {"title": "小Y的手作全过程", "cover": "横版.jpg"}
  },
  "channels": {
    "小红书": {"collection": "手作笔记", "statement": "none"},
    "哔哩哔哩": {"copyright": "自制", "category": "生活", "manual": true},
    "快手": {"noDownload": true, "manual": true}
  }
}
```

各平台的声明、人工选项枚举和自动提交条件见 shared/channels.js。B 站转载必须填写 source，始终保留手动确认。小红书始终保留手动确认。快手 product 为货架商品全名。带有平台待选项的任务进入人工核对，客户端不应将其标为已公开。平台权限相关选项以实际账号后台为准。
