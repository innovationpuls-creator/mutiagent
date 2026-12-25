# Agent 逻辑与主流程拆解

> 源码核对日期：2026-11-27。本文对照当前代码描述前后端对话编排与多智能体主流程；接口字段详见 [业务接口](../api-specs/API-业务接口.md) 与 [后端技术文档](./backend-tech-stack.md)。设计背景见 [TS/Pi 重构设计](./ts-pi-agent-redesign.md)。

---

## 1. 架构总览

AI 编排由独立的 **TypeScript AI 网关**（`ai-gateway/`，Hono + `@langchain/langgraph`(JS) + Pi `Agent`）承担；Python 后端只保留**数据核心**：持久化、确定性契约校验（画像、路径、大纲、教材可见性、测验口径）和 `/internal/*` 数据接口。两者之间只通过带 `X-Internal-Token` 的内部接口通信，浏览器永远不会访问 `/internal/*`。

```mermaid
flowchart LR
  FE[前端] -->|JWT| NG[Nginx]
  NG -->|/api/ai/* /api/chat/message /api/forest/ai/stream /api/branch/canopy/report/stream| GW[ai-gateway :8100]
  NG -->|其余 /api/*| BE[Python backend :8000]
  GW -->|/internal/* + X-Internal-Token| BE
  BE -->|/internal/ai/* 出题 批改 KB 翻译| GW
  GW -->|用户自带模型| LLM[(模型提供商)]
  BE --- DB[(PostgreSQL)]
```

模型配置按**用户**保存（`UserModelProvider`、`UserCustomModel`、`UserModelPreferences`，凭据由 `MODEL_SECRET_ENCRYPTION_KEY` 加密），网关每次请求按“场景”解析模型；未配置模型时返回 `MODEL_NOT_CONFIGURED`，前端据此拦截并跳转配置页，不会回退到任何全局密钥。

场景（`Scene`）：`chat_profile`、`path_outline`、`course_resources`、`quiz_vision`（唯一视觉场景）、`growth_report`、`kb_translate`、`kb_search`。

---

## 2. 前端对话与页面入口链路

### 2.1 应用外壳与路由门禁

入口位于 [App.tsx](../../frontend/src/App.tsx)：

- `AuthProvider`（[AuthContext.tsx](../../frontend/src/contexts/AuthContext.tsx)）提供登录态 `token` 与 `user`。
- `AiWidgetProvider`（[AiWidgetContext.tsx](../../frontend/src/contexts/AiWidgetContext.tsx)）管理全局 AI 面板状态（`HIDDEN` / `CENTER_INPUT` / `PROCESSING` / `EXPANDED` / `WIDGET`）与待发送消息队列（`pendingMessage`）。
- `AnimatedRoutes` 划分公共入口（`/login`）、管理端路由（`/admin/*`）与学生端五阶段工作区（`/sprout`、`/branch`、`/leaf`、`/leaf/:courseNodeId`、`/forest`、`/forest/:courseNodeId`、`/canopy`）。
- `GlobalAiWidget` 在 `/login`、`/forest`、`/forest/*`、`/admin/*` 下隐藏；其余页面挂载悬浮 AI 面板。

### 2.2 学生首页与全局 AI 面板协作

- **首页主入口**（[SproutHero.tsx](../../frontend/src/components/home/SproutHero.tsx)）：
  - 拉取 `GET /api/profile/dashboard`。
  - 已有未完成的当前课程时，主行动聚焦“继续今天的学习”，点击直接跳转 `/leaf/:courseNodeId`。
  - 未完善画像时，主行动提供“完善学习画像”，点击调用 `setWidgetState("EXPANDED")` 打开 AI 对话面板；已完善画像但暂无当前课程时，引导进入 `/branch`。
