# Drawer

从右侧滑入的编辑面板，主要给管理端用。

- **用在**：对着列表逐条编辑、看一条记录的详情。
- **不用在**：学生端的测验、对话（用 `Surface`，从按钮长出来）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `isOpen` / `onClose` | 布尔 / 函数 | 受控 |
| `title` | 文字 | 必填 |
| `headerActions` / `footer` | 元素 | 保存放在 `footer` 最右 |
| `kicker` | 文字 | 标题上方的一行小字，写这条记录属于哪里 |
| `initialFocusRef` | ref | 打开后焦点放在哪里，默认标题 |
| 子元素 | 任意 | 必填，太长时在面板里滚动 |

```jsx
<Drawer isOpen={open} onClose={close} title="编辑章节" footer={…}>…</Drawer>
```

一直渲染，用 `isOpen` 控制，不要条件渲染，否则没有关闭动画。

它渲染在原处：写在 `PageStage` 外面，祖先不要有 `transform` 或 `overflow: hidden`。

**动效**：滑入约 320ms 到位，滑出 220ms；减少动效时淡入淡出。退场一开始就能点到身后的页面，焦点回到打开它的按钮。
