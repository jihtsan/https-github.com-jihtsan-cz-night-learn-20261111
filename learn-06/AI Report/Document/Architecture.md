# AI Report 技术设计

## 1. 运行方式与数据流

以包含 `server.mjs` 的文件夹为根目录。原生 HTML、CSS、JavaScript 可直接用 `file:` 打开。数据库版用 Node.js 24 自带的 `node:http`、`node:sqlite`、`node:crypto` 和 `fetch`，不需要 npm 依赖、打包或数据库守护进程。

```text
常用网站、场景、个人草稿 ────────────────────────→ 浏览器本地存储
待办 / 成果 / 计划 → 共享业务规则 ┬─ 浏览器版 ──→ 浏览器本地存储
                                └─ 数据库版 ──→ /api/day → days、tasks
选中日期及前六天的记录 ──→ 个人日报 ┬─ 用户同意整理 → 可选模型 → 浏览器草稿
                                  └─ 核对并确认 → 模拟或机器人 → 通知记录

外部定时任务 → SQLite 的 ai_reports → GET /api/ai-report → AI 日报只读视图
```

调度和写入由用户自己的外部任务执行。它与页面里的「AI 整理」互相独立。关闭网页后外部程序仍可写库，网页下次打开再读取。

## 2. 模块边界

| 文件 | 职责 |
| --- | --- |
| `web/index.html`、`web/app.css` | 静态结构、响应式样式、Lucide 符号、对话框和状态区 |
| `web/workflow.js` | 日期、时间、字段、任务更新、分区、专注优先级、汇总和消息校验。提供浏览器全局对象 `Daybook` 和 Node.js 可加载的导出 |
| `web/landscape.js`、`web/desktop.js` | Canvas 场景、音频、时钟、设置、专注、完成反馈 |
| `web/assistant.js`、`weather.mjs` | 密钥与天气弹窗、城市匹配、三天预报校验、推荐材料 |
| `web/dashboard.js` | 网址、范围、草稿、本机汇总和用户授权的整理流程 |
| `web/ai-reports.js` | 只读日报的日期、轮询、可见性、过期请求和数据源 |
| `web/matrix.js` | 标签布局、光效、指针捕获、键盘、碰撞避让和拖动落点 |
| `web/app.js` | 启动、按日期加载、存储适配、表单、预览和通知确认 |
| `server.mjs`、`store.mjs` | 静态资源白名单、本机接口、选库、迁移、事务和通知记录 |
| `ai.mjs`、`bot.mjs` | 模型、企业微信与飞书适配。服务端读取配置，支持测试替身 |
| `start.command`、`start.cmd`、`test/` | 从脚本自身目录启动，找不到 SQLite 支持时回退浏览器版。用内置测试运行器验证 |

前端用相对路径和普通 `defer` 脚本。依次加载 workflow、landscape、desktop、assistant、dashboard、ai-reports、matrix、app。保留 `web/art.svg` 和 `web/icons/`。避免对 file 页面使用需要 HTTP 服务才能加载的模块或绝对根路径。添加前端文件时同步服务端白名单。

## 3. 持久化与兼容

**数据库选择。** 以服务文件所在目录为准，首次使用新项目时创建 `.workshop/personal.sqlite`。只有路径恰为 `learn-06/AI Report`、项目内没有数据库且父目录已有旧库时，才继续使用 `learn-06/.workshop/personal.sqlite`。两库并存时选项目内文件，既不合并也不删除数据。其他目录中的副本独立建库。以「AI 日报 → 数据源」返回的实际路径为准。

| SQLite 表 | 关键字段 | 数据规则 |
| --- | --- | --- |
| `days` | `day TEXT` 主键，`plan TEXT`，`version INTEGER` | 每个自然日单独计数。缺席日期读为空白，版本 0 |
| `tasks` | `day` 外键，`id INTEGER`，`title`、`result`、`start_time`、`end_time` 为 TEXT，`urgency`、`importance` 为 REAL | 联合主键为 day 和 id。新增使用当日新版本号作为 id。时间缺失存空串，成果为空表示未完成。坐标无值时未分区 |
| `ai_reports` | `day TEXT` 主键，`body TEXT`，`updated_at TEXT` | 独立表，不依赖 days，日期有效且正文非空。时间默认 CURRENT_TIMESTAMP，使用 UTC。[写入示例](./AI日报写入说明.md) |
| `receipts` | `id` 主键，`day` 外键，`version`、`time`、`channel`、`delivery`、`digest` | 用摘要判断相同消息，不保存正文或密钥。启动时把未完成的 sending 记录标为 unknown |