- **全局面板状态机**（[GlobalAiWidget.tsx](../../frontend/src/components/onboarding/GlobalAiWidget.tsx)）：
  - 登出或换账号：由 [AiWidgetContext.tsx](../../frontend/src/contexts/AiWidgetContext.tsx) 清空 `pendingMessage`、`pendingSession` 和本标签页记住的会话，并收起为 `HIDDEN`，不依赖当前页面有没有显示面板。
  - 处于 `HIDDEN` 且已登录时：若当前路径为 `/sprout` 且 URL 带有非空 `session_id`，自动展开为 `EXPANDED` 恢复既有会话；否则切换为右下角悬浮按钮态 `WIDGET`。
  - 面板内容由 [AiGreetingInput.tsx](../../frontend/src/components/onboarding/AiGreetingInput.tsx) 驱动，配合 `useChatSession`、`chatReducer`、`streamSession()` 与 `fetchSessionState()` 完成 SSE 事件归并、结构化卡片渲染和本地会话缓存。
  - 当前会话 id 按账号记在 sessionStorage（[currentSession.ts](../../frontend/src/onboarding/currentSession.ts)）。面板在成林、模型配置等页面会卸载；重新出现且 URL 没有 `session_id` 时，用它接着原来的对话。URL 里有 `session_id` 时以 URL 为准；点标题栏的“新对话”（AI 回复中不可点；空白页上可以“回到刚才的对话”）、读取失败时选择“开始新对话”、会话已不存在、登出或换账号时清掉。

---

## 3. 对话入口与 Python 侧职责

- `POST /api/chat/start`、`GET /api/chat/sessions/{session_id}`：仍由 Python（[orchestration.py](../../backend/app/api/orchestration.py)）提供，创建会话并返回消息历史、画像、按年路径和当前课程大纲状态。
- `POST /api/chat/message`：**由 AI 网关提供**（[chat/routes.ts](../../ai-gateway/src/chat/routes.ts)），同样校验 JWT 与会话归属后返回 SSE。Python 不再有该路由。
- 对话上下文与持久化通过 `/internal/chat/sessions/*`（[chat_context_service.py](../../backend/app/services/chat_context_service.py)）：`context` 返回历史、画像、路径、大纲与 `session_state`；`turn` 锁住会话行，把学生消息、回复、`session_state` 和画像修改放在同一事务里提交，失败时只保留学生消息；同一 `turn_id` 重试时补写到原回合。只有图片的消息不存空文字，历史里用“（只发送了图片，没有文字）”表示。
- 画像草稿属于提问的会话。保存完整画像时只写回本轮改过的字段；同一字段在别处也改过则报冲突，不覆盖。

---

## 4. 网关对话图与 Agent

对话图位于 [chat/graph.ts](../../ai-gateway/src/chat/graph.ts)（`StateGraph`，无 checkpoint，每轮从数据库重建上下文）：

```
START -> entry -> supervisor ─┬─> profile_agent ──────────┐
                  │           ├─> intake_agent -> learning_path_agent
                  │           ├─> outline_agent           ├─> finalize -> END
                  │           └─> resource_agent ─────────┘
                  └─ entry 也可直达 outline_agent（大纲按钮）或 resource_agent（按钮协议）
```

