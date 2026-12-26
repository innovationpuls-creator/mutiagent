# Dialog

需要停下来处理的一件事：填几项信息、看一段依据。

- **用在**：打断当前操作也合理的事。
- **不用在**：提示一句话（写在原处）、只问是否继续（用 `ConfirmDialog`）、边看边改（用 `Drawer`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `isOpen` / `onClose` | 布尔 / 函数 | 受控；Esc、点遮罩、关闭按钮都会调用 `onClose` |
| `title` | 文字 | 没有标题时必须给 `ariaLabel` |
| `size` | `compact` `default` `wide` | 最宽 480、640、1120px，默认 `default` |
| `surface` | `light` `dark` | 默认 `light` |
| `footer` | 元素 | 主按钮放最右 |
| `closeOnBackdrop` | 布尔 | 填了内容、丢了可惜时设为 `false` |
| `showCloseButton` | 布尔 | 默认显示；隐藏时 `footer` 里要有关闭的按钮 |
| `initialFocusRef` | ref | 打开后焦点放在哪里，默认标题 |
| 子元素 | 任意 | 必填，正文 |

```jsx
<Button onClick={() => setOpen(true)}>填写侧重点</Button>
<Dialog isOpen={open} onClose={close} title="这一章想重点学什么" footer={…}>…</Dialog>
```

一直渲染，用 `isOpen` 控制，不要条件渲染，否则没有关闭动画。

**动效**：动词 `rise`。打开时拿着焦点的按钮长成对话框（220 到 320ms），关闭时从此刻的样子缩回那个按钮（最多 180ms），关到一半可以再点开。用脚本打开、找不到按钮时只淡入。外面包了 `PageStage` 时，页面同时缩到 98.5%。

**不用 React**：`OneTree.openDialog({ title, content })`，在按钮的点击事件里调用，返回 `{ close }`。`content` 是纯文字，或页面上的一个元素（关闭后放回原处）。带 `onConfirm` 就是确认框，这时要写 `confirmLabel`。

**无障碍**：焦点移进标题并留在里面，关闭后回到按钮。叠了两层时 Esc 只关最上面那层。
