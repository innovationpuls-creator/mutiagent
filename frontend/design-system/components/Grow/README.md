# Grow

AI 生成的内容在它最终的位置长出来。

- **用在**：生成好的小节、卡片、路径上的一站。
- **不用在**：普通列表加载（直接显示）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `from` | 数字 | 从多大开始，默认 0.96 |
| `className` | 字符串 | 加在外层 |
| 子元素 | 任意 | 必填，长出来的内容 |

```jsx
<framer.AnimatePresence>
  {sections.map((s) => <Grow key={s.id}>…</Grow>)}
</framer.AnimatePresence>
```

放在 `AnimatePresence` 里，移除时会缩回去。`OneTree.framer` 里有现成的一份。

**动效**：动词 `grow`，弹簧 `grow`；退场用更短的 `leave`。一次长出很多块时用 `OneTree.stagger`：前 12 块依次长出，其余跟最后一批一起淡入。

**不用 React**：加类名 `ot-grow`；成组时父元素加 `ot-stagger`。
