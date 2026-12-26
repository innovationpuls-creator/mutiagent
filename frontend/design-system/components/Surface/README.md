# Surface

让一个控件自己长成一块表面，关闭时缩回去变回它。

- **用在**：测验、AI 对话、测验结果，这些有明确来处、内容较多的浮层。
- **不用在**：标准的表单对话框（用 `Dialog`，动效相同，起点自动取当前按钮）、提示信息。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `open` / `onClose` | 布尔 / 函数 | 受控。关到一半再打开，会从此刻的样子长回去 |
| `origin` | 字符串 | 起点控件上写 `{...originProps("同一个编号")}`。滑动提交写 `<SlideToSubmit origin="同一个编号">` |
| `title` | 字符串 | 必填 |
| `busy` | 布尔 | 提交中设为 `true`：关不掉，避免丢结果 |
| `size` | `compact` `default` `wide` | 480、640、1120px |
| `footer` | 元素 | 主按钮放最右 |
| 子元素 | 任意 | 必填，正文 |

```jsx
<Button {...originProps("quiz")} onClick={open}>章节测验</Button>
<Surface open={isOpen} origin="quiz" title="章节测验" onClose={close}>…</Surface>
```

一直渲染，用 `open` 控制，不要条件渲染，否则没有关闭动画。

**动效**：动词 `rise`。起点控件和表面第一帧完全重合；只动 `transform` 和 `opacity`；外面有 `PageStage` 时页面同时缩到 98.5%。同一时刻只有一个大动作，占不到时改为淡入。

**无障碍**：打开后焦点移到标题并留在里面，Esc 和点遮罩关闭，关闭后回到起点控件。这些已经写好，不用自己加。叠了两层时 Esc 只关最上面那层。
