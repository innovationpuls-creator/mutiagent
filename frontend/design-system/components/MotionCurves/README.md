# MotionCurves

位移和缩放只用这五根弹簧，翻页另用一条慢起慢停的曲线。参考页，不是组件：自己写 CSS 或 framer-motion 动画时查。横轴统一到 900ms，长短可以直接比较。

| 令牌 | 视觉时长 / 回弹 | 动词 |
| --- | --- | --- |
| `press` | 0.10s / 0 | `press`、`shake` |
| `leave` | 0.12s / 0 | 大多数退场 |
| `settle`（`gaze` 同值） | 0.20s / 0 | `reveal`、`travel`、`gaze` |
| `land` | 0.32s / 0.22 | `rise`、`arrive`，会轻轻过头一次 |
| `grow` | 0.36s / 0 | `grow` |
| `ease-turn` | 0.82s | `turn` |

视觉时长是看上去到位的时间，停稳要更久一点，图上写的是停稳的时长。

在 React 里用 `springTokens.settle`，中途改变目标会带着当前速度继续。在 CSS 里成对使用：

```css
animation: enter var(--spring-settle-duration) var(--spring-settle) backwards;
```

透明度、颜色和循环呼吸用 `duration-*` 配 `ease-*`，不用弹簧。