| 节点 | 模块 | 核心职责 | 主要工具 |
|---|---|---|---|
| `entry` | `chat/graph.ts` | 入口：发出 `session_started` 与上下文装载事件；大纲按钮（`[COURSE_OUTLINE_GENERATION]` + `course_node_id`，[outlineRequest.ts](../../ai-gateway/src/chat/outlineRequest.ts)）直达 `outline_agent`，资源生成按钮协议直达 `resource_agent`（不靠关键词猜测）；模型未配置时在此拦截，不写任何数据 | — |
| `supervisor` | `chat/supervisor.ts` | 三阶段工具门禁（画像未完善只能走画像；无路径不能生成大纲等），防止越阶段调用 | `delegate_course_knowledge`、`delegate_course_resources`；等学生确认重写大纲时另有 `confirm_outline_rebuild`；等学生回答重新生成的侧重点时另有 `answer_regeneration_focus`（读不出侧重点就请学生说明，不生成），问的是没完成的重新生成时再加 `resume_regeneration`。这两类问题都只对紧接着的一条消息有效 |
| `profile_agent` | `chat/profileAgent.ts` + `profileContract.ts` | 对话采集画像、问题卡片、自纠、保存；学生授权按默认补全后（`profileDefaults.ts`），只追问年级、专业和近期目标，其余补默认值并在回复里说明 | `ask_profile_question`、`save_student_profile` |
| `intake_agent` | `chat/intakeAgent.ts` + `intakeContract.ts` | 课程草案：问答、风险确认；没有合适教材的课程登记缺口后以 `general` 继续规划 | `list_textbooks`、`open_textbook`、`open_chapter`、`read_section`、`search_sections`、`report_missing_textbook`、`propose_or_revise_draft`、`confirm_draft`、`cancel_risk_revision` |
| `learning_path_agent` | `chat/pathAgent.ts` | 基于已确认草案生成按年路径，装配由 Python 完成；保存时影响已变（`409`）则草案退回等确认，不写路径 | `submit_learning_path_plan` |
| `outline_agent` | `chat/outlineAgent.ts` + `generalOutline.ts` | 教材课只命名（骨架/拆节由 Python 完成）；无教材课由模型提交全部章和小节。合规校验与带指纹原子保存由 Python 完成，支持全年并发。批量只补缺少的大纲；重写已有大纲先确认影响 | `submit_outline_naming` |
| `resource_agent` | `chat/resourceAgent.ts` | 小节多模态资源：markdown → 视频/动画并行 → compose；检查点续跑、视频逐小节降级、重新生成需侧重点、章节锁 | `submit_section_markdown`、`submit_section_animations` |

工具调用统一经 [agentRunner.ts](../../ai-gateway/src/chat/agentRunner.ts) 运行 Pi `Agent`，工具失败会把可读原因回喂模型自纠，超过上限后以“可重试”错误收口。

课程草案智能体找教材的工具和使用规则在 [textbookNavigation.ts](../../ai-gateway/src/chat/textbookNavigation.ts)：默认先用 `search_sections` 搜索；换一种说法后结果仍不合适、要看命中小节的前后内容、有教材没建好索引或没找到小节、搜索失败或语义搜索不可用时，才用 `open_chapter`、`open_textbook`、`list_textbooks` 浏览，`read_section` 读节选。草案只能引用工具返回过的小节（当前草案里没改动的绑定除外）。彼此无关的几次搜索或展开章节可以在同一轮里一起调用。这个节点每次最多 16 轮模型调用（`runAgent` 默认是 8 轮）。

### 课程来源模式 `source_mode`

课程节点、草案课程、大纲和小节都带 `source_mode`，规则只在 [source_mode.py](../../backend/app/orchestration/source_mode.py) 定义，网关用 `sourceModeOf` 读取：

