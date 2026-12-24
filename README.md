<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/cover-dark.svg" />
    <img src="docs/readme/cover.svg" alt="OneTree · 一棵树，AI 个性化学习系统。模型的输出先过校验，才写进数据库；生成要等几分钟，页面照样能用" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="https://onetree.chat">在线体验</a> ·
  <a href="#动态交互演示">动态交互演示</a> ·
  <a href="#前端交互工程">前端交互工程</a> ·
  <a href="#后端与-ai-架构">后端与 AI 架构</a> ·
  <a href="#工程成绩单">工程成绩单</a> ·
  <a href="#快速开始">快速开始</a>
</p>

AI 学习产品的演示版通常坏在两个地方。一处是数据：模型编出一条不存在的教材引用，程序照单存进数据库，后面的课程和测验就都建在错误上。另一处是等待：生成一章要一两分钟，其间页面卡住，或者学生换个页面，进度就没了。

OneTree 的架构围绕这两处展开。后端把模型当成不可信的输入，路径、大纲、讲解和测验都要通过程序校验才能入库。前端把一次生成当成独立于页面的任务，可以暂停、换页、断线后接着跑，动画交给合成器线程，并逐帧测量。

学生看到的是一个完整的学习过程：说清目标，得到一学年的课程，逐节学习讲解、视频和交互动画，做测验，最后拿到能追溯到作答记录的成长报告。五个阶段叫萌芽、繁枝、叶茂、成林、成森。下面的数字都来自仓库里的测试或测量记录，测量条件和没达标的项目也写在旁边。

| 15 秒速览 | |
| :--- | :--- |
| **服务拆分** | React 前端、TypeScript AI 网关、Python 数据后端，外加一个独立的知识库 worker |
| **数据与契约** | 24 张 PostgreSQL 表；24 份跨端契约文件（20 份 SSE 样例，4 份内部接口 JSON） |
| **前端动效** | CPU 降速 6 倍时，测验结果升起的 p95 帧间隔约 18.5 ms；动效架构测试没有豁免文件 |
| **连接占用** | 35 个请求同时等待模型或搜索时，数据库连接池的占用为 0 |
| **真实走查** | 7 个专业的新账号用真实模型走完画像、路径、讲解和测验（各走第一门课的第一章） |

## 动态交互演示

四段录屏都是当前代码的生产构建，在本机 Chromium 里操作，接口返回合成的演示数据，课程内容和分数是为演示编写的。叶茂一段的浏览器基础字号设为 15 px。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/readme/demos/login-mascot.gif" alt="登录页：AI 角色的眼睛跟随指针和输入，填写密码时遮眼，登录失败后露出难过的表情" width="100%" />
      <br /><strong>登录页的 AI 角色</strong><br />
      眼睛跟着指针和账号输入走，焦点进入密码框时遮住，登录失败后换表情。背景是 WebGL2 网格渐变，不支持时显示静态渐变。
    </td>
    <td width="50%" valign="top">
      <img src="docs/readme/demos/morph-and-travel.gif" alt="AI 角色长成对话框，框内是待确认的课程草稿；关闭后缩回原处，随后连续切换导航标签" width="100%" />
      <br /><strong>容器变形与换页</strong><br />
      对话框从 AI 角色的位置长出来，里面是一份待确认的课程草稿，关闭时缩回去。换标签时导航被挡住的时间从 755–830 ms 降到 5–22 ms（1 倍速）。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/readme/demos/leaf-streaming.gif" alt="叶茂章节生成：讲解、视频、动画、排版四步依次完成，公式、代码和交互动画在原位置出现，随后逐步播放动画" width="100%" />
      <br /><strong>章节原位生成</strong><br />
      回放 <a href="contracts/sse/leaf-chapter-generate.jsonl"><code>leaf-chapter-generate.jsonl</code></a>，这份样例也是网关和前端测试的输入。生长动画的布局偏移实测为 0。生成的动画在沙箱 iframe 里运行。
    </td>
    <td width="50%" valign="top">
      <img src="docs/readme/demos/forest-submit.gif" alt="成林测验：写完第三题代码后滑动提交，轨道内显示批改和分析进度，结果面板从滑块处升起，显示 96 分和逐题得分" width="100%" />
      <br /><strong>滑动提交与批改</strong><br />
      滑过 80% 才提交，批改和分析进度显示在滑轨里。结果面板从滑块处升起，第一帧与滑块相差 0.16 px。
    </td>
  </tr>
