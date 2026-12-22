# 动效与物理

> 核心方向：柔、可预期、可打断。动效像一次深呼吸，不像工具软件的快速弹跳；任何时候改主意，都从当前位置和速度继续。
>
> 动效的整体框架（动词表、幅度阶梯、页面反应、性能档位）见 `12-动效与AI动作框架.md`，逐条验收见 `13-动效与AI动作框架验收标准.md`。

---

## 硬规则

- 动画只允许改变 `transform` 和 `opacity`。
- 禁止动画改变 `width`、`height`、`top`、`left`、`margin`、`padding`、`border-radius` 等布局属性。
- 所有动效必须提供 `prefers-reduced-motion` 降级。
- 位移、缩放类运动默认使用 `springTokens`（`src/styles/motion-tokens.ts`）中的**临界阻尼弹簧**：不过冲，并且可以中途反向而不跳。
- 只有物理接触类动作（按压 `press`、表面落地 `land`、内容生长 `grow`）允许一次肉眼几乎不可见的轻微回弹（过冲 ≤ 4%，回摆 ≤ 1 次）。
- 纯透明度渐变和循环呼吸继续用 tween。
- 组件不直接写时长和曲线，通过 `lib/motion` 的动词取得过渡参数（架构测试 AR-1 检查）。
- 微交互要轻，不制造晃动、抖动。
- **不挡点击。** 任何动画进行中，看得见的控件都点得到：换页时导航照常可点，浮层一开始关闭就放开身后的页面。
- **有来处，也有去处。** 从被按下的控件展开，沿原路收回；换标签从标签所在的方向进来。
- **不先空等再跳。** 展开收起时，下方内容和动画一起开始让位。

## 日常操作的时长上限

每天要做很多次的操作，动画不能让人等。下表是动画本身的时长上限；从按下到动画结束另加几帧准备时间（实测 20～80ms），不含接口时间。

| 操作 | 上限 | 说明 |
| --- | --- | --- |
| 按压反馈 | 120ms | `--duration-instant` |
| 悬停、选中 | 180ms | `--duration-fast` |
| 主导航标签之间 | 240ms | 全程可再点，停在最后点的那一页 |
| 进入课程、测验 | 320ms | 从按下的控件展开（300ms） |
| 返回 | 320ms | 缩回来处（280ms） |
| 打开浮层 | 300ms | 画像、今日推荐、测验结果、AI 对话、Dialog |
| 打开目录抽屉 | 350ms | `reveal`，打开途中就点得到关闭按钮 |
| 关闭浮层、抽屉 | 200ms | 第一帧起就不挡点击 |
| 展开 / 收起 | 240ms / 250ms | `Fold`、`<details>`；下方内容同时让位 |
| 换页等待数据 | 120ms | 到时先进页面，显示占位 |

登录进入萌芽、学完一章进入成森这类里程碑，以及首屏叙事不在此列。

---

## Easing Tokens

| Token | 值 | 质感 | 用途 |
| --- | --- | --- | --- |
| `--ease-editorial` | `cubic-bezier(0.25, 1, 0.5, 1)` | 纸面浮现 | 内容入场、列表出现 |
| `--ease-lazy` | `cubic-bezier(0.33, 1, 0.68, 1)` | 轻柔减速 | hover、focus、轻反馈 |
| `--ease-flip` | `cubic-bezier(0.64, 0, 0.35, 1)` | 厚纸翻页 | 路由切换、共享元素 |
| `--ease-breathe` | `ease-in-out` | 呼吸循环 | 光晕、等待状态 |

---

## Duration Tokens

| Token | 值 | 用途 |
| --- | --- | --- |
| `--duration-instant` | `120ms` | 按压、瞬时退场 |
| `--duration-fast` | `180ms` | 悬停、选中、关闭浮层 |
| `--duration-route-student` | `240ms` | 学生端换标签、高亮块、展开 |
| `--duration-reveal` | `760ms` | 内容入场 |
| `--duration-route` | `980ms` | 路由转场 |
| `--duration-flip` | `1200ms` | 3D 翻页 |
| `--duration-breathe` | `4200ms` | 循环呼吸 |

