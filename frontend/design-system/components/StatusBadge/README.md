# StatusBadge

标出一样东西现在处于什么状态。

- **用在**：课程、章节、任务的状态词。
- **不用在**：分类、时间、编号这类纯信息（直接写文字）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `variant` | `whisper` `pill` | 默认圆点加文字；`pill` 是胶囊，只放在没有外框的地方 |
| `tone` | `neutral` `accent` `success` `warning` `error` `info` | 默认 `neutral`。`accent` 只给正在学的那一项，绿色只表示学完 |
| `surface` | `light` `dark` | 深色面板上用 `dark` |
| `showDot` | 布尔 | `whisper` 默认显示，`pill` 默认不显示。圆点只是辅助，状态必须写成文字 |

```jsx
<StatusBadge tone="success">学完了</StatusBadge>
```

状态变化时用 `OneTree.swapText` 换里面那段文字，不要传整个徽标，否则圆点会丢；不做别的动画。

**不用 React**：`<span class="ui-status-badge" data-variant="whisper" data-tone="success"><span class="ui-status-dot"></span><span>学完了</span></span>`
