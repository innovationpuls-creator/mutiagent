# StatFigures

并排放几个统计数字，说明在上、数字在下。

- **用在**：两到八个互相独立的数。
- **不用在**：完成的比例（用 `ProgressRing`）、逐行比较的数据（用 `DataTable`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `items` | `{ key, label, value, unit?, total?, text? }[]` | `value` 为 `null` 显示“—”；`text` 用于已经写好格式的数 |
| `compact` | 布尔 | 一排七八个数时用小一号 |
| `label` | 字符串 | 整组的读屏名称 |

```jsx
<StatFigures label="学习统计" items={[
  { key: "passed", label: "通过的章节", value: 12, total: 32, unit: "章" },
]} />
```

列与列之间靠留白分开，不画竖线，也不给每个数字套卡片。

**动效**：第一次出现时从 0 数到当前值，之后从旧值数到新值，720ms。每一位等宽，整行不抖。读屏直接念最终值。

**不用 React**：`<dl class="stat-figures"><div class="stat-figure"><dt>通过的章节</dt><dd><strong>3</strong><small>/ 12 章</small></dd></div></dl>`