</table>

### 五个学习阶段

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/readme/screens/sprout.webp" alt="萌芽：当前该做的一件事和前后步骤" width="100%" /><br /><strong>萌芽</strong>：对话建立画像，首页只放当前该做的一步。</td>
    <td width="50%" valign="top"><img src="docs/readme/screens/branch.webp" alt="繁枝：按学年排列的课程路径" width="100%" /><br /><strong>繁枝</strong>：确认草案后生成一学年的课程，按顺序解锁。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/readme/screens/leaf.webp" alt="叶茂：公式、C 语言代码和可以逐步播放的交互动画，正停在第 4 步，24 比 16" width="100%" /><br /><strong>叶茂</strong>：按小节生成讲解，配代码、公式、视频和可以逐步播放的交互动画。</td>
    <td width="50%" valign="top"><img src="docs/readme/screens/forest.webp" alt="成林：三道题的章节测验，当前是代码题" width="100%" /><br /><strong>成林</strong>：章节测验高于 70 分通过，并解锁下一章。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/readme/screens/canopy.webp" alt="成森：两章全部通过，成长环显示每章最高分" width="100%" /><br /><strong>成森</strong>：每通过一章，成长环多亮一圈。</td>
    <td width="50%" valign="top"><img src="docs/readme/screens/canopy-report.webp" alt="AI 成长报告：优势和待巩固内容，展开的依据列出对应测验的作答次数和分数" width="100%" /><br /><strong>成长报告</strong>：每条判断都能展开依据，看到对应的测验和分数。</td>
  </tr>
</table>

<details>
<summary>产品首页、模型配置、用量统计和教材知识库界面</summary>
<br />

![产品首页：未登录时看到的介绍](docs/readme/screens/landing.webp)

| 按场景选择模型 | 用量与费用估算 |
| :---: | :---: |
| ![模型配置页：主力模型、视觉模型、思考深度和按场景配置](docs/readme/screens/models.webp) | ![用量统计页：调用次数、成功率、Token 和估算费用](docs/readme/screens/usage.webp) |

![管理端教材库：教材列表、解析状态和发布操作](docs/readme/screens/admin-kb.webp)

</details>

## 前端交互工程

<p align="center">
  <img src="docs/readme/motion-architecture.svg" alt="动效与 AI 动作框架的分层：页面只写意图，向下依赖 L1 和 L3；L1 叠在 L0 统一 SSE 之上；L2 只读 L1、驱动 L3；L3 不含业务逻辑；L5 横跨各层做实测和架构检查" width="100%" />
</p>

层号沿用[设计文档](docs/ui-design/12-动效与AI动作框架.md)，文档里没有 L4。

**为什么不在页面里用 `useState` 加 Framer Motion？** 这个项目就是从那里过来的。重构前，32 个组件直接引用时长常量，约 80 处各自判断 `useReducedMotion`，读 SSE 的代码有 5 份。单看每一处都没错，合在一起就没法暂停、没法中途反向，也没法统一测量。现在时长、降级和断线处理都收进框架，代价是多了一层抽象，页面不能再随手写动画，新的动效要先进框架。

页面里只剩意图。测验结果面板的写法如下，从哪里长出来由 `origin` 决定，时长、反向和减少动效都不出现在页面里：

```tsx
<Surface
	open={isOpen}
	origin={origin}
	label="测验结果"
	scrimClassName="forest-overlay-backdrop"
	className="forest-overlay-panel"
>
```

<sub>摘自 <a href="frontend/src/components/forest/ForestQuizOverlay.tsx#L80-L86"><code>ForestQuizOverlay.tsx</code></a>，起点由 <a href="frontend/src/components/ui/SlideToSubmit.tsx"><code>SlideToSubmit.tsx</code></a> 登记。</sub>

