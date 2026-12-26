<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/cover-dark.svg" />
  <img src="docs/readme/cover.svg" alt="OneTree · 一棵树，让学习像树一样，自然生长。AI 个性化学习系统，包含 TypeScript 网关、FastAPI 内核和五层动效框架" width="100%" />
</picture></p>

<p align="center"><a href="https://innovationpuls-creator.github.io/onetree/">在线体验（演示数据）</a> · <a href="#界面">界面</a> · <a href="#快速开始">快速开始</a> · <a href="#架构">架构</a> · <a href="#实现要点">实现要点</a> · <a href="#性能与评测">性能与评测</a> · <a href="#文档">文档</a></p>

OneTree 是一个 AI 个性化学习系统。学生通过对话建立学习画像，系统据此生成课程路径，再逐节生成讲解、教学视频和交互动画；每章有测验，学完可以生成带引用的成长报告。管理端维护培养方案、账号和教材库。

前端用 React，AI 编排用 TypeScript（Hono、LangGraph.js、Pi），业务和数据用 FastAPI + PostgreSQL。几个值得看的点：

- **多智能体编排**：主管智能体按学生当前阶段分派任务，每个阶段能调用哪些工具由代码决定。
- **教材检索**：Agent 先做向量搜索，再按需逐级展开章节。150 条查询的 Hit@5 从 85.7% 提高到 93.3%，输入 token 减少 36%。
- **可恢复的长任务**：章节生成按步骤保存检查点，支持暂停、换页和断线续跑。
- **模型输出校验**：教材引用、报告里的数字都由后端代码核对，通过后才入库。
- **自研动效框架**：打断、反向和性能降级统一处理，换页时导航被挡住的时间从约 800 ms 降到 22 ms 以内。

## 界面

<table>
  <tr><td width="50%" valign="top"><img src="docs/readme/demos/login-mascot.gif" alt="登录页：AI 角色的眼睛跟随指针和输入，填写密码时遮眼，登录失败后露出难过的表情" width="100%" /><br />AI 角色的眼睛跟随指针和输入，填写密码时遮住，登录失败后换成难过的表情。</td>
      <td width="50%" valign="top"><img src="docs/readme/demos/morph-and-travel.gif" alt="AI 角色展开成对话框，框内是待确认的课程草稿；关闭后缩回原处，随后连续切换导航标签" width="100%" /><br />对话框从 AI 角色处展开，显示待确认的课程草稿，关闭后缩回原处。</td></tr>
  <tr><td width="50%" valign="top"><img src="docs/readme/demos/leaf-streaming.gif" alt="叶茂章节生成：讲解、视频、动画、排版四步完成，公式、代码和交互动画在原位置出现，随后逐步播放动画" width="100%" /><br />四个步骤完成后，讲解和交互动画出现在原来的位置。</td>
      <td width="50%" valign="top"><img src="docs/readme/demos/forest-submit.gif" alt="成林测验：写完第三题代码后滑动提交，轨道内显示批改和分析进度，结果面板从滑块处升起，显示 96 分和逐题得分" width="100%" /><br />滑动提交后，滑轨显示批改和分析进度，结果面板从滑块处升起。</td></tr>
</table>

### 学习流程