启用 SQLite 外键，忙等待 3000 毫秒。启动时用 `CREATE TABLE IF NOT EXISTS` 建表。老库按列检查，缺什么补什么，保留原任务和发送记录。真实任务写入用 `BEGIN IMMEDIATE`，读取当前日、检查版本、写入 days 和具体任务，出错回滚。只读展示不改动工作记录。

**浏览器存储。** `daybook-v1-日期` 存浏览器版的当天任务、计划和模拟回执。`daybook-city` 存上次查询成功的城市，`daybook-links` 存网站，`daybook-scene` 存主题和动态偏好，`daybook-draft-日期-范围` 存草稿。浏览器存储按来源隔离，换端口、域名、文件位置或浏览器都可能导致记录不可见。内存回退只能保留到当前页面关闭。

## 4. 本机 HTTP 接口

默认监听 `127.0.0.1:8786`，可通过 `PORT` 更改。接受本机对应端口的 localhost 或 127.0.0.1 主机名。写请求必须来自同一来源，内容类型为 `application/json`。响应不缓存。仅提供列出的前端文件，不公开项目目录、数据库、服务端代码和配置。

| 方法与路径 | 返回或作用 |
| --- | --- |
| `GET /api/day?day=YYYY-MM-DD` | 当天的 day、tasks、plan、version、receipts，另有 recent 数组（前六天）、channel。ai 为模型目标来源或 null，deepSeek 表示是否启用设置中保存的密钥 |
| `POST /api/day?day=YYYY-MM-DD` | 按下表处理 action。普通操作返回最新日期状态，通知还返回 delivery。模型整理单独返回 body |
| `GET /api/ai-report?day=YYYY-MM-DD` | 返回 day、database 实际路径与 report。report 为 null 或含 body、updated_at 的对象。写请求返回 405 |

日期采用本地自然日。下面的例子使用一个全新日期，按顺序发送给同一天的 `/api/day`。实际操作从最近响应获取 version 和 id。示例每行代表一次独立的 JSON 请求。

```jsonl
{"action":"add","version":0,"title":"整理采访提纲","start":"14:30","end":"15:30"}
{"action":"move","version":1,"id":1,"urgency":0.78,"importance":0.80}
{"action":"complete","version":1,"id":1,"result":"确认 3 个采访问题"}
{"action":"plan","version":2,"plan":"明早核对录音设备"}
```

| action | 除 action 外的字段与行为 |
| --- | --- |
| add | version、title，选填 start、end。先从输入文本提取独立时间再提交 |
| move | version、id、urgency、importance。两个坐标均在 0 到 1 之间，移动保留内容版本 |
| edit / complete | version、id。编辑需 title，完成需 result。可带 title、start、end。清除时间传两个空串，仅改时间不提升内容版本 |
| reopen / delete | version、id。前者清空成果，后者删除这一行 |
| plan | version、plan，空串可清空 |
| summarize | span、stamp、target。执行前后都校验范围和版本，返回草稿正文。浏览器不传密钥 |
| setDeepSeek / clearDeepSeek | 保存时传 key，清除时无需其他字段。仅返回 ai 与 deepSeek，不返回密钥 |
| weather | city 为城市名。返回 id、location、timezone、expires（毫秒时间戳）与 days。每天有 date、condition、low、high、rain（%）和 wind（km/h） |
| outfit | forecast 为上次查询返回的 id，target 为当前模型来源。返回 body 纯文本，不接受浏览器自拟的提示词或天气数据 |
| notify | version、confirmed、channel、message，可带 draft 和 retry。后端重新生成并比对待发送消息、当前版本与渠道 |

