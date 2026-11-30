# 第四课 · 用 AI 控制浏览器

这节课用 WorkBuddy 带学员完成一次网页任务。先筛选活动、翻页和收集详情，再填写虚构资料、生成预览，把最后一步留给人确认。

- [打开 HTML 课件](./01-用AI控制浏览器.html)。用方向键翻页，按 `O` 打开目录，按 `N` 查看当前页的讲师提示，按 `F` 全屏。
- [打开青禾活动站](./课堂练习/index.html)。双击 HTML 可手动操作。跟做 WorkBuddy 部分时，用下方的本机网址。

## 课前准备

1. 在自己的电脑上安装并登录 [WorkBuddy 桌面客户端](https://www.workbuddy.cn/docs/workbuddy/FirstTask)。进入「设置 → 智能体 → 浏览器操控」，按提示安装并开启内置浏览器操控。在新任务里输入 `@`，候选中出现「浏览器操作」时可以选中。 [浏览器设置](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Right-Sidebar) · [任务输入框](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Task-Bar)
2. 打开终端或 PowerShell，进入本地的 `learn-04` 文件夹。已有 Python 3 时，运行对应命令并保持窗口打开。

   **Mac**

   ```sh
   python3 -m http.server 8765 --bind 127.0.0.1
   ```

   **Windows**

   ```powershell
   py -3 -m http.server 8765 --bind 127.0.0.1
   ```

3. 在同一台电脑上打开 [http://127.0.0.1:8765/课堂练习/](http://127.0.0.1:8765/课堂练习/)。看到「青禾活动站 · 活动目录」就可以开始。若看到目录列表或 404，检查启动目录是否为 `learn-04`。若端口被占用，换一个端口，同时更新浏览器网址与提示词。练习结束后在终端按 `Ctrl+C` 停止服务。

练习站使用虚构活动。报名草稿和模拟确认只在当前页面生效，刷新会清除状态。每位学员在自己的电脑启动即可访问相同的本机地址。

## 课堂安排（约 55 分钟）

| 用时 | 内容 | 现场验收 |
| --- | --- | --- |
| 10 分钟 | 对比问答与网页操作，启用浏览器操控 | WorkBuddy 能打开活动目录，并读出页面标题。 |
| 15 分钟 | 浏览器内筛选、翻页、读取详情 | “线上＋可报名”共 3 场、跨 2 页。核对末页的一条结果，逐条检查详情链接。 |
| 10 分钟 | 填写草稿并停在确认前 | 看到「报名预览 · 待确认」。核对活动、姓名、邮箱和人数，再由讲师手动点「确认模拟报名」。 |
| 15 分钟 | 学员独立改写指令 | 根据课件末页的线下活动条件完成筛选和草稿，把详情链接与预览交给同伴核对。 |
| 5 分钟 | 讨论各自工作里的一个网页任务 | 说清任务从哪里开始、交付什么、何时交还给人。 |

如果 WorkBuddy 访问不到本机站点，先在同机浏览器手动打开地址，检查终端和目录。若客户端能联网，可先做公开网页的只读练习。让 WorkBuddy 利用[官方右侧边栏说明](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Right-Sidebar)的页面目录跳到「浏览器」，找出内置浏览器的安装入口，再到「独立浏览器使用」核对扩展怎样显示已连接。报名练习可以先双击本地页面，手动走一遍流程。
