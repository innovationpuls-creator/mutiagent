# ConfirmDialog

做不可撤销的事之前，再问一次。

- **用在**：删除、覆盖、放弃没保存的内容。
- **不用在**：能撤销的动作（直接做，再给撤销）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `isOpen` / `onClose` | 布尔 / 函数 | 必填，受控 |
| `onConfirm` | 函数 | 必填。它不会自己关对话框：做完后把 `isOpen` 设为 `false`；失败时把原因写进 `description` |
| `title` | 字符串 | 写成问句，点名对象：“删除‘高等数学’？” |
| `description` | 文字 | 会失去什么、能不能恢复 |
| `confirmLabel` | 字符串 | 写动作（“删除”），不写“确定” |
| `cancelLabel` | 字符串 | 默认“取消” |
| `destructive` | 布尔 | 确认按钮用危险款，点遮罩不关闭 |
| `busy` | 布尔 | 执行中两个按钮都不能点，Esc 也关不掉 |

```jsx
<ConfirmDialog isOpen={open} destructive title="删除“高等数学”？"
  description="已生成的 12 章内容和测验记录会一起删除，不能恢复。"
  confirmLabel="删除" onConfirm={remove} onClose={close} />
```

一直渲染，用 `isOpen` 控制，不要条件渲染，否则没有关闭动画。

动效和 `Dialog` 相同。`destructive` 时读屏会直接念出后果。
