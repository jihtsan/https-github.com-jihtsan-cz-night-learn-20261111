# 第四课 · 用 AI 控制浏览器

同一个活动站，做三次实操。先用 WorkBuddy 控制 Chrome 查资料和填表，再自己写一个导出插件，最后把点插件的步骤交给 AI，试跑一次本地定时任务。

- [HTML 课件](./01-用AI控制浏览器.html)可离线打开。方向键翻页，`O` 打开目录，`N` 查看讲师提示，`F` 全屏。
- [青禾活动站](./课堂练习/index.html)提供虚构活动和报名表单。双击 HTML 可手动浏览，安装插件和使用 WorkBuddy 时请打开下方的本机网址。
- 导出插件源码包含 [manifest.json](./export-activities-extension/manifest.json) 和 [content.js](./export-activities-extension/content.js)。

## 课前准备

1. 下载仓库完整文件。在终端或 PowerShell 中进入本地的 `learn-04` 目录，用 Python 3 启动练习站，保持终端窗口打开。

   **Mac**

   ```sh
   python3 -m http.server 8765 --bind 127.0.0.1
   ```

   **Windows**

   ```powershell
   py -3 -m http.server 8765 --bind 127.0.0.1
   ```

2. 用 Chrome 打开 [http://127.0.0.1:8765/课堂练习/](http://127.0.0.1:8765/课堂练习/)，确认能看到「青禾活动站 · 活动目录」。看到目录列表或 404 时，检查终端当前目录。插件限定在这个地址和端口，若更换端口，需同步改 `manifest.json`、浏览器网址和提示词。练习结束可在终端按 `Ctrl+C` 停止服务。
3. 安装并登录 WorkBuddy 桌面客户端。在「设置 → 智能体 → 浏览器操控」里安装 Chrome 对应的 WorkBuddy 扩展，然后在 Chrome 扩展菜单核对「已连接」。三段演示均使用同一个 Chrome 个人资料。 [WorkBuddy 客户端入门](https://www.workbuddy.cn/docs/workbuddy/FirstTask) · [独立浏览器操控](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Right-Sidebar)

## 一 · 用 AI 操作 Chrome（约 15 分钟）

- **查资料。** 粘贴课件里的调研指令，让 WorkBuddy 筛选「线上」「可报名」，翻完结果页并打开活动详情。课堂样例有 3 场、2 页。检查结果表的详情链接是否能打开，末页有没有漏项。
- **填资料。** 再用另一条指令填写「网页资料整理入门」的虚构报名资料，停在「报名预览 · 待确认」。对照姓名、邮箱和人数，讲师可手动点一次「确认模拟报名」。确认只在本页演练，刷新会清除状态。
- 浏览器操作能涉及点击、输入、滚动和切换页面。实际使用时，先说清网址、允许的动作、要交付的结果和停止位置。正式提交、付款或需要登录验证时，由人接手。

**另一个工具示例 · DeepSeek Harness。** 按社区项目的文档搭配 dsh Browser Control，启动 DSH，在 Chrome 扩展侧栏确认已连接。用课件的 DSH 指令打开同一个活动目录，点击「网页资料整理入门」的详情，核对开始时间和参加要求。 [DeepSeek Harness 项目](https://github.com/deepseek-ai/deepseek-harness) · [社区扩展安装与连接](https://github.com/omdsh-dev/dsh-browser/blob/main/README.zh.md)

## 二 · 写一个 Chrome 数据导出插件（约 20 分钟）

1. 从空文件夹开始，把课件的「编写插件」指令交给写代码的 AI，完成 `manifest.json` 和 `content.js`。也可直接加载本仓库中的 `learn-04/export-activities-extension` 作参考。
2. `manifest.json` 声明扩展名称、版本及生效地址。匹配规则中的百分号编码代表 `/课堂练习/`。Chrome 打开符合规则的网页时，会运行 `content.js`。脚本给活动列表加按钮，点击时读取页面上当前这批条目，生成 CSV 并发起下载。 [Chrome 内容脚本文档](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) · [地址匹配规则](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns)
3. 在 Chrome 地址栏输入 `chrome://extensions`，开启「开发者模式」，点「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。回到练习站刷新，再应用筛选，点击「导出本页 CSV」。改过文件后，在扩展页面点扩展的重新加载，再刷新练习站。 [Chrome 本地加载教程](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
4. 到 Chrome 下载记录打开 CSV，核对活动名称、活动形式、报名状态和详情链接。「线上」「可报名」第 1 页导出 2 条，第 2 页导出 1 条，表头另计。切换到无结果的筛选会提示 0 条。插件的读取范围是目录当前页显示的条目。

## 三 · 让 AI 点插件，再设本地定时任务（约 15 分钟）

**先做一轮。** 用课件的「让 AI 导出本页」指令。WorkBuddy 在连好的 Chrome 中打开活动站，应用筛选，再点网页中的「导出本页 CSV」。按钮由导出插件加到网页里，人和 AI 都可以点。核对页面显示的条数、文件名和 Chrome 下载记录里的新文件。页面提示「已发起下载」时，还要打开实际 CSV 查验一次。

**再设频率。** 在 WorkBuddy 左侧打开「定时任务」，点「新建」，用同一条导出指令创建本地任务。示例名称「青禾活动导出」，重复「每天」，按本机时区设 09:00，权限先用默认。保存后先点任务卡片的「立即运行」，比较运行记录和 Chrome 新下载的文件。需要验证到点触发时，可设「单次」并选一个临近时间，观察是否产生一条新记录和新文件。练完可暂停任务。 [WorkBuddy 定时任务文档](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Automation-Guide)

运行时保持电脑在线且唤醒、WorkBuddy 登录、Chrome 的对应个人资料和本机练习站可用。若出现保存对话框，先核对课程用 Chrome 的下载设置和默认目录。任务停在待确认或报错时，先看运行记录、浏览器是否连接和页面是否还在。 [Chrome 下载设置](https://support.google.com/chrome/answer/95759?hl=zh-Hans)

## 课堂练习（约 10 分钟）

改用「线下」「可报名」，让 AI 导出第 2 页。先在 Chrome 亲手翻到该页核对，再检查 AI 触发生成的 CSV。若要修改插件，可先换按钮文案，然后同步更新 AI 指令，重新加载扩展并复测。