<table>
  <tr><td width="50%" valign="top"><img src="docs/readme/screens/sprout.webp" alt="萌芽：当前该做的一件事和前后步骤" width="100%" /><br /><strong>萌芽</strong> · 通过对话建立画像，首页显示当前要做的一步。</td>
      <td width="50%" valign="top"><img src="docs/readme/screens/branch.webp" alt="繁枝：按学年排列的课程路径" width="100%" /><br /><strong>繁枝</strong> · 确认课程草案后，按学年查看课程和解锁顺序。</td></tr>
  <tr><td width="50%" valign="top"><img src="docs/readme/screens/leaf.webp" alt="叶茂：公式、C 语言代码和可以逐步播放的交互动画，正停在第 4 步，24 比 16" width="100%" /><br /><strong>叶茂</strong> · 按小节阅读讲解，并用视频和交互动画辅助理解。</td>
      <td width="50%" valign="top"><img src="docs/readme/screens/forest.webp" alt="成林：三道题的章节测验，当前是代码题" width="100%" /><br /><strong>成林</strong> · 完成章节测验，通过后解锁下一章。</td></tr>
  <tr><td width="50%" valign="top"><img src="docs/readme/screens/canopy.webp" alt="成森：两章全部通过，成长环显示每章最高分" width="100%" /><br /><strong>成森</strong> · 成长环记录每章的最高分和通过情况。</td>
      <td width="50%" valign="top"><img src="docs/readme/screens/canopy-report.webp" alt="AI 成长报告：优势和待巩固内容，展开的依据列出对应测验的作答次数和分数" width="100%" /><br /><strong>成长报告</strong> · 每条判断都可以展开，查看引用的学习记录。</td></tr>
</table>

<sub>录屏和截图来自本机运行的生产构建，课程内容和分数是合成的演示数据。录制章节生成时，浏览器基础字号设为 15 px。</sub>

<details>
<summary>更多界面：产品首页、模型配置、用量统计、教材库</summary>

![产品首页：未登录时看到的介绍](docs/readme/screens/landing.webp)

| 按场景选择模型 | 用量与费用估算 |
| :---: | :---: |
| ![模型配置页：主力模型、视觉模型、思考深度和按场景配置](docs/readme/screens/models.webp) | ![用量统计页：调用次数、成功率、Token 和估算费用](docs/readme/screens/usage.webp) |

![管理端教材库：教材列表、解析状态和发布操作](docs/readme/screens/admin-kb.webp)

</details>

## 快速开始

