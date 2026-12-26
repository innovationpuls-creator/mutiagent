# Drawer

从右侧滑入的编辑面板，主要给管理端用。

- **用在**：对着列表逐条编辑、看一条记录的详情。
- **不用在**：学生端的测验、对话（用 `Surface`，从按钮长出来）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `isOpen` / `onClose` | 布尔 / 函数 | 受控 |
| `title` | 文字 | 必填 |
| `headerActions` / `footer` | 元素 | 保存放在 `footer` 最右 |

```jsx
<Drawer isOpen={open} onClose={close} title="编辑章节" footer={…}>…</Drawer>
```

**动效**：滑入约 320ms 到位，滑出 220ms；减少动效时淡入淡出。退场一开始就能点到身后的页面，焦点回到打开它的按钮。
