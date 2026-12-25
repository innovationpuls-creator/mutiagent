# Fold

展开和收起一段内容，全站只用这一套。

- **用在**：目录、出处和依据、高级选项。
- **不用在**：必须看到的内容（直接展示）、内容很长（换页或用 `Surface`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `open` | 布尔 | 受控；首次出现不播放 |
| `triggerRef` | ref | 展开它的按钮，收起时焦点会还回去 |

`FoldArrow` 是配套的箭头，展开朝下、收起朝右。

```jsx
<div>
  <button ref={btn} aria-expanded={open} onClick={toggle}>第 1 章 <FoldArrow open={open} /></button>
  <Fold open={open} triggerRef={btn}>…</Fold>
</div>
```

按钮和 `Fold` 要有自己的一层父元素，它的邻居负责让位。

**不用 React**：写原生 `<details>`，页面上调用一次 `OneTree.installFold()`。

**动效**：高度一次改到位，下面的内容从旧位置滑到新位置（展开 240ms；收起共 240ms，内容先淡 80ms，下面的晚 60ms 开始让位），展开的内容淡入，收起的先淡掉。中途再点从当前位置接着走。
