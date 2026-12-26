# AI Gateway AGENTS.md

Hono + LangGraph.js + Pi SDK。所有模型调用、提示词和 Agent 都在这里。这个服务不连数据库，读写数据统一走 `src/backendClient.ts`。

## Agent

- 对话流程在 `src/chat/graph.ts`，主管的路由在 `src/chat/supervisor.ts`。
- **能不能用某个工具由代码决定**：主管的可用工具由 `gatedToolNames` 按学生的阶段算出，不靠提示词禁止。新增工具时先想清楚哪个阶段可以用。
- 用 `runAgent`（`src/chat/agentRunner.ts`）运行 Agent。它统一限制轮数，并在提示词末尾加上共用的文风规则，各提示词不用重复写。
- 需要入库的结果用工具参数提交，由代码和后端校验；不合格时把原因返回给模型修改。不要从自由文本里解析数据。

## 模型

- 模型由用户自己配置，按场景选择（`src/models/types.ts` 的 `SCENES`）。通过 `src/models/runtime.ts` 取模型，不要写死厂商或模型名，也不要绕开它直接请求；备用模型和用量记录都在那里。
- 模型不一定能看图，处理图片前先判断能力（`modelAcceptsImages`）。

## 输出和错误

- SSE 的事件名和格式在 `src/sse.ts`。改动帧结构时，前端和 `contracts/sse/` 要一起改。
- 给用户看的错误用 `src/errors.ts` 里的类型。不要把上游的原始报错、密钥或令牌写进响应和日志。
- 客户端断开后要停止生成，把中止信号一路传给模型和工具。

## 测试

- 用 `test/helpers.ts` 的假后端和 `test/mockUpstream.ts` 的假模型，不请求真实服务。
- `evals/` 会调用真实模型并消耗用户额度，运行前必须得到用户同意。
- 这里的 Biome 只做 lint，没有开启格式化。提交前运行 `npm run typecheck && npm run lint && npm test`。