环境要求：Node.js 22.19+、Python 3.11+、[uv](https://docs.astral.sh/uv/getting-started/installation/)、PostgreSQL 18。

**1. 安装依赖并建库**（以 macOS 为例，Node.js 需另行安装）

```bash
brew install uv postgresql@18 && brew services start postgresql@18
git clone https://github.com/innovationpuls-creator/onetree.git && cd onetree
psql postgres -c "CREATE USER mutiagent WITH PASSWORD 'mutiagent'" -c "CREATE DATABASE mutiagent OWNER mutiagent"
```

**2. 在三个终端里分别启动**

```bash
# 后端 http://127.0.0.1:8000
cd backend && uv sync && uv run alembic upgrade head && uv run uvicorn app.main:app --reload --port 8000
```

```bash
# AI 网关 http://127.0.0.1:8100
cd ai-gateway && npm ci && cp -n .env.example .env; npm run dev
```

```bash
# 前端 http://127.0.0.1:5173
cd frontend && npm ci && npm run dev
```

**3. 登录并配置模型**

演示账号是 `demo@mutiagent.local` / `demo123456`，后端首次启动时创建，仅供本地使用。项目没有全局模型密钥，登录后在“模型配置”页添加自己的服务商和模型，AI 功能才可用。

整理教材时还要启动 worker：在 `backend/` 运行 `uv run python -m app.workers`。服务器部署见 [Docker 生产部署指南](docs/deployment/docker-production.md)。

<details>
<summary>环境变量</summary>

按上面的方式建库时，后端可以直接用开发默认值。需要修改时新建 `backend/.env`：

| 变量 | 说明 |
| :--- | :--- |
| `DATABASE_URL` | 默认 `postgresql://mutiagent:mutiagent@localhost:5432/mutiagent` |
| `JWT_SECRET` | 必须与网关一致 |
| `INTERNAL_API_TOKEN` | 必须与网关一致 |
| `AI_GATEWAY_URL` | 默认 `http://127.0.0.1:8100` |
| `MODEL_SECRET_ENCRYPTION_KEY` | 加密用户的模型凭据；开发环境有默认值，生产环境必填 |
| `EMBEDDING_BASE_URL` | 可选。提供 OpenAI 兼容 `/v1/embeddings` 的向量服务地址（不含 `/v1`）；不配置时教材小节检索只用全文检索 |
| `EMBEDDING_MODEL_ID` | 配置了 `EMBEDDING_BASE_URL` 时必填；更换模型时改用新的值，索引会重新生成向量 |
| `EMBEDDING_DIMENSIONS` | 可选，向量维度，默认 `1024`。改维度时必须同时换一个新的 `EMBEDDING_MODEL_ID`，否则已有向量不会重新生成，向量检索一直用不上 |
| `EMBEDDING_QUERY_PREFIX` / `EMBEDDING_PASSAGE_PREFIX` | 可选，模型要求的查询前缀和正文前缀；查询前缀中的 `\n` 表示换行 |

向量搜索还需要数据库启用 pgvector 扩展，见[数据库表结构](docs/database/数据库表结构.md)。后端和 worker 使用同一组 `EMBEDDING_*`。

网关变量见 [`ai-gateway/.env.example`](ai-gateway/.env.example)，其中 `WEB_SEARCH_*` 可选，用于知识库搜书和视频检索。

</details>

<details>
<summary>常见问题</summary>

| 现象 | 处理 |
| :--- | :--- |
| 接口因缺列返回 500 | 在 `backend/` 运行 `uv run alembic upgrade head`，拉取新代码后也要运行 |
| 提示尚未配置可用的个人模型 | 在“模型配置”页添加服务商，并选好主力模型 |
| 网关与后端互相返回 401 或 403 | 检查两边的 `JWT_SECRET` 和 `INTERNAL_API_TOKEN` 是否一致 |
| 小节显示暂无视频 | 视频检索依赖外部搜索，未配置时会跳过，不影响讲解和动画 |

</details>

<details>
<summary>提交前检查</summary>

后端测试需要连接独立的 PostgreSQL 测试库：设置 `TEST_DATABASE_URL`，或将 `DATABASE_URL` 指向以 `_test` 结尾的数据库。

```bash
(cd backend && uv run ruff check app tests && uv run pytest -q)
(cd ai-gateway && npm run typecheck && npm test)
(cd frontend && npx biome check . && npm test && npm run build)
```

</details>

## 架构

<img src="docs/readme/architecture.svg" alt="系统拓扑：浏览器经 Nginx 按路径分流到 ai-gateway 和 backend，/internal 对外返回 404；网关、后端和知识库 worker 用 X-Internal-Token 互认；网关调用用户配置的模型服务商，后端与 worker 读写 PostgreSQL；三端测试共用 20 份 SSE 样例（18 份录制、2 份手写）和 5 份内部接口契约" width="100%" />

| 目录 | 职责 | 技术栈 |
| :--- | :--- | :--- |
| [`frontend/`](frontend/) | 学生端、管理端、动效框架 | React 18、TypeScript、Vite 6、Framer Motion 12 |
| [`ai-gateway/`](ai-gateway/) | 智能体编排、模型路由、SSE 流式输出 | Node.js 22、Hono、LangGraph.js、Pi |
| [`backend/`](backend/) | 认证、权限、校验、持久化、教材 worker | Python 3.11+、FastAPI、SQLModel、Alembic、PostgreSQL 18 |
| [`contracts/`](contracts/sse/README.md) | 三端测试共用的 SSE 和内部接口样例 | JSON、JSONL |
| [`deploy/`](deploy/) | 部署、备份、恢复、回滚 | Docker Compose、Nginx |

网关不连数据库。它需要的上下文通过 `/internal` 接口向后端取，生成结果也交给后端校验入库。`/internal` 只在容器网络内可用，Nginx 对外返回 404。

**为什么把 AI 编排单独拆成 TypeScript 服务？** LangGraph.js 的并行子图，以及 Pi 的多厂商流式调用和工具参数修正，都可以直接用。代价是多维护一个进程，多一层内部请求。取舍过程见[设计文档](docs/backend/ts-pi-agent-redesign.md)。

## 实现要点

### 多智能体编排

[对话图](ai-gateway/src/chat/graph.ts)由主管智能体和画像、路径、大纲、资源等专职智能体组成。主管智能体能用哪些工具，由[一个纯函数](ai-gateway/src/chat/supervisor.ts)根据学生状态算出来：没有完整画像时，只能委派画像智能体；有了学习路径，才能生成大纲；有了大纲，才能生成章节资源。这样，流程顺序不依赖模型是否遵守提示词。

图本身不保存检查点，每轮对话都从数据库重建上下文，网关重启不影响已保存的会话。

### 教材检索

课程必须引用教材里真实存在的小节。最初的做法是让 Agent 列出教材、翻看整本目录，有两个问题：英文标题和中文提问对不上时容易漏，整本目录也会一直占着上下文。

现在 Agent 有[五个只读工具](ai-gateway/src/chat/textbookNavigation.ts)，提示词要求默认先搜索：

- `search_sections`：按语义搜索所有已发布教材的小节。
- `list_textbooks` → `open_textbook` → `open_chapter` → `read_section`：搜索结果不合适时，从教材、章、节到正文逐级展开，只加载需要的部分。

教材发布后，worker 为正文生成向量并写入 pgvector。没有配置嵌入服务，或者服务不可用时，[搜索](backend/app/services/section_search_service.py)退回 PostgreSQL 全文检索，功能不中断。生产配置已包含嵌入服务，默认关闭，开启方法见[部署文档](docs/deployment/docker-production.md#14-教材向量搜索)。效果对比见[教材检索评测](#教材检索评测)。

### 模型输出校验

提示词只能降低出错的概率，所以关键约束都放在后端代码里，不合格的输出会退回给模型修改：

- 教材课必须引用有效的教材和小节，AI 编写的课不能带教材引用（[`source_mode.py`](backend/app/orchestration/source_mode.py)）。
- 代码题必须对应讲过代码的小节（[`quiz.py`](backend/app/orchestration/agents/quiz.py)）。
- 成长报告的引用要能对上学习记录，正文也不能出现证据里没有的数字：

```python
def _validate_numbers(report: ReportNarrative, facts: str) -> None:
    """Reject new numeric literals; relationships still require cited evidence."""
    pattern = r"\d+(?:\.\d+)?"
    allowed = set(re.findall(pattern, facts))
    prose = [report.overview]
    for item in [*report.strengths, *report.improvements]:
        prose.extend([item.title, item.body])
    unsupported = set(re.findall(pattern, " ".join(prose))) - allowed
    if unsupported:
        raise ValueError(f"事实分析出现无来源数值：{sorted(unsupported)}")
```

<sub><a href="backend/app/services/growth_report_service.py#L58-L67"><code>growth_report_service.py</code></a>。这项检查只识别没有来源的数字，不判断数字之间的关系。</sub>

### 长任务与恢复

**章节生成**：每个小节[先写讲解，再并行找视频和做动画，最后排版](ai-gateway/src/chat/resourceAgent.ts)。每个阶段单独保存检查点，中断后跳过已完成的部分；视频和动画互不影响，找不到视频时照常产出动画。前端把[生成状态](frontend/src/lib/ai-action/)放在 React 之外，组件用 `useSyncExternalStore` 订阅，所以切换页面不会中断生成。

**教材整理**：[worker](backend/app/workers/knowledge_base_worker.py) 用 `SELECT ... FOR UPDATE SKIP LOCKED` 从 PostgreSQL 领取任务，执行时靠心跳续租。worker 崩溃后租约过期，任务可以被重新领取，不需要额外的消息队列。

**测验提交**：[草稿](frontend/src/lib/quizDraft/store.ts)保存在 IndexedDB，刷新后可以恢复。交卷请求带有客户端生成的 UUID，[后端](backend/app/services/forest_submission_service.py)用它推导出固定的作答 ID。断网重试时直接返回已有结果，不会重复批改。

> [!NOTE]
> 同一章的生成互斥用的是[进程内租约](backend/app/services/course_generation_status_service.py)，因此后端目前只能单进程部署。要扩成多进程，需要先把租约移到共享存储。

### 动效框架

<img src="docs/readme/motion-architecture.svg" alt="动效与 AI 动作框架的分层：页面只写意图，向下依赖 L1 和 L3；L1 叠在 L0 统一 SSE 之上；L2 只读 L1、驱动 L3；L3 不含业务逻辑；L5 横跨各层做实测和架构检查" width="100%" />

如果每个页面各自用 `useState` 和 Framer Motion 写动画，中途打断、反向播放、减少动效和性能降级就要反复处理。这里把它们收进一套框架，页面只声明意图。例如测验结果面板，只需要给出从哪里展开：

```tsx
<Surface
	open={isOpen}
	origin={origin}
	label="测验结果"
	scrimClassName="forest-overlay-backdrop"
	className="forest-overlay-panel"
>
```

<sub><a href="frontend/src/components/forest/ForestQuizOverlay.tsx#L80-L86"><code>ForestQuizOverlay.tsx</code></a></sub>

- **容器变形**：[关键帧](frontend/src/lib/motion/containerMorph.ts)只包含 `transform` 和 `opacity`，由合成器线程执行，主线程忙时也不容易掉帧。关闭到一半可以从当前位置重新展开。
- **换页**：[只给旧页面做快照](frontend/src/lib/motion/viewTravel.ts)，快照不接收指针事件，新页面不用等动画结束就能操作。
- **降级**：[运行时](frontend/src/lib/motion/environment.ts)统计长帧，超过阈值就降低动效档位，同时遵循系统的 `prefers-reduced-motion`。
- **约束**：[架构测试](frontend/src/lib/motion/__arch__/)检查各层依赖方向，并禁止在框架外直接写动效时长。代价是新增动效必须先进框架。

图中层号沿用[设计文档](docs/ui-design/12-动效与AI动作框架.md)，其中没有 L4。

### 契约测试

三个服务用两种语言编写，字段容易各改各的。所以前端、网关和后端的测试读取 [`contracts/`](contracts/sse/README.md) 里的同一批样例，任何一端改了字段，其他端的测试就会失败。前端的接口类型由后端的 OpenAPI 生成，CI 会检查两者是否一致。

### 模型配置

模型由用户自带（BYOK），可以按[使用场景](ai-gateway/src/models/types.ts)分别设置主力和备用模型，支持 OAuth 订阅和 OpenAI 兼容接口。凭据[加密](backend/app/core/crypto.py)后存库。

## 性能与评测

<img src="docs/readme/benchmarks.svg" alt="优化前后的实测对比，后端四项、前端四项，每行以优化前为满格；数值见下面的表格" width="100%" />

### 教材检索评测

| 指标 | 改前：浏览目录 | 改后：先搜索，再展开 |
| :--- | ---: | ---: |
| Hit@5 | 85.7% | **93.3%** |
| Hit@1 | 69.0% | **85.7%** |
| 平均输入 token | 6,208 | **3,990** |
| 平均工具调用 | 2.5 次 | **1.4 次** |
| 耗时中位数 | 9.7 秒 | **6.3 秒** |
| 无答案时正确返回空结果 | 21/30 | 21/30 |

<sub>Hit@k 指前 k 个结果里至少有一个正确小节。</sub>

无答案查询的表现没有改善，Agent 有时仍会返回不相关的小节。这里只测了单次查找，没有覆盖完整的选课流程。这组成绩需要开启向量搜索，只用全文检索时没有测过，预计会更低。

上面的语料只有 2 本英文教材。为了看教材变多后搜索还准不准，又加入 48 本其他学科的公开教材，重放 Agent 当时写的第一条搜索词：

| 已发布教材 | 2 本 | 10 本 | 25 本 | 50 本 |
| :--- | ---: | ---: | ---: | ---: |
| Agent 的搜索词 Hit@5 | 96.7% | 96.7% | 96.0% | **95.0%** |
| 中文原句直接搜索 Hit@5 | 86.7% | 83.3% | 78.0% | 76.0% |
| 数据库搜索耗时中位数 | 8 ms | 59 ms | 99 ms | 203 ms |

教材增加到 50 本，用 Agent 的搜索词几乎不受影响，直接搜中文原句则明显变差，所以由 Agent 先把问题改写成搜索词是有必要的。耗时随教材数量增长，因为向量列还没有建近似索引，每次都要全表扫描。这组只测搜索，不是 Agent 的最终命中率；同学科教材变多的情况也没有测（[方法和书单](backend/benchmarks/section_retrieval/results/scale-50-books.md)）。

<details>
<summary>评测方法</summary>

- **数据集**：165 条查询，150 条有答案、15 条无答案；两本教材共 339 个小节。两种做法各跑 2 遍，共 660 次，Hit@k 只统计有答案的查询，取两遍平均（Hit@5 为 128.5 → 140 条）。
- **置信区间**：Hit@5 提高 7.7 个百分点（95% 区间 +1.7 至 +14.0），Hit@1 提高 16.7 个百分点（+9.0 至 +24.3）。逐条比较，22 条变好，9 条变差。
- **标注**：由 AI 起草，人工抽查 12 条。查询、标注和判定规则都在运行前提交。
- **局限**：开发时调整搜索也用过这两本教材，所以查询是新的，语料不是。
- **环境**：2026-12-26，`gpt-6-luna`（medium），嵌入模型为本机运行的 Qwen3-Embedding-0.6B。换模型后结果可能不同。

脚本和原始日志见[评测说明](backend/benchmarks/section_retrieval/README.md)。

</details>

### 前后端性能

| 场景 | 改前 | 改后 | 做法 |
| :--- | ---: | ---: | :--- |
| 检查 1,000 个已通过章节 | 783.5 ms | **10.3 ms** | 1,000 条 SQL 合并成 1 条 |
| 100 MiB 上传写盘受阻时的健康检查 | 1,040 ms | **35 ms** | 写盘移到工作线程，不阻塞事件循环 |
| 换标签时导航被挡住 | 755–830 ms | **5–22 ms** | 标签间切换不再创建快照 |
| 知识库 Agent 累计占用数据库连接（5 批，每批 10 个请求） | 5,199 ms | **759 ms** | 联网搜索前先关闭数据库会话 |

<details>
<summary>后端完整数据</summary>

| 场景 | 改前 | 改后 |
| :--- | ---: | ---: |
| 35 个请求等待模型或搜索时占用的连接 | — | 0 |
| 知识库 Agent 累计占用连接（5 批，每批 10 个请求） | 5,199 ms | 759 ms（−85.4%） |
| 检查 1,000 个已通过章节 | 783.5 ms，1,000 条 SQL | 10.3 ms，1 条 SQL |
| 切分 6,400 个教材小节 | 874.0 ms | 74.8 ms |
| 100 MiB 上传写盘受阻时，健康检查返回 | 1,040 ms | 35 ms |

测试环境为本机 macOS arm64 和 PostgreSQL 18，使用合成数据。

- 知识库 Agent 用 50 ms 的假搜索。优化的是连接占用，单次请求延迟没有改善（156 → 161 ms）。
- 1,000 章一项带分析器测量。
- 上传一项是人为阻塞写盘的对照实验，从上传开始计时，含 30 ms 心跳观察，不代表磁盘速度。

方法见[性能记录](docs/backend/backend-performance-profile.md)。

</details>

<details>
<summary>前端完整数据</summary>

| 指标 | 改前 | 改后 |
| :--- | ---: | ---: |
| 换标签时导航被挡住（1 倍速） | 755–830 ms | 5–22 ms |
| 换标签后新页面可点（1 倍速） | 755–830 ms | 106–154 ms |
| 关闭 AI 对话框后导航可点（1 倍速） | 581 ms | 22 ms |
| 测验结果升起的 p95 帧间隔（降速 6 倍） | — | 18.5 ms |
| 静止 5 秒内的 rAF 次数 | 302–304 | 0 |
| 动效架构测试的豁免文件 | 36 个 | 0 个 |
| 首屏 JS（gzip） | 约 130 KB | 约 121 KB |
| axe WCAG 2 A/AA 违规（已测状态） | — | 0 |

测试环境为 Chromium、生产构建和固定数据，Safari 和 Firefox 没有实测。

- 降速 6 倍时，40 事件/秒的流式回放 p95 为 33.3 ms。
- 未达标：测验结果升起时，新增合成层的中位数是 9，上限为 8。

记录见[动效框架第 15 节](docs/ui-design/12-动效与AI动作框架.md)和 [`e2e/motion/*.json`](frontend/e2e/motion/)。

</details>

<details>
<summary>七个专业的端到端走查</summary>

用新账号从建立画像走到第一章测验，主要检查没有教材的专业能否正常生成，以及判分能否识别套话。

| 专业 | 路径来源 | 第一章讲解 | 测验 |
| :--- | :--- | :--- | :--- |
| 临床医学 | AI 编写 | 4/4 节，96 秒 | 套话 0–5 分，认真作答 96 分 |
| 法学 | AI 编写 | 4/4 节，87 秒 | 套话 0–5 分 |
| 会计 | AI 编写 | 2/2 节，42 秒 | 套话 0–5 分 |
| 历史学 | AI 编写 | 5/5 节，115 秒 | 套话 0–5 分 |
| 护理学 | AI 编写 | 3/3 节，84 秒 | 套话 0 分 |
| 计算机 | 7 门用教材，1 门 AI 编写 | 3/3 节，83 秒 | 含 C 语言代码题 |
| 经济学 | 6 门课，来源未记录 | 4/4 节 | 认真作答 100 分 |

模型为 `claude-sonnet-5-5`。前六个账号由脚本按页面的请求顺序调用接口，经济学在浏览器里操作。每个账号只走第一门课的第一章，讲解的专业准确性没有请专业人士核对。完整记录见[走查结果](docs/testing/多专业新用户真实走查-结果-2026-12-22.md)。

</details>

### 测试

| 范围 | 数量 |
| :--- | :--- |
| 后端 pytest | 813 项 |
| 前端 Vitest | 967 项 |
| 网关 Vitest | 319 项 |
| Playwright | 功能 75 项，动效 44 项 |

[CI](.github/workflows/production.yml) 运行前三组测试，检查数据库迁移和部署脚本，并启动整套容器做冒烟测试。

<sub>2026-12-26 统计。CI 中网关跳过 1 项，该项在本机通过；Playwright 只统计了数量，这次没有重跑。</sub>

## 文档

| 主题 | 文档 |
| :--- | :--- |
| 产品 | [产品说明](PRODUCT.md) · [项目概览](docs/project-overview.md) |
| AI 与后端 | [Agent 逻辑](docs/backend/agent逻辑.md) · [后端技术栈](docs/backend/backend-tech-stack.md) · [TS/Pi 重构设计](docs/backend/ts-pi-agent-redesign.md) · [性能记录](docs/backend/backend-performance-profile.md) |
| 接口与数据 | [业务接口](docs/api-specs/API-业务接口.md) · [成长报告接口](docs/api-specs/API-成长报告.md) · [认证接口](docs/api-specs/API-认证接口.md) · [表结构](docs/database/数据库表结构.md) |
| 前端设计 | [动效与 AI 动作框架](docs/ui-design/12-动效与AI动作框架.md) · [验收标准](docs/ui-design/13-动效与AI动作框架验收标准.md) · [首页与登录页](docs/ui-design/14-首页Hero与登录页.md) · [颜色系统](docs/ui-design/01-颜色系统.md) |
| 验证 | [多专业走查](docs/testing/多专业新用户真实走查-结果-2026-12-22.md) · [叶茂走查](docs/testing/叶茂生成真实走查-结果-2026-12-14.md) · [学生关键流程验收](docs/process/12-学生关键流程验收.md) |
