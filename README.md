<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/cover-dark.svg" />
  <img src="docs/readme/cover.svg" alt="OneTree · 一棵树，让学习像树一样，自然生长。AI 个性化学习系统，包含 TypeScript 网关、FastAPI 内核和五层动效框架" width="100%" />
</picture></p>

<p align="center"><a href="https://innovationpuls-creator.github.io/onetree/">在线体验（演示数据）</a> · <a href="#动态交互演示">动态交互演示</a> · <a href="#前端交互工程">前端交互工程</a> · <a href="#后端与-ai-架构">后端与 AI 架构</a> · <a href="#工程成绩单">工程成绩单</a> · <a href="#快速开始">快速开始</a></p>

OneTree 是一个 AI 个性化学习系统。学生说明目标后，可以按生成的课程路径学习、做测验，并查看成长报告；管理员负责维护培养方案、账号和教材。

系统由 React 前端、TypeScript AI 网关和 FastAPI 后端组成，教材由独立的 worker 整理。各部分的测试共用一套接口样例。

## 动态交互演示

<table>
  <tr><td width="50%" valign="top"><img src="docs/readme/demos/login-mascot.gif" alt="登录页：AI 角色的眼睛跟随指针和输入，填写密码时遮眼，登录失败后露出难过的表情" width="100%" /><br />AI 角色的眼睛跟随指针和输入，填写密码时遮住，登录失败后换成难过的表情。</td>
      <td width="50%" valign="top"><img src="docs/readme/demos/morph-and-travel.gif" alt="AI 角色展开成对话框，框内是待确认的课程草稿；关闭后缩回原处，随后连续切换导航标签" width="100%" /><br />对话框从 AI 角色处展开，显示待确认的课程草稿，关闭后缩回原处。</td></tr>
  <tr><td width="50%" valign="top"><img src="docs/readme/demos/leaf-streaming.gif" alt="叶茂章节生成：讲解、视频、动画、排版四步完成，公式、代码和交互动画在原位置出现，随后逐步播放动画" width="100%" /><br />四个步骤完成后，讲解和交互动画出现在原来的位置。</td>
      <td width="50%" valign="top"><img src="docs/readme/demos/forest-submit.gif" alt="成林测验：写完第三题代码后滑动提交，轨道内显示批改和分析进度，结果面板从滑块处升起，显示 96 分和逐题得分" width="100%" /><br />滑动提交后，滑轨显示批改和分析进度，结果面板从滑块处升起。</td></tr>
</table>

### 五个学习阶段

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
<summary>产品首页、模型配置、用量统计和教材知识库界面</summary>

![产品首页：未登录时看到的介绍](docs/readme/screens/landing.webp)

| 按场景选择模型 | 用量与费用估算 |
| :---: | :---: |
| ![模型配置页：主力模型、视觉模型、思考深度和按场景配置](docs/readme/screens/models.webp) | ![用量统计页：调用次数、成功率、Token 和估算费用](docs/readme/screens/usage.webp) |

![管理端教材库：教材列表、解析状态和发布操作](docs/readme/screens/admin-kb.webp)

</details>

## 前端交互工程

<img src="docs/readme/motion-architecture.svg" alt="动效与 AI 动作框架的分层：页面只写意图，向下依赖 L1 和 L3；L1 叠在 L0 统一 SSE 之上；L2 只读 L1、驱动 L3；L3 不含业务逻辑；L5 横跨各层做实测和架构检查" width="100%" />

页面只声明意图，动效和 AI 动作由独立的框架执行。暂停、反向、降级和测量只需实现一次，不必在每个页面里分别组合 `useState` 和 Framer Motion；相应地，新的动效要先加入框架，页面不能自行编写。层号沿用[设计文档](docs/ui-design/12-动效与AI动作框架.md)，其中没有 L4。

以测验结果面板为例，页面只指定起点 `origin`，时长、反向和减少动效由 `Surface` 处理：

```tsx
<Surface
	open={isOpen}
	origin={origin}
	label="测验结果"
	scrimClassName="forest-overlay-backdrop"
	className="forest-overlay-panel"
>
```