- `textbook`（缺省值）：必须绑定完整的教材与小节，缺任何一项都报错。
- `general`：教材字段必须全空。只有本轮调用过 `list_textbooks`，或 `search_sections` 用语义搜索覆盖了全部已发布教材（还没有任何已发布教材时的搜索也算），才能提交，并写明 `no_textbook_reason`；新出现的无教材课要登记知识缺口，模型没登记时由程序补登；补登失败只记日志，不影响草案。
- 一份草案可以混排。取大纲来源时逐门检查，有问题的课进 `failed_courses` 并带原因，其余照常生成；全部有问题才返回 `422`。
- 教材课绑定教材目录中一段连续的小节（1-7 个，可以跨教材章），草案和装配时由后端统一校验。通用课按课名认身份：忽略大小写、全半角、空白和括号引号，保留 `+`、`#` 等符号。
- 无教材课的大纲由 [general_outline.py](../../backend/app/services/general_outline.py) 校验：3-10 章、每章 1-8 个小节、编号连续、父子对应、文案完整、不得引用教材（包括 `personalization_summary`）。不合规时把全部问题退回模型，最多修正 2 次。
- 正文提示词按模式分开（[markdown_prompts.py](../../backend/app/orchestration/agents/course_resources/markdown_prompts.py)）。教材课以证据包为唯一依据；无教材课以本科阶段通行知识为准，没有把握的地方写明，输入里没有证据包字段。无教材课正文出现教材名加页码一类引用会被退回，`## 来源` 由程序写“AI 编写，未引用教材”。
- `## 步骤讲解` 接受编号步骤、分步小标题、“第 N 步”标记（均至少 3 步）、表格或代码块（[markdown_steps.py](../../backend/app/orchestration/agents/course_resources/markdown_steps.py)）。
- 正文按二级标题切段，``` 和 ~~~ 代码块里的 `## ` 不算标题（[markdown_headings.py](../../backend/app/orchestration/agents/course_resources/markdown_headings.py)）。五个必备标题和 `## 来源` 之外的二级标题降为三级，并入前一个必备段落；排在最前的并入第一个必备段落；必备标题重复时内容合并。必备标题允许编号、别名和少量修饰，每个段落只认最像的一行：三级及以下标题、加粗行和普通行只有整个等于段落名、且没有对应的二级标题时才升为二级，步骤小标题里提到段落名不受影响。代码块没有闭合会作为质量问题退回模型。
- 动画颜色只检查和改写 `<style>` 声明值、`style` 属性和颜色属性，正文里的色值、字符实体、选择器不动（[animation_colors.py](../../backend/app/orchestration/agents/course_resources/animation_colors.py)）。

确定性逻辑留在 Python，通过 `/internal/students/{uid}/...` 暴露：画像校验、路径装配、大纲 `outline-source-context`、`course-outlines/compose|batch`、章节 `generation-prepare/renew/finish`（生成租约，网关每 30 秒续期）、小节 `markdown/prompt|validate`、`video/search`、`animation/prompt|validate`、`resources`（按阶段合并保存）。

---

## 5. SSE 事件协议与持久化边界

[sse.ts](../../ai-gateway/src/sse.ts) 沿用旧契约：

1. 会话与初始化：`session_started`、`agent_calling`、`supervisor_thinking`、`data_update`。
2. 调度与执行：`supervisor_plan`、`text_chunk`、`agent_progress`、`agent_result`。
3. 异常与收口：`error`（含 `recoverable` / `retryable` / `retryAction` / `error_code`）、`message_completed`、`session_completed`（`session_id`、`has_profile`、`has_paths`、`has_outline`）。
4. 持久化顺序：轮次结束先通过 `/internal/chat/sessions/{id}/turn` 落库，再发最终完成事件；中途失败时至少保存用户消息，且不会写入空的 AI 消息。客户端断开不会取消已开始的章节生成（章节锁保证同一章不会并发）。
5. 心跳：每 15 秒发送 `: keep-alive` 注释帧，Nginx 对 SSE 路由关闭缓冲并将读超时设为 300 秒。

---

## 6. 其他 AI 能力（同样在网关）

