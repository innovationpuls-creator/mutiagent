# AiAction

AI 动作的写法：发起、生长、暂停、局部失败、重试、落定。它不是组件：按钮用 `Button`，步骤用 `GrowSteps`，阶段用 `aiNextPhase`。

- **用在**：要等几秒以上、可能部分失败的生成。
- **不用在**：很快返回的普通请求（按钮用 `loading`）。

| 阶段 | 按钮 | 内容区 | AI 角色 |
| --- | --- | --- | --- |
| `idle` 还没开始 | “生成本章内容” | 说明会得到什么 | 看向按钮 |
| `submitting` 已提交 | “暂停生成”，马上能撤回 | 出现步骤，全部排队 | 看着请求飞过来，接住 |
| `running` 正在做 | “暂停生成” | 一步一步在原位长出来 | 看向正在长的那一步 |
| `paused` 已暂停 | “继续生成” | 已完成的保留，进行中的退回排队 | 平静 |
| `partial` 有一处没完成 | “重试未完成的小节” | 只有出错那一行变化，写明原因 | 担心，看着没做成的那一步 |
| `failed` 没开始成 | “重试” | 说明原因和怎么办 | 担心 |
| `succeeded` `settled` 完成 | 下一步，例如“章节测验” | 内容本身 | 笑一下 |

状态怎么走由 `aiNextPhase(阶段, 事件)` 决定，返回 `null` 表示这时不该响应这个事件。

```js
const next = OneTree.aiNextPhase(phase, "pause");   // "paused"
if (next) setPhase(next);
```

| 现在 | 事件 → 下一步 |
| --- | --- |
| `idle` | `start` → `submitting` |
| `submitting` | `firstEvent` → `running`；`sendFailed`、`fail` → `failed`；`pause` → `paused` |
| `running` | `succeed` → `succeeded`；`partial` → `partial`；`fail` → `failed`；`pause`、`disconnect` → `paused` |
| `paused` | `resume` → `submitting`，收到第一条进展后再发 `firstEvent` |
| `partial` `failed` | `retry` → `submitting` |
| `succeeded` `partial` | `settle` → `settled` |
| `succeeded` `partial` `failed` `paused` `settled` | `start` → `submitting`，重新生成 |
| `submitting` `running` | `requeue` → `submitting`，排队重试；`decline` → `idle`，这次没开工 |

任何阶段都能 `reset` 回 `idle`。`aiIsActive(阶段)` 在 `submitting` 和 `running` 时返回 `true`。它只管阶段，步骤的状态自己维护：暂停时把 `growing` 改回 `seed`，重试时把 `failed` 改回 `seed`。

**接力**：按下后用 `sendTo` 把请求交给 AI 角色，它接住的同时第一步就开始长，中间不空等；等的时候 AI 看着正在做的那一步。暂停或离开时用 `signal` 撤回，光会飞回按钮；完成时用 `deliver` 让结果从它身上长出来。整段写法见 `Journey`。

**规则**

- 状态留在发起它的地方，不弹全局提示。
- 等待时一定有东西在变，不用整页遮罩，不只放一个转圈。
- 失败只影响那一处。用中文写原因，旁边放重试。
- 重复点击只发一次请求。暂停要立即有反应。