### 1. AI 动作运行时

生成一章要一到两分钟，中间会断线、换页、暂停，也会撞上同一章正在生成。状态写在页面组件里，组件一卸载就丢了。

所以动作的状态放在 React 之外。[`lib/ai-action`](frontend/src/lib/ai-action/) 是一个状态机，组件用 `useSyncExternalStore` 订阅，换页后动作继续运行。它下面的 [`lib/sse`](frontend/src/lib/sse/) 是唯一的 SSE 读取层，负责解析、错误归类和空闲超时。[`lib/presence`](frontend/src/lib/presence/) 只读动作状态，告诉 AI 角色该看哪里、用什么表情。

暂停在同一次调用里中止请求，测试上限 50 ms。续跑时已完成的单元重渲染 0 次。遇到占用按 [1、2、4 秒](frontend/src/lib/ai-action/store.ts#L16)重试，共请求 4 次后停止。

### 2. 不挡点击的换页与容器变形

早期用 `AnimatePresence mode="wait"` 换页，旧页面退场后新页面才挂载，这段时间点导航没有反应。

[`viewTravel.ts`](frontend/src/lib/motion/viewTravel.ts) 换了思路：只给旧页面拍照，照片不接收指针，新页面从第一帧起就能点。导航标签之间连照片也不拍。换标签后新页面可点的时间从 755–830 ms 降到 106–154 ms。

[`containerMorph.ts`](frontend/src/lib/motion/containerMorph.ts) 让按下的控件自己长成面板：

- 尺寸按对数插值，小的时候不会突然跳大。关键帧只含 `transform` 和 `opacity`，由 WAAPI 交给合成器线程。
- 打开时长按位移和尺寸比计算，限制在 220–300 ms；关闭取其 60%，不超过 180 ms。关到一半可以再打开，从当前姿态继续。
- 进入课程和返回课程各用一组[时长与淡入区间](frontend/src/styles/motion-tokens.ts)（300 ms 和 280 ms）。

对话框第一帧距 AI 角色 1.17 px，收回的最后一帧相差 0.57 px。

### 3. 材质与静止成本

着色器背景会一直占着画布和帧循环。首页和登录页值得付这个成本，学生读讲解时不值得。

首页和登录页用 [`WarmField.tsx`](frontend/src/components/brand/WarmField.tsx) 挂 WebGL2 的 `MeshGradient`。进入学生端后不挂着色器，只用 CSS 渐变。课程封面用 [`CoverArt.tsx`](frontend/src/components/brand/CoverArt.tsx) 的 `Dithering` 做孔版印刷质感，速度固定为 0。学生端静止 5 秒内的 rAF 次数因此从 302–304 降到 0。颜色用 OKLCH 变量定义，规则见[颜色系统](docs/ui-design/01-颜色系统.md)。

[`environment.ts`](frontend/src/lib/motion/environment.ts) 按设备能力和卡顿分三档，2 秒内出现 3 个超过 50 ms 的帧就降一档。换页过渡自己造成的长帧不计入，否则框架会因为自己的动画降级。

### 4. 架构约束与答卷可靠性

- [架构测试](frontend/src/lib/motion/__arch__/)禁止在框架外直接写动效时长、`useReducedMotion` 和 `scrollIntoView`，也检查各层的依赖方向和文件长度。迁移期的豁免名单从 36 个文件减到 0，[`allowlist.json`](frontend/src/lib/motion/__arch__/allowlist.json) 现在是 `{}`。
- [测验草稿](frontend/src/lib/quizDraft/store.ts)存在 IndexedDB，键由用户、课程、章节、测验和测验版本组成，换账号或重新出题都不会读到别的草稿。
- 提交时带客户端生成的 UUID。网络中断后重试同一份答卷不会重复批改，[后端](backend/app/services/forest_submission_service.py)可以按这个 ID 找回结果。

## 后端与 AI 架构

<p align="center">
  <img src="docs/readme/architecture.svg" alt="系统拓扑：浏览器经 Nginx 按路径分流到 ai-gateway 和 backend，/internal 对外返回 404；网关、后端和知识库 worker 用 X-Internal-Token 互认；网关调用用户配置的模型服务商，后端与 worker 读写 PostgreSQL；三端测试共用契约文件" width="100%" />
</p>

### 1. 编排和数据分属两个服务

**为什么不把 LangGraph 留在 FastAPI 里？** 它原来就在那里。[重构设计](docs/backend/ts-pi-agent-redesign.md)把两类工作拆开：TypeScript 这边，LangGraph.js 管状态图、并行子图和 SSE 输出，Pi 管多厂商流式调用、思考深度、看图和工具循环，工具参数不合格时在同一轮里自己改正。Python 这边留下它擅长也最不该出错的部分：事务、锁、权限、教材解析。

拆分的代价是多一个进程和一条网络边界。换来的边界很清楚：[`ai-gateway/`](ai-gateway/) 不连数据库，[`backend/`](backend/) 不依赖 LangChain 或 LangGraph，网关的结果要落库，只能走 `/internal/*` 接受后端校验。

- 内部请求必须带 `X-Internal-Token`，[Nginx](deploy/nginx/conf.d/production.conf.template) 对外把 `/internal/*` 固定返回 404。
- [状态图](ai-gateway/src/chat/graph.ts)不存检查点，每轮从数据库重建上下文，所以网关重启不影响已经保存的会话。

### 2. 每个用户用自己的模型

[7 个场景](ai-gateway/src/models/types.ts)可以分别选模型和备用模型：画像对话、路径与大纲、课程资源、测验看图、成长报告、教材翻译、教材检索。其中只有 `quiz_vision` 需要视觉模型。

- 支持 OAuth 订阅和自定义的 OpenAI 兼容服务，保存前可以[探测连通性](ai-gateway/src/models/probe.ts)。
- 凭据用 `MODEL_SECRET_ENCRYPTION_KEY` [加密](backend/app/core/crypto.py)后入库，生产环境缺少这个变量会拒绝启动。
- [解析器](ai-gateway/src/models/resolver.ts)没有全局密钥可退。用户未配置时返回 `MODEL_NOT_CONFIGURED`，页面引导去设置。
- 每次调用记录 Token、成功率和按目录价估算的费用。

### 3. 用校验约束模型输出

**为什么不只靠提示词？** 提示词能让模型少犯错，拦不住它犯错。一条编造的页码只要入库一次，后面的讲解和测验都会引用它。所以规则写成 Python 函数，不合格的结果进不了库，网关把原因交回模型修改。

课程分 `textbook` 和 `general` 两种[来源模式](backend/app/orchestration/source_mode.py)，同一条路径可以混排。教材课必须带齐教材和小节 ID；AI 编写的课来源必须为空，正文出现教材或页码引用会被拒绝。找不到教材的主题自动记入 `KnowledgeGap`，供管理员补书。

写成长报告时，[智能体](ai-gateway/src/ai/growthReport.ts)最多读 6 次证据，而且只有只读工具。后端再核对引用 ID，并拒绝证据里没有的数字：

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

<sub>摘自 <a href="backend/app/services/growth_report_service.py#L58-L67"><code>growth_report_service.py</code></a>。它只能查出凭空出现的数字，数字之间的关系是否成立仍要靠引用的证据。</sub>

代码题必须对应讲过代码的小节，网关先查 `code_evidence`，[后端](backend/app/orchestration/agents/quiz.py)入库前再查一次。套话答案的实测得分见[走查表](#七个专业的真实走查)。

### 4. 长任务可以续跑

- 每个小节先写 Markdown，再[并行](ai-gateway/src/chat/resourceAgent.ts)找视频和做动画，最后排版。每个阶段单独存检查点，续跑时直接复用。
- 视频来自外部搜索，失败只影响本小节的视频，讲解和动画照常完成。
- 章节生成有[租约](backend/app/services/course_generation_status_service.py)，网关每 30 秒续期，停止续期 120 秒后释放。租约存在后端进程内存里，后端多进程部署前需要先改成共享存储。
- 教材整理由[独立 worker](backend/app/workers/knowledge_base_worker.py) 执行。它用 `FOR UPDATE SKIP LOCKED` 领取任务，租约 10 分钟，最多尝试 3 次，心跳接入健康检查。

### 5. 三端共用契约样例

**为什么不让三端各写各的 mock？** 以前就是这样。网关的事件格式只在网关单测里，前端单测用手写的事件，两边都通过，接到一起才出错。各写各的 mock，只能证明代码符合作者自己的理解。

现在各端的测试读仓库里的同一批文件，改了一侧的字段，另一侧的测试会失败。[`contracts/sse/`](contracts/sse/README.md) 有 20 份 SSE 样例，18 份录自网关或后端的真实输出，2 份手写。[`contracts/internal/`](contracts/internal/README.md) 有 4 份内部接口 JSON。比对时忽略说明文字这类自由文本，只看帧的顺序和结构化字段。

前端类型由后端的 OpenAPI 生成，CI 重新生成后比对差异。CI 目前只跑后端和前端的测试，网关测试要在本地运行。

## 工程成绩单

<p align="center">
  <img src="docs/readme/benchmarks.svg" alt="优化前后的实测对比，后端四项、前端四项，每行以优化前为满格；数值见下面两张表" width="100%" />
</p>

### 后端性能

| 场景 | 改前 | 改后 |
| :--- | ---: | ---: |
| 35 个请求等待模型或搜索时占用的连接 | — | 0 |
| 知识库 Agent 累计占用连接（5 批，每批 10 个请求） | 5,199 ms | 759 ms（−85.4%） |
| 检查 1,000 个已通过章节 | 783.5 ms，1,000 条 SQL | 10.3 ms，1 条 SQL |
| 切分 6,400 个教材小节 | 874.0 ms | 74.8 ms |
| 100 MiB 上传写盘受阻时，健康检查返回 | 1,040 ms | 35 ms |

<sub>本机 macOS arm64 与 PostgreSQL 18，合成数据。知识库 Agent 用 50 ms 的假搜索，单次请求延迟没有改善（156 → 161 ms）。1,000 章一项带分析器测量。上传一项是人为阻塞写盘的对照实验，从上传开始计时，含 30 ms 心跳观察，不代表磁盘速度。方法见<a href="docs/backend/backend-performance-profile.md">性能记录</a>。</sub>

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

[CI](.github/workflows/production.yml) 运行后端与前端检查，验证 Alembic 从空库、当前库和旧库升级，用 ShellCheck 检查脚本，再启动整套容器做冒烟测试。[`deploy/bin/`](deploy/bin/) 有 12 个生产脚本，覆盖初始化、部署、备份、恢复、回滚、证书和数据迁移。

## 快速开始

| 层 | 技术 |
| :--- | :--- |
| 前端 | React 18、TypeScript、Vite 6、Framer Motion 12、View Transitions、Paper Shaders |
| AI 网关 | Node.js 22、Hono、LangGraph.js、Pi Agent |
| 后端 | Python 3.11+、FastAPI、SQLModel、Alembic |
| 数据与任务 | PostgreSQL 18、JSONB、独立 worker |
| 契约与测试 | OpenAPI、SSE 样例、pytest、Vitest、Playwright、axe |
| 部署 | Docker Compose、Nginx、GitHub Actions |

本地需要 Node.js 22.19+、Python 3.11+、[uv](https://docs.astral.sh/uv/getting-started/installation/) 和 PostgreSQL 18。数据库建好后，在三个终端里分别启动：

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

不需要全局模型密钥。登录后在“模型配置”页添加自己的服务商和模型，AI 功能就能使用。

<details>
<summary>首次安装：数据库、环境变量、演示账号和知识库 worker</summary>
<br />

**1. 安装 PostgreSQL 并建库**（macOS 示例）

```bash
brew install uv postgresql@18 && brew services start postgresql@18
```

```bash
git clone https://github.com/innovationpuls-creator/mutiagent.git && cd mutiagent
```

```bash
psql postgres -c "CREATE USER mutiagent WITH PASSWORD 'mutiagent'" -c "CREATE DATABASE mutiagent OWNER mutiagent"
```

**2. 环境变量**

开发环境的默认值已经对齐，按上面的方式建库时，后端不用写 `.env`。需要修改时新建 `backend/.env`：

| 变量 | 说明 |
| :--- | :--- |
| `DATABASE_URL` | 默认 `postgresql://mutiagent:mutiagent@localhost:5432/mutiagent` |
| `JWT_SECRET` | 必须与网关一致 |
| `INTERNAL_API_TOKEN` | 必须与网关一致 |
| `AI_GATEWAY_URL` | 默认 `http://127.0.0.1:8100` |
| `MODEL_SECRET_ENCRYPTION_KEY` | 加密用户的模型凭据；开发环境有默认值，生产环境必填 |

网关的变量见 [`ai-gateway/.env.example`](ai-gateway/.env.example)。其中 `WEB_SEARCH_*` 可选，不填时知识库 Agent 会提示联网搜索不可用。

**3. 演示账号**

后端首次启动会创建 `demo@mutiagent.local`，密码 `demo123456`，仅供本地使用。

**4. 知识库 worker**（只有整理教材时需要）

```bash
cd backend && uv run python -m app.workers
```

</details>

<details>
<summary>常见问题</summary>
<br />

| 现象 | 处理 |
| :--- | :--- |
| 接口因缺列返回 500 | 在 `backend/` 运行 `uv run alembic upgrade head`，拉取新代码后也要运行 |
| 提示尚未配置可用的个人模型 | 在“模型配置”页添加服务商，并选好主力模型 |
| 网关与后端互相返回 401 或 403 | 检查两边的 `JWT_SECRET` 和 `INTERNAL_API_TOKEN` 是否一致 |
| 小节显示暂无视频 | 视频检索依赖外部搜索，未配置时会跳过，不影响讲解和动画 |

</details>

<details>
<summary>提交前运行的检查</summary>
<br />

```bash
cd backend && uv run ruff check app tests && uv run pytest -q
```

```bash
cd ai-gateway && npm run typecheck && npm test
```

```bash
cd frontend && npx biome check . && npm test && npm run build
```

后端测试需要能连接 PostgreSQL。

</details>

服务器部署见 [Docker 生产部署指南](docs/deployment/docker-production.md)。

## 文档与目录

```text
frontend/     React 应用，动效框架在 src/lib/motion 与 src/lib/ai-action
ai-gateway/   TypeScript AI 网关：对话图、智能体、模型路由
backend/      FastAPI 数据后端、Alembic 迁移、知识库 worker
contracts/    三端共用的 SSE 与内部接口样例
deploy/       Nginx、生产脚本与部署测试
docs/         设计、架构、测试与部署文档
.github/      CI 工作流
```

| 主题 | 文档 |
| :--- | :--- |
| 产品 | [产品说明](PRODUCT.md) · [项目概览](docs/project-overview.md) |
| AI 与后端 | [Agent 逻辑](docs/backend/agent逻辑.md) · [后端技术栈](docs/backend/backend-tech-stack.md) · [TS/Pi 重构设计](docs/backend/ts-pi-agent-redesign.md) · [性能记录](docs/backend/backend-performance-profile.md) |
| 接口与数据 | [业务接口](docs/api-specs/API-业务接口.md) · [成长报告接口](docs/api-specs/API-成长报告.md) · [认证接口](docs/api-specs/API-认证接口.md) · [表结构](docs/database/数据库表结构.md) |
| 前端设计 | [动效与 AI 动作框架](docs/ui-design/12-动效与AI动作框架.md) · [验收标准](docs/ui-design/13-动效与AI动作框架验收标准.md) · [首页与登录页](docs/ui-design/14-首页Hero与登录页.md) · [颜色系统](docs/ui-design/01-颜色系统.md) |
| 验证 | [多专业走查](docs/testing/多专业新用户真实走查-结果-2026-12-22.md) · [叶茂走查](docs/testing/叶茂生成真实走查-结果-2026-12-14.md) · [学生关键流程验收](docs/process/12-学生关键流程验收.md) |