- **测验出题与批改**（[ai/quiz.ts](../../ai-gateway/src/ai/quiz.ts)）：Python 的 `forest.py` 通过 `/internal/ai/quiz/generate|grade` 调用。出题用 `submit_quiz` 工具并允许一次自纠，失败返回明确错误（**没有兜底假题**）；只有讲解或练习里确有程序代码块的小节可以出代码题：后端在材料的 `code_evidence` 里列出这些小节，网关据此退回不合规的代码题并要求改为文字作答，后端保存前再核对一次。单选题按规则判分，代码题用 `course_resources` 场景，图片题用 `quiz_vision` 视觉场景；总分 > 70 视为通过。通过线只在后端 `app/core/quiz_policy.py`（`PASSING_SCORE`、`is_passing_score`）定义，章节通过、解锁下一章、最后一章通过后推进下一门课都用它；判分请求带 `passing_score` 给网关，网关只拿它写评语，`passed` 以后端重算为准。支持断流恢复与幂等提交快照。
- **Forest AI 答疑**（`POST /api/forest/ai/stream`，[ai/forestAi.ts](../../ai-gateway/src/ai/forestAi.ts)）：提交前走苏格拉底式引导，提交后给完整解析；是否已提交由服务端判断，不信任前端；通过 `read_chapter_learning_material` 读取本章材料。
  - 上下文来源：网关先读 `GET /internal/forest/chapters/{course}/{chapter}/material?quiz_id=...`。已有提交时，后端返回该测验题目（含正确选项）和最新一次 `attempt`（总分、是否通过、学生答案、`grading_result`）；`buildForestBrief` 据此逐题写出题干、选项与正确选项、学生答案、得分与判题评语、总评，并标出学生当前正在看的题。未提交时只写前端传来的当前题目与草稿答案，不带答案键。
  - 图片：图片题作答（服务端记录或草稿）和学生提问附带的图片都以图片内容随用户消息发送，提示词里用「附图 N」对应编号，base64 不进提示词文本。有图片时用 `quiz_vision` 场景取模型；若该模型不支持图片，提示词会说明没看到图片，以判题评语里的描述为准。
  - 旧实现把整个前端上下文 `JSON.stringify` 后截到 6000 字：图片题答案的 base64 会把后面的 `grading_result` 截掉，模型因此说看不到判题结果、也读不了图片。
- **成森累计成长报告**（`POST /api/branch/canopy/report/stream`，[ai/growthReport.ts](../../ai-gateway/src/ai/growthReport.ts)）：证据工具 `read_quiz`、`read_chapter`、`read_textbook`（每次报告最多 6 次读取），提交工具 `submit_growth_report` 由 Python `report-validate` 做数字/引用溯源校验，最多自纠 2 次，保证不出现无法溯源的结论。
- **知识库 AI**：搜书和外文教材翻译都使用**管理员本人**的模型配置。搜书由网关的知识库 Agent 完成（[ai/kbAgent.ts](../../ai-gateway/src/ai/kbAgent.ts)，前端直接请求 `/api/admin/knowledge-base/agent/stream`），候选来源交给 Python 的 `/internal/knowledge-base/verify-source` 校验。翻译由后端经 `/internal/ai/kb/translate-chunk` 调用网关（[ai/kb.ts](../../ai-gateway/src/ai/kb.ts)），`KnowledgeBaseIngestionJob.triggered_by_uid` 记录用谁的模型。
- **教材知识库后台整理**（[knowledge_base_worker.py](../../backend/app/workers/knowledge_base_worker.py)）：仍由独立进程 `python -m app.workers` 运行，通过 PostgreSQL 行锁（`FOR UPDATE SKIP LOCKED`）、租约与心跳机制消费 `KnowledgeBaseIngestionJob`。

## 7. Python 侧遗留的确定性模块

`backend/app/orchestration/` 已不再包含任何 LangGraph/LangChain 代码，仅保留被内部接口复用的纯数据/契约工具：`contracts.py`、`source_mode.py`（课程来源模式）、`grade_contract.py`（画像完整性与年级映射）、`prompt_budget.py`、`recovery.py`、`agents/course_knowledge.py`（大纲骨架与教材绑定 helper）、`agents/course_resources/*`（小节校验、Bilibili 搜索/校验、动画 HTML 校验与确定性兜底）、`agents/quiz.py`（题目规范化与及格线）。视频检索仍使用阿里云 DashScope 的 Bilibili 搜索，因此保留 `dashscope` 依赖与可选的平台 `LLM_API_KEY` / `LLM_MODEL`；未配置时视频按小节平稳降级为“暂无视频”。

---
