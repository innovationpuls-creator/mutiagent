# Mascot

AI 角色：AI 的动作从它这里出发，结果也从它这里送到。

- **用在**：AI 对话入口、登录页、学生端舞台。每屏最多一个。
- **不用在**：和 AI 无关的装饰、空状态配图。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `mode` | `follow` `happy` `worried` `cover` | 跟着看、完成、出错、输密码时捂眼。默认 `follow` |
| `size` | `lg` 136px、`stage` 112px、`md` 88px、`perch` 88px | 默认 `lg`；窄屏上 `stage` 和 `perch` 变成 64px |
| `look` | `left` `right` `up` `down` 及四个斜向 | 固定看向一侧，例如主按钮 |
| `lookAt` | `{ x, y }` | 看向某个位置，例如正在长出来的内容。用视口坐标，取自 `getBoundingClientRect()`；写了 `look` 时不起作用 |
| `still` | 布尔 | 关掉眨眼和浮动，默认 `false`；学生端舞台上写 `true` |

```jsx
<Mascot size="stage" look="right" still />
```

**不用 React**：尺寸换 `lp-mascot--` 后面的词，朝向改 `--look-dx`、`--look-dy`（-1 到 1）。静态写法只有平视的眼睛；要笑、担心、捂眼，在空元素上用 `ReactDOM.createRoot` 挂 `OneTree.Mascot`。

```html
<div class="lp-mascot lp-mascot--perch" data-still data-look="left" style="--look-dx: -1; --look-dy: 0" aria-hidden="true"><span class="lp-mascot-glow"></span><span class="lp-mascot-body"><span class="lp-mascot-eyes"><span class="lp-mascot-eye lp-mascot-eye--l"><i></i></span><span class="lp-mascot-eye lp-mascot-eye--r"><i></i></span></span></span></div>
```

**外观**：完整的玻璃质感只给它。其他东西用哑光面 `.brand-matte`。

**动效**：视线用弹簧跟随，最远偏离身体宽度的 9%。只在完整档位跟随；减少动效时保留表情。

**无障碍**：纯装饰，对读屏隐藏。它表达的状态必须同时用文字写出来。
