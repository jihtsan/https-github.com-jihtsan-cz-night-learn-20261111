# 第六课 · AI Report 个人工作台

打开 [AI Report 项目](./AI%20Report/README.md)。只要这一份目录，就有前端、数据库版、测试、设计图和课堂资料。

| 你想做什么 | 从这里开始 |
| --- | --- |
| 直接用成品 | 双击 `AI Report/web/index.html`。需要数据库时，在 `AI Report` 中运行 `node server.mjs --open` |
| 让 WorkBuddy 从需求生成 | [复制一段提示词](./AI%20Report/Document/从零生成.md)，用 [AGENTS.md](./AI%20Report/AGENTS.md) 作为入口 |
| 讲清什么时候需要后端和数据库 | [关了网页，谁还在工作？](./AI%20Report/Document/什么时候需要后端和数据库.md) · [离线投屏判断题](./AI%20Report/Document/课堂判断题.html) |
| 讲课或练习 | [讲师手册](./AI%20Report/Document/讲师手册.md) · [学员任务书](./AI%20Report/Document/课堂任务书.md) |
| 接入外部 AI 日报 | [查看表名、写入规则和 SQL](./AI%20Report/Document/AI日报写入说明.md) |

**从旧版升级时**，启动命令的执行目录改为 `learn-06/AI Report`。如果此前用过 `learn-06/.workshop/personal.sqlite` 且项目内还没有数据库，新版会继续使用旧文件。启动后在「AI 日报 → 数据源」核对路径。原有 `.env` 如需继续使用，请从项目目录显式指定 `node --env-file=../.env server.mjs --open`。给学员分发时请用干净的项目包，排除个人数据库和配置。
