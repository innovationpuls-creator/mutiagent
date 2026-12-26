# Button

所有能点的动作都用它，文字写清楚点了会发生什么。

- **用在**：发起、提交、前往下一步。一屏只放一个 `primary`。
- **不用在**：切换内容（用 `Tabs`）、展开收起（用 `Fold`）、交卷这类不能误触的提交（用 `SlideToSubmit`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `variant` | `primary` `secondary` `ghost` `danger` `icon` `dark` | 默认 `primary`；`dark` 在纸面和深色面板上都能用，一屏最多一个。招牌背景上的主按钮用它 |
| `size` | `lg` `md` `sm` | 56、44、36px 高，默认 `md`。`lg` 只给首屏和答题的主按钮 |
| `loading` | 布尔 | 文字换成“处理中”，再点没有反应，焦点留在按钮上 |
| `icon` | 元素 | 只给 `icon` 款和方向箭头；动作按钮不加装饰图标 |
| `disabled` | 布尔 | 不能点，旁边写一行原因 |
| 子元素 | 文字 | 必填（`icon` 款除外），写动作 |

其余属性和 `ref` 传给原生 `<button>`。`type` 默认 `button`，提交表单的那个要写 `type="submit"`。

```jsx
<Button onClick={generate}>生成本章内容</Button>
<Button variant="icon" aria-label="下一节" icon={<icons.ChevronRight />} />
```

**动效**：动词 `press`。悬停上移 1px，按下缩到 98%，弹簧回位。减少动效时只变颜色。

**不用 React**：`<button class="button button-primary ot-press">继续学习</button>`，类名是 `button-` 加款式名，大号加 `button-lg`，小号加 `button-sm`。

**无障碍**：`icon` 款必须写 `aria-label`。禁用时在旁边写一行原因。`danger` 后面要接 `ConfirmDialog`，文字写清楚会删掉什么。