<sub>摘自 <a href="frontend/src/components/forest/ForestQuizOverlay.tsx#L80-L86"><code>ForestQuizOverlay.tsx</code></a>，起点在 <a href="frontend/src/components/ui/SlideToSubmit.tsx"><code>SlideToSubmit.tsx</code></a> 中登记。</sub>

### AI 动作运行时

章节生成时间较长，学生可能在中途暂停、换页或断线。[`lib/ai-action`](frontend/src/lib/ai-action/) 在 React 之外保存动作状态，组件通过 `useSyncExternalStore` 订阅，因此换页后生成仍会继续，暂停后可以从检查点恢复。如果同一章已在生成，运行时会按 [1、2、4 秒](frontend/src/lib/ai-action/store.ts#L16)的间隔重试，之后停止并提示用户。

### 换页与容器变形

[`viewTravel.ts`](frontend/src/lib/motion/viewTravel.ts) 只为离开的页面创建快照。快照不接收指针事件，不会挡住新页面；在导航标签之间切换时不创建快照。

[`containerMorph.ts`](frontend/src/lib/motion/containerMorph.ts) 将触发控件展开为面板。尺寸按对数插值，避免小控件在开始时突然变大。关键帧只包含 `transform` 和 `opacity`，由合成器线程执行；面板在关闭途中也可以从当前位置重新展开。

### 背景与性能降级

首页和登录页使用 WebGL2 [`MeshGradient`](frontend/src/components/brand/WarmField.tsx)，学生端使用 CSS 渐变，课程封面的 [`Dithering`](frontend/src/components/brand/CoverArt.tsx) 保持静止，不占用帧循环。[`environment.ts`](frontend/src/lib/motion/environment.ts) 根据设备能力和长帧数量调整动效档位，换页过渡自身产生的长帧不计入。

### 架构检查与答卷恢复

[架构测试](frontend/src/lib/motion/__arch__/)禁止在框架外直接设置动效时长，并检查各层的依赖方向和文件长度。

[测验草稿](frontend/src/lib/quizDraft/store.ts)保存在 IndexedDB 中，按用户、课程、章节、测验和测验版本隔离。每次提交都带有客户端生成的 UUID，断网重试时，[后端](backend/app/services/forest_submission_service.py)根据它返回已有结果，避免重复批改。

## 后端与 AI 架构

<img src="docs/readme/architecture.svg" alt="系统拓扑：浏览器经 Nginx 按路径分流到 ai-gateway 和 backend，/internal 对外返回 404；网关、后端和知识库 worker 用 X-Internal-Token 互认；网关调用用户配置的模型服务商，后端与 worker 读写 PostgreSQL；三端测试共用 20 份 SSE 样例（18 份录制、2 份手写）和 4 份内部接口契约" width="100%" />

### 网关与后端

[`ai-gateway/`](ai-gateway/) 负责模型编排，[`backend/`](backend/) 负责权限、事务和校验。与在 FastAPI 中运行全部编排相比，独立网关可以直接使用 LangGraph.js 的并行子图，以及 Pi 的多厂商流式调用和工具参数修正，代价是多一个进程和一层内部请求。取舍依据见[设计文档](docs/backend/ts-pi-agent-redesign.md)。[对话状态图](ai-gateway/src/chat/graph.ts)不保存检查点，每轮都从数据库重建上下文，网关重启不影响已保存的会话。

### 个人模型配置

用户可以按[使用场景](ai-gateway/src/models/types.ts)选择模型和备用模型，接入 OAuth 订阅或 OpenAI 兼容服务。凭据[加密](backend/app/core/crypto.py)保存，系统不提供全局密钥；场景未配置时，[解析器](ai-gateway/src/models/resolver.ts)返回 `MODEL_NOT_CONFIGURED`，页面会引导用户完成设置。

### 输出校验

提示词可以减少错误，但不能保证模型始终遵守规则，所以模型输出要通过 Python 代码校验才能写入数据库。编造的教材引用会在这一步被拒绝，模型修改后需要重新提交，生成时间也会相应增加。

课程按[来源模式](backend/app/orchestration/source_mode.py)分为教材课和 AI 编写课。教材课必须引用有效的教材和小节，AI 编写课不能包含教材或页码引用，缺少教材的主题会记入 `KnowledgeGap`。[代码题](backend/app/orchestration/agents/quiz.py)必须对应讲过代码的小节。

[成长报告智能体](ai-gateway/src/ai/growthReport.ts)通过只读工具查找证据。提交报告时，后端会核对引用，并拒绝证据中没有的数字：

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

<sub>摘自 <a href="backend/app/services/growth_report_service.py#L58-L67"><code>growth_report_service.py</code></a>。这项检查只识别没有来源的数字，数字之间的关系仍要靠引用的证据判断。</sub>

### 教材查找

课程草案要引用教材里真实存在的小节，所以 Agent 得先找到合适的小节。原来的做法是列出教材，再翻看整本目录。英文教材的标题和学生的中文提问对不上时，这种做法容易漏掉小节，目录也会一直占用上下文。

现在有[五个只读工具](ai-gateway/src/chat/textbookNavigation.ts)：搜索小节、列出教材、打开教材看章、打开章看小节、读小节正文。提示词要求默认先搜索，结果不合适时再逐级展开。教材发布后，worker 用配置的嵌入服务为正文建立向量，存进 pgvector；没有配置或服务不可用时，搜索退回 PostgreSQL 全文检索。

用同一个模型测试 150 条有答案的查询，前 5 个结果里有正确小节的，从平均 128.5 条（85.7%）提高到 140 条（93.3%），[数据见下](#教材查找对比)。这个成绩需要开启向量搜索；只用全文检索时没有测过 Agent 的命中率，预计会更低。仓库里的生产配置已包含 pgvector 和嵌入服务，嵌入服务默认关闭，开启方法见[部署文档](docs/deployment/docker-production.md#14-教材向量搜索)。

### 生成与后台任务

每个小节先生成讲解，再[并行](ai-gateway/src/chat/resourceAgent.ts)查找视频和制作动画，最后排版。各阶段分别保存检查点，找不到视频不影响讲解和动画。同一章的生成由[租约](backend/app/services/course_generation_status_service.py)互斥；租约保存在后端进程内存中，多进程部署前需要改为共享存储。

教材整理由[独立 worker](backend/app/workers/knowledge_base_worker.py) 执行。任务记录保存在 PostgreSQL 中，worker 中断后，过期任务可以重新领取。

### 共享契约

前端、网关和后端的测试读取 [`contracts/`](contracts/sse/README.md) 中的同一批样例。SSE 测试比较事件顺序和结构化字段，忽略说明文字；字段不一致时，测试会失败。前端类型由后端的 OpenAPI 生成，CI 会检查两者是否一致。

## 工程成绩单

<img src="docs/readme/benchmarks.svg" alt="优化前后的实测对比，后端四项、前端四项，每行以优化前为满格；数值见下面两张表" width="100%" />

### 后端性能

| 场景 | 改前 | 改后 |
| :--- | ---: | ---: |
| 35 个请求等待模型或搜索时占用的连接 | — | 0 |
| 知识库 Agent 累计占用连接（5 批，每批 10 个请求） | 5,199 ms | 759 ms（−85.4%） |
| 检查 1,000 个已通过章节 | 783.5 ms，1,000 条 SQL | 10.3 ms，1 条 SQL |
| 切分 6,400 个教材小节 | 874.0 ms | 74.8 ms |
| 100 MiB 上传写盘受阻时，健康检查返回 | 1,040 ms | 35 ms |

<sub>本机 macOS arm64 与 PostgreSQL 18，合成数据。知识库 Agent 用 50 ms 的假搜索，单次请求延迟没有改善（156 → 161 ms）。1,000 章一项带分析器测量。上传一项是人为阻塞写盘的对照实验，从上传开始计时，含 30 ms 心跳观察，不代表磁盘速度。方法见<a href="docs/backend/backend-performance-profile.md">性能记录</a>。</sub>

### 教材查找对比

| 指标 | 原来：翻看目录 | 现在：先搜索，再展开 |
| :--- | ---: | ---: |
| 前 5 个结果里有正确小节（150 条查询，两遍平均） | 128.5 条，85.7% | 140 条，93.3%（+7.7 个百分点，95% 区间 +1.7 至 +14.0） |
| 第 1 个结果就是正确小节 | 69.0% | 85.7%（+16.7 个百分点，95% 区间 +9.0 至 +24.3） |
| 平均输入 token | 6,208 | 3,990（−35.7%） |
| 平均工具调用 | 2.5 次 | 1.4 次 |
| 耗时中位数 | 9.7 秒 | 6.3 秒 |
| 教材里没有答案时，正确返回空结果 | 21/30 | 21/30 |

<sub>2026-12-26 用 <code>gpt-6-luna</code>（medium）测试；产品的模型由用户自己选择，换模型后结果可能不同。查询共 165 条，其中 150 条有答案、15 条没有，两种做法各跑 2 遍，共 660 次；命中率只算有答案的查询。嵌入模型是本机运行的 Qwen3-Embedding-0.6B。逐条比较，新做法更好的有 22 条，更差的有 9 条。查询、标注和判定规则都在运行前提交。标注由 AI 起草，人工抽查了 12 条。语料只有 2 本英文教材，共 339 个小节，开发时调整搜索也用过这两本书，所以查询是新的，教材不是；结果不能说明换书或教材更多时的表现。测的是按一个问题找小节，不是完整的选课流程，完整流程里新做法不一定更省 token。方法和原始日志见<a href="backend/benchmarks/section_retrieval/README.md">评测说明</a>。</sub>

### 前端动效与交互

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

<sub>夹具数据、生产构建、Chromium；Safari 和 Firefox 没有实测。降速 6 倍时，40 事件/秒的流式回放 p95 为 33.3 ms。测验结果升起时新增合成层的中位数是 9，超过上限 8，这一项没有通过。记录见<a href="docs/ui-design/12-动效与AI动作框架.md">动效框架第 15 节</a>和 <a href="frontend/e2e/motion/"><code>e2e/motion/*.json</code></a>。</sub>

### 七个专业的真实走查

| 专业 | 路径来源 | 第一章讲解 | 测验 |
| :--- | :--- | :--- | :--- |
| 临床医学 | AI 编写 | 4/4 节，96 秒 | 套话 0–5 分，认真作答 96 分 |
| 法学 | AI 编写 | 4/4 节，87 秒 | 套话 0–5 分 |
| 会计 | AI 编写 | 2/2 节，42 秒 | 套话 0–5 分 |
| 历史学 | AI 编写 | 5/5 节，115 秒 | 套话 0–5 分 |
| 护理学 | AI 编写 | 3/3 节，84 秒 | 套话 0 分 |
| 计算机 | 7 门用教材，1 门 AI 编写 | 3/3 节，83 秒 | 含 C 语言代码题 |
| 经济学 | 6 门课，来源未记录 | 4/4 节 | 认真作答 100 分 |

<sub>模型为 <code>claude-sonnet-5-5</code>，共用一份已授权的模型配置。前六个账号由脚本按页面的请求顺序调用接口，经济学在浏览器里逐步操作。每个账号只走第一门课的第一章，讲解的专业准确性没有请专业人士核对。完整记录见<a href="docs/testing/多专业新用户真实走查-结果-2026-12-22.md">走查结果</a>。</sub>

### 测试与运维

| 范围 | 数量 |
| :--- | :--- |
| 后端 pytest | 746 项 |
| 前端 Vitest | 964 项，120 个文件 |
| 网关 Vitest | 279 项，25 个文件 |
| Playwright | 功能 75 项，动效 44 项 |

<sub>2026-12-23 统计。前三组在本机运行通过，其中 2 项后端测试要求数据库时区为 UTC；Playwright 只统计了数量，这次没有重跑。</sub>

[CI](.github/workflows/production.yml) 检查前端、网关、后端、数据库迁移和部署脚本，并启动整套容器做冒烟测试。部署、备份、恢复和回滚脚本位于 [`deploy/bin/`](deploy/bin/)。

## 快速开始

本地需要 Node.js 22.19+、Python 3.11+、[uv](https://docs.astral.sh/uv/getting-started/installation/) 和 PostgreSQL 18。建好数据库后，在三个终端中分别运行：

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

登录后，在“模型配置”页添加服务商和模型即可使用 AI 功能，不需要全局模型密钥。

<details>
<summary>首次安装</summary>

以 macOS 为例，安装 PostgreSQL、克隆仓库并建库：

```bash
brew install uv postgresql@18 && brew services start postgresql@18
git clone https://github.com/innovationpuls-creator/onetree.git && cd onetree
psql postgres -c "CREATE USER mutiagent WITH PASSWORD 'mutiagent'" -c "CREATE DATABASE mutiagent OWNER mutiagent"
```

按上述方式建库时，后端可以直接使用开发默认值。需要修改时新建 `backend/.env`：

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

向量检索还需要数据库启用 pgvector 扩展（见 [数据库表结构](docs/database/数据库表结构.md)）。后端和 worker 使用同一组 `EMBEDDING_*`。

网关变量见 [`ai-gateway/.env.example`](ai-gateway/.env.example)，其中 `WEB_SEARCH_*` 可选，用于知识库搜书和视频检索。

后端首次启动会创建仅供本地使用的演示账号 `demo@mutiagent.local`，密码为 `demo123456`。整理教材时，还需在 `backend/` 运行 `uv run python -m app.workers`。

</details>

<details>
<summary>常见问题与提交前检查</summary>

| 现象 | 处理 |
| :--- | :--- |
| 接口因缺列返回 500 | 在 `backend/` 运行 `uv run alembic upgrade head`，拉取新代码后也要运行 |
| 提示尚未配置可用的个人模型 | 在“模型配置”页添加服务商，并选好主力模型 |
| 网关与后端互相返回 401 或 403 | 检查两边的 `JWT_SECRET` 和 `INTERNAL_API_TOKEN` 是否一致 |
| 小节显示暂无视频 | 视频检索依赖外部搜索，未配置时会跳过，不影响讲解和动画 |

提交前运行以下检查，其中后端测试需要连接 PostgreSQL：

```bash
(cd backend && uv run ruff check app tests && uv run pytest -q)
(cd ai-gateway && npm run typecheck && npm test)
(cd frontend && npx biome check . && npm test && npm run build)
```

</details>

服务器部署见 [Docker 生产部署指南](docs/deployment/docker-production.md)。

## 文档与目录

| 目录 | 内容 |
| :--- | :--- |
| `frontend/` | React 18、TypeScript、Vite 6、Framer Motion 12；动效框架在 `src/lib/motion` 和 `src/lib/ai-action` |
| `ai-gateway/` | Node.js 22、Hono、LangGraph.js、Pi Agent；对话图、智能体和模型路由 |
| `backend/` | Python 3.11+、FastAPI、SQLModel、Alembic、PostgreSQL 18；数据接口、迁移和知识库 worker |
| `contracts/` | 三端测试共用的 SSE 和内部接口样例 |
| `deploy/` | Docker Compose、Nginx、生产脚本和部署测试 |

| 主题 | 文档 |
| :--- | :--- |
| 产品 | [产品说明](PRODUCT.md) · [项目概览](docs/project-overview.md) |
| AI 与后端 | [Agent 逻辑](docs/backend/agent逻辑.md) · [后端技术栈](docs/backend/backend-tech-stack.md) · [TS/Pi 重构设计](docs/backend/ts-pi-agent-redesign.md) · [性能记录](docs/backend/backend-performance-profile.md) |
| 接口与数据 | [业务接口](docs/api-specs/API-业务接口.md) · [成长报告接口](docs/api-specs/API-成长报告.md) · [认证接口](docs/api-specs/API-认证接口.md) · [表结构](docs/database/数据库表结构.md) |
| 前端设计 | [动效与 AI 动作框架](docs/ui-design/12-动效与AI动作框架.md) · [验收标准](docs/ui-design/13-动效与AI动作框架验收标准.md) · [首页与登录页](docs/ui-design/14-首页Hero与登录页.md) · [颜色系统](docs/ui-design/01-颜色系统.md) |
| 验证 | [多专业走查](docs/testing/多专业新用户真实走查-结果-2026-12-22.md) · [叶茂走查](docs/testing/叶茂生成真实走查-结果-2026-12-14.md) · [学生关键流程验收](docs/process/12-学生关键流程验收.md) |
