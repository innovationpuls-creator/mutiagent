# Tabs

在几个并列的内容或筛选条件之间切换。

- **用在**：2 到 5 个同级选项，切换后留在原地。
- **不用在**：前往另一个页面（用导航）、超过 5 项（用 `SelectField`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `items` | `{ value, label, icon?, disabled? }[]` | 标签文字不超过 5 个字 |
| `value` / `onChange` | 字符串 / 函数 | 受控 |
| `ariaLabel` | 字符串 | 必填，说明在切什么 |
| `mode` | `tabs` `segmented` | 切内容面板用 `tabs`；只做筛选用 `segmented` |
| `size` | `md` `sm` | 触屏上用 `md` |

```jsx
<Tabs items={items} value={year} onChange={setYear} ariaLabel="学年" />
```

**动效**：动词 `travel`。底块从旧标签滑到新标签，连点时从当前位置继续。下面的内容用 `Reveal` 加 `key` 换。

**外观**：选中是浅色浮起的底块，不用珊瑚色。珊瑚留给主按钮和正在学的内容。

**无障碍**：`tabs` 用左右方向键切换，Tab 键离开这一组；下面的内容写 `role="tabpanel"` 和 `aria-label`。需要脚本维护选中状态，纯静态页面不要用。
