# Backend AGENTS.md

FastAPI + SQLModel + PostgreSQL 18。这里不调用模型，也没有 LangGraph 或 LangChain；要改提示词、Agent 或工具，去 `ai-gateway/`。

## 数据库会话

- 同步的数据库路由写成 `def`，不写 `async def`，否则会阻塞事件循环。
- 异步代码里用 `database.run_db`，它在线程里创建、使用并关闭一个短 Session。Session 不跨线程传递。
- **等待模型、网关或联网搜索时不占数据库连接**：先用短事务读完，关闭 Session，等结果回来再用新事务写入。

## 校验

- 模型的输出不可信。教材引用、课程来源、报告里的数字等，都要在这里用代码核对，通过后才入库；不能只靠提示词约束。
- 课程分“用教材”和“AI 编写”两种来源，规则集中在 `app/orchestration/source_mode.py`，不要在别处另写判断。

## 表结构

- 改 `app/models.py` 时，同时新增 `migrations/versions/` 下的 Alembic 迁移。生产环境只认迁移，启动时版本不是最新就会拒绝运行。
- 开发库由 `init_db` 和 `app/schema_upgrades.py` 升级，它们不能代替迁移。
- 已经合并的迁移不再修改，用新的迁移修正。

## 测试

- 测试连接 `DATABASE_URL`（默认本机的 `mutiagent` 库），每个用例使用独立的 `test_*` schema，写法见 `tests/postgres.py`。不要改用 SQLite，也不要直接写 `public`。
- **不要对同一个数据库同时跑两个 pytest**：每次开始和结束时都会清掉所有 `test_*` schema，会互相破坏。
- 测试里用假的网关和嵌入服务，不请求真实模型。

## 其他

- 教材整理和搜索索引由独立进程 `python -m app.workers` 执行，靠数据库任务的租约和心跳恢复，不要放进请求里做。
- 改完 Python 后运行 `uv run ruff check --fix app tests` 和 `uv run ruff format app tests`。
