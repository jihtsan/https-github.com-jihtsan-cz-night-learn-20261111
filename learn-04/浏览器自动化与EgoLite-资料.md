# 浏览器自动化与 Ego Lite · 讲师资料

资料核对日期为 2026 年 12 月 2 日。

## 标准、协议和工具

- **WebDriver** 定义了程序如何远程控制浏览器，例如定位元素、点击和输入。第一版于 2018 年成为 W3C Recommendation。WebDriver 2 当前发布版为 2026 年 11 月 26 日的 Working Draft。 [WebDriver 2018](https://www.w3.org/TR/2018/REC-webdriver1-20180605/) · [WebDriver 2](https://www.w3.org/TR/webdriver2/)
- **WebDriver BiDi** 在发送命令的同时，允许程序订阅浏览器主动发出的事件，例如页面加载和下载开始。截至核对日，W3C 发布版仍为 Working Draft。 [WebDriver BiDi](https://www.w3.org/TR/webdriver-bidi/)
- **CDP** 是 Chromium 的 DevTools 调试与控制协议，提供检查页面内容等命令和事件。**Playwright** 提供可编程的浏览器操作工具与测试框架，支持 Chromium、Firefox 和 WebKit。**MCP** 定义应用如何把工具提供给模型，某个 MCP 工具可以封装浏览器操作。 [Chrome CDP](https://developer.chrome.com/docs/extensions/reference/api/debugger) · [Playwright](https://playwright.dev/docs/intro) · [MCP 工具规范](https://modelcontextprotocol.io/specification/latest/server/tools)

## Agent 怎样操作网页

讲解可以从固定脚本进入。脚本按预写步骤定位控件、操作网页并检查结果，Agent 则根据目标和每轮返回的页面状态选择动作。以观察台为例，先观察「课程统计」页签，选中它，再读取新页面的统计标题或结果行。遇到状态变化就重新观察。填写或下载任务可以用保存结果、实际文件或行数验收。 [Playwright 定位器](https://playwright.dev/docs/locators) · [Claude Computer Use 回路](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool)

结构化快照可以呈现控件角色、名称和部分状态，例如「页签 · 课程统计」。截图呈现像素和布局，适合检查图形或没有清楚标签的控件。模型解读、页面加载和多轮往返都会影响耗时，规则稳定的批量步骤适合交给脚本。 [Playwright 无障碍快照](https://playwright.dev/docs/aria-snapshots) · [Claude 工具组合](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-combinations)

## Ego Lite 的 Agent First 设计

Ego Lite 是基于 Chromium 的浏览器。项目资料展示了任务空间（Spaces）、可供 Agent 定位控件的语义快照，以及将任务空间交回给人操作的机制。按实际配置可复用处于授权范围内的既有登录状态。项目也说明，执行过程中读取的网页内容可能传给所选模型。 [Ego Lite 官网](https://lite.ego.app/) · [原生 API 参考](https://github.com/citrolabs/ego-lite/wiki/Ego-Native-API-Reference)

任务标签页有自己的工作区，人可以查看进度或接手。有清楚语义标签的页面可以把相关控件作为结构化信息交给模型。流程能否省时或减少模型调用，要看实际网站、任务和所用模型。 [Ego Lite 官网](https://lite.ego.app/) · [Ego Lite 快速开始](https://lite.ego.app/document/en/docs/quick-start)