任务中的前端时间字段为 `start`、`end`，显示前处理缺省值。标题、日期、时间、成果、坐标、版本均由后端复核。常见响应包括成功 200、无效请求 400、来源不符 403、未知路径 404、方法不允许 405、冲突或校验错误 409、请求体超过 12000 字符 413、保存失败 500、日报临时不可读 503。错误体为含 error 的 JSON，避免暴露内部异常或密钥。

## 5. 关键算法与异常

**分区。** 以可活动区域左上为像素原点，标签中心为 x、y，宽高为 w、h。紧急度为 `clamp(x / w, 0, 1)`，重要度为 `clamp(1 - y / h, 0, 1)`。两个值都有效才分区。每一维大于或等于 0.5 算高。序号为 `(importance >= 0.5 ? 0 : 2) + (urgency >= 0.5 ? 1 : 0)`，依次是左上、右上、左下、右下。零点对应两个 0.5。窗口变化只重排显示，不将避让位置写回数据库。

**版本。** 当天新增、成果变更、重开、删除、改标题和保存计划会影响内容版本。仅移动和仅改计划时间不会。跨天草稿带 `span`、`stamp`、`body` 和 `kind`。stamp 将所选范围每天的 `日期@版本` 按新到旧以逗号连接，空日也包括在内。举例 `2026-12-15@3,2026-12-14@0,2026-12-13@1`。版本不一致时拒绝过期提交，原草稿可查看。

**轮询。** 保留所选日期、活动视图、上次正文、定时器和请求控制器。前台立即查询，每 30 秒再查，单次超时 10 秒。切日期或切视图时取消旧请求，隐藏时停表。返回后检查请求身份和日期。同日失败保留旧文，成功返回 null 清空，正文未变时保留滚动。将外部内容写为文本节点，识别行首双井号加空格的小标题。禁止把正文作为 HTML 解释。

**DeepSeek 设置。** 同源提交的密钥由服务端保存在项目内 `.workshop/deepseek.key`，与旧库路径无关。使用权限 0600 创建临时文件后替换，明文存储，排除于 Git 和静态资源白名单之外。密钥固定用于 [DeepSeek 官方接口](https://api-docs.deepseek.com/zh-cn/) 的 `deepseek-flash`，优先于启动时配置。清除后恢复原模型。保存不会调用模型。

**天气。** 用户主动打开天气并指定城市后，服务端用 [Open-Meteo 地名查询](https://open-meteo.com/en/docs/geocoding-api) 首条匹配的经纬度查[当地预报](https://open-meteo.com/en/docs)，总超时 15 秒。核对当地日期、天气代码和温度等字段，在服务内存中保留最近 20 次查询。预报超过一小时或当地换日后须重新查询。穿衣推荐仅在按钮点击后调用模型，以预报编号取得三天的天气数据，排除地名和工作记录。两种模型请求均在完成后核对配置是否仍有效。

**个人日报整理。** 用户确认后才调用。未在设置中保存密钥时，服务端使用 `AI_URL`、`AI_MODEL` 和可选的 `AI_KEY`，接口路径以 `/chat/completions` 结尾。远程只用 HTTPS，本机可用 HTTP，禁重定向。提交所选范围的规则汇总，不带网站和凭据。自动更新合并 1 秒内的改动，模型超时 60 秒。空结果、截断、过长或资料变化时不采纳。

**通知。** 消息前缀为 `【AI夜校】`，全文不超过 2000 个 UTF-8 字节。无 `ROBOT_WEBHOOK` 时模拟。配置后只支持企业微信、飞书官方机器人端点，飞书可用 `FEISHU_SECRET`。确认后保存 sending 和 SHA-256 消息摘要，再请求渠道，超时 5 秒。preview 为模拟，sent 表示平台接收，failed 表示已知失败，unknown 表示送达待核实。同一天同渠道的相同正文已接收或正在发送时禁止重复。未知状态需人工核实、再次携带原回执编号确认。

## 6. 运行检查

启动后访问 `/api/day?day=2026-12-15` 查看日期结构，用 `/api/ai-report?day=2026-12-15` 核对所用文件和当日报告。确认从浏览器无法访问 `/.env` 与 `/.workshop/personal.sqlite`。开发和课堂使用临时数据与模拟渠道，按照[验收清单](./验收清单.md)复测。
