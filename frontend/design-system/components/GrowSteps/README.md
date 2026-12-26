# GrowSteps

AI 分几步生成一块内容时，在内容最终的位置显示每一步走到哪了。

- **用在**：生成章节、路径、成长报告。
- **不用在**：几百毫秒就回来的请求（用 `FeedbackState` 的 `loading`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `title` | 字符串 | 正在做什么、完成了几步，读屏会念 |
| `steps` | `{ id, label, state, text?, icon?, action? }[]` | `action` 是这一步的按钮，失败时放 `<Button variant="secondary" size="sm">重试</Button>` |
| `paused` | 布尔 | 没开始的步骤改写成“等待继续” |

`state` 五种：`seed` 排队、`growing` 进行中、`ready` 完成、`failed` 失败、`skipped` 跳过。

```jsx
<GrowSteps title="正在生成 2.1 · 1/4 步" steps={steps} />
```

失败只改出错的那一行，用中文写原因，用 `action` 在同一行给重试。整个过程的写法见 `AiAction`。
