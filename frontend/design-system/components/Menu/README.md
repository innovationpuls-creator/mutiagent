# Menu

一个按钮加几个选项，选项从按钮的角展开。

- **用在**：换来源、换模型、几个次要操作。
- **不用在**：表单里选一项（用 `SelectField`）、2 到 5 个常用切换（用 `Tabs`）、要填内容（用 `Dialog`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `label` | 字符串 | 按钮文字 |
| `items` | `{ value, label, disabled? }[]` | 最多七项 |
| `onSelect` | 函数 | 选中后菜单收起 |
| `value` | 字符串 | 给了就是单选，当前项带勾 |
| `align` | `start` `end` | 和按钮左边或右边对齐 |

```jsx
<Menu label="换一个来源" items={sources} value={source} onSelect={setSource} />
```

**动效**：动词 `grow`。从 96% 展开并落位 4px，收起比展开快。

**键盘**：向下键打开，上下键移动，Esc 收起，焦点回到按钮。

**不用 React 写界面的页面**：放一个空的 `<span id="more"></span>`，挂一个菜单上去，页面其余部分照旧。

```js
const more = ReactDOM.createRoot(document.getElementById("more"));
more.render(React.createElement(OneTree.Menu, {
  label: "更多",
  align: "end",
  items: [{ value: "name", label: "按名称排列" }],
  onSelect: (value) => sortBy(value),
}));
```

菜单里要放别的内容时，用 `Unfold` 自己搭：放在 `framer.AnimatePresence` 里，`from` 写按钮在面板的哪个角（`top left` 等），同时写 `id`、`role` 和 `aria-label`。
