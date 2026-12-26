# AGENTS.md

OneTree 是全栈单体仓库。`frontend/`、`ai-gateway/`、`backend/` 各有自己的 `AGENTS.md`，修改哪个目录，先读那里的规则。

## 三个服务怎么分工

- **模型调用、提示词和 Agent 编排只在 `ai-gateway/`**（TypeScript）。`backend/app/orchestration/` 只剩契约和校验工具，不调用模型。
- **数据库只由 `backend/` 读写**（Python），认证、权限和模型输出的最终校验也在这里。网关通过 `/internal/*` 读写数据。
- 浏览器的一部分 `/api/*` 请求直接到网关，其余到后端。新增或改动网关的公开路由时，要同时改 `frontend/vite.config.ts` 的代理和 `deploy/nginx/conf.d/` 里的两份模板，否则开发或生产环境会有一边 404。
- 跨服务的字段和 SSE 帧以 `contracts/` 为准，三个服务的测试共用这些文件。改动时先读 [`contracts/internal/README.md`](contracts/internal/README.md) 和 [`contracts/sse/README.md`](contracts/sse/README.md)；标为真实输出的帧用里面的命令重新生成，不手改。

## 工作规则

- 写代码前先了解当前模块、已有依赖和现有实现。已有的函数、类和 API 能合理满足目标时优先复用。
- 方案按项目目标和指标优先级选择，不以改动最小为目标。现有代码因兼容、重复或层层适配成为负担时，考虑重构或重写，不继续堆补丁。
- 不为单个问题、样例或测试结果专门优化 Prompt、代码或参数。修改要针对通用原因，避免当前案例变好而整体变差。
- 性能结论必须有 benchmark、profiling 或压测数据。
- 代码和文档冲突时，以当前代码、测试和配置为准，并在同一次改动里修正文档。

## 检查命令

只跑改动涉及的服务；改了契约或接口，相关服务都要跑。这些命令与 CI（`.github/workflows/production.yml`）一致。

```bash
# 后端（需要 PostgreSQL 18 和 pgvector；第一次先运行 uv sync --extra test）
cd backend && uv run ruff check app tests && uv run ruff format --check app tests && uv run pytest -q

# 网关
cd ai-gateway && npm run typecheck && npm run lint && npm test

# 前端
cd frontend && npx biome check . && npm test && npm run build
```

- 改了后端的请求或响应模型：在 `frontend/` 运行 `npm run gen:api`，并提交生成的 `openapi.json` 和 `src/types/api.ts`。CI 会检查两者是否最新。
- 改了学生或管理端的操作流程：再跑 `cd frontend && npm run e2e`。CI 不跑这一项。

## 本地运行

```bash
cd backend && uv run uvicorn app.main:app --reload --port 8000
cd ai-gateway && npm run dev
cd frontend && npm run dev
```

整理教材或建立搜索索引时，另开终端在 `backend/` 运行 `uv run python -m app.workers`。生产部署见 [`docs/deployment/docker-production.md`](docs/deployment/docker-production.md)，不要用开发服务器代替。

## 按需查阅

| 要了解 | 看这里 |
| --- | --- |
| 产品目标、用户和术语 | [`PRODUCT.md`](PRODUCT.md) |
| 模块关系 | [`docs/project-overview.md`](docs/project-overview.md) |
| 后端架构和 API 分组 | [`docs/backend/backend-tech-stack.md`](docs/backend/backend-tech-stack.md) |
| 各 Agent 的执行过程 | [`docs/backend/agent逻辑.md`](docs/backend/agent逻辑.md) |
| 数据库字段 | `backend/app/models.py`，说明见 [`docs/database/数据库表结构.md`](docs/database/数据库表结构.md) |

## Git

提交信息格式：`<type>: <描述>`，type 取 `feat`、`fix`、`refactor`、`docs`、`test`、`chore`、`perf`、`ci`。