---

## CSS 基线

```css
:root {
  --ease-editorial: cubic-bezier(0.25, 1, 0.5, 1);
  --ease-lazy: cubic-bezier(0.33, 1, 0.68, 1);
  --ease-flip: cubic-bezier(0.64, 0, 0.35, 1);
  --ease-breathe: ease-in-out;

  --duration-instant: 120ms;
  --duration-fast: 180ms;
  --duration-route-student: 240ms;
  --duration-reveal: 760ms;
  --duration-route: 980ms;
  --duration-flip: 1200ms;
  --duration-breathe: 4200ms;
}
```

---

## 标准动作

### Lazy Hover

```css
.interactive-lazy {
  transition:
    transform var(--duration-fast) var(--ease-lazy),
    opacity var(--duration-fast) var(--ease-lazy);
}

.interactive-lazy:hover {
  transform: translateY(calc(var(--space-4) * -1)) scale(1.01);
}

.interactive-lazy:active {
  transform: translateY(0) scale(0.995);
  transition-duration: var(--duration-instant);
}
```

### Editorial Reveal

```css
.editorial-reveal {
  opacity: 0;
  transform: translateY(var(--space-16));
}

.editorial-reveal[data-visible='true'] {
  opacity: 1;
  transform: translateY(0);
  transition:
    opacity var(--duration-reveal) var(--ease-editorial),
    transform var(--duration-reveal) var(--ease-editorial);
}
```

### Breathing

```css
.breathing {
  animation: breathe var(--duration-breathe) var(--ease-breathe) infinite alternate;
}

@keyframes breathe {
  from { transform: scale(0.98); opacity: 0.72; }
  to { transform: scale(1.03); opacity: 0.9; }
}
```

---

## 弹簧令牌

| 令牌 | visualDuration / bounce | 用途 |
| --- | --- | --- |
| `settle` | 0.22s / 0 | 默认：位置、选中态、局部展开 |
| `land` | 0.30s / 0.06 | 表面落地：测验升起、结果送达 |
| `press` | 0.10s / 0.06 | 按压与回弹 |
| `gaze` | 0.18s / 0 | AI 视线、导航透镜 |
| `leave` | 0.12s / 0 | 退场，比进入快 |
| `grow` | 0.34s / 0.06 | 内容原地生长、新叶 |

这些数值由 `src/lib/motion/motion.test.ts` 用 framer-motion 自己的弹簧求解器逐毫秒验证，必须满足验收标准 MQ 4.1 的落定时间与过冲上限；调整数值时测试会给出实测结果。

## Framer Motion 映射（tween，仅用于透明度与长节奏）

```ts
export const motionTokens = {
  editorial: { duration: 0.76, ease: [0.25, 1, 0.5, 1] },
  instant: { duration: 0.12, ease: [0.33, 1, 0.68, 1] },
  fast: { duration: 0.18, ease: [0.25, 1, 0.5, 1] },
  routeStudent: { duration: 0.24, ease: [0.25, 1, 0.5, 1] },
  // 只给低频的抽屉滑入，不用于日常控件
  lazy: { duration: 0.42, ease: [0.33, 1, 0.68, 1] },
  route: { duration: 0.98, ease: [0.64, 0, 0.35, 1] },
} as const;
```

使用示例：

```tsx
<motion.section
  initial={{ opacity: 0, y: 16 }}
  animate={{ opacity: 1, y: 0 }}
  exit={{ opacity: 0, y: -16 }}
  transition={motionTokens.editorial}
/>
```

---

## 骨架屏

骨架屏不做左右扫光。使用低频透明度呼吸，避免制造焦虑。

```css
.skeleton {
  background: var(--color-surface-inset);
  border-radius: var(--radius-md);
  animation: skeleton-breathe var(--duration-breathe) var(--ease-breathe) infinite alternate;
}

@keyframes skeleton-breathe {
  from { opacity: 0.56; }
  to { opacity: 0.86; }
}
```

---

## Reduced Motion

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: opacity var(--duration-instant) ease !important;
    transform: none !important;
    scroll-behavior: auto !important;
  }
}
```
