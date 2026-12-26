# ProgressRing

用一道或几道环表示完成了多少。

- **用在**：画像完成度、测验通过率、一门课的几项进度。
- **不用在**：AI 生成的实时进度（用 `GrowSteps`）、需要精确比较的数据（用数字或条形）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `rings` | `{ key, value }[]` | `value` 是 0 到 1；最多三道 |
| `stroke` | 数字 | 环宽，按 100 宽的画布算，默认 10 |
| `sweep` | 布尔 | 所在卡片自己有进场时设为 `false` |
| `className` | 字符串 | 尺寸和颜色的样式变量写在这个类名上 |
| 子元素 | 任意 | 放在环心，一般是数字 |

尺寸和颜色用样式变量给：`--ring-size`、`--ring-track`、`--ring-fill`。多道环用 `[data-ring="键"]` 分别上色。

```jsx
<ProgressRing className="ring" rings={[{ key: "quiz", value: 0.72 }]}>72%</ProgressRing>
```

**动效**：填充弧从后方 60° 转到位并淡入，760ms；多道环依次晚 80ms。

**无障碍**：图形对读屏隐藏，旁边或环心必须有数字。
