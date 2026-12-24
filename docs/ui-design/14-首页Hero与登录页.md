# 首页 Hero 与登录页

> 首页（`/`）和登录页（`/login`）是两个页面。首页像学习产品的官网：AI 角色当主角，一句短标题，一个主按钮，下面一排真实界面。登录页只做登录：渐变背景、居中的登录卡、卡上趴着同一个 AI 角色。
> 保留暖色品牌（`01` 颜色、`06` 晨光与纸面、`08` 深色面板）。画面讲产品，文字只留一句：每屏一个短标题，不放段落和功能清单，不编数字和评价。

---

## 借鉴了什么

| 来源 | 学到的做法 | 用在哪 |
|---|---|---|
| Duolingo、Headspace | 学习类产品把品牌角色当主角，首屏几乎只有角色、一句话、一个按钮 | 首屏正中是产品里本来就有的 AI 角色（右下角那双眼睛），眼睛跟着指针看 |
| Brilliant | 首屏下方一排真实题目卡沿弧线排开 | 五个阶段的真实界面沿弧线排开，缓慢摆动 |
| Stripe、Raycast、Linear | 一个招牌视觉做到极致，其余全部克制 | 满屏缓慢流动的暖色网格渐变是唯一的招牌效果；不叠极光、流光、网格 |
| Vercel、Duolingo、Linear 的登录页 | 登录页只放标志、标题、表单，居中 | 登录页去掉介绍文字，只有一张卡 |
| 社区常见的“小雪人登录框” | 角色看着你输入，输密码时捂眼 | 登录卡上方的 AI 角色：账号框里眼睛跟着光标，密码框时捂眼，出错时担心，成功时笑眯眼 |

开源依赖：网格渐变用 [Paper Shaders](https://github.com/paper-design/shaders)（`@paper-design/shaders-react`，仓库 LICENSE 为 Apache-2.0，零依赖）。React Bits 等组件库是 MIT + Commons Clause，只作参考，不引入。

---

## Design Decisions

- **Anchor / recipe**：Headspace meditation / warm humanist，做到产品官网那一档质感。
- **Narrative role**：首页只回答“这是什么”；登录页只回答“从哪进去”。
- **主角**：AI 角色（`pages/landing/Mascot.tsx`，玻璃质感圆角方块 + 两只眼睛，笑脸复用 `AiEyes` 的 `HappyFace`）。
- **Visual temperature**：暖。纸面底上一层流动的网格渐变（`WarmField.tsx`），颜色来自 `.lp-root` 的 `--lp-field-1..5`；登录页与收尾卡用更静、更浅的 `quiet` 变体。
- **Capacity**：首页三屏。
  - 第一屏：角色、两行短标题、一句说明、主按钮 + 文字链接、五张真实界面的弧。
  - 第二屏：“每一节，都一步一步讲清楚。”一扇窗口里播放叶茂的逐步动画（n! 与 2^n 的五步截图），下面五个刻度可点。
  - 第三屏：收尾卡“今天，种下第一棵树。”。
- **Color palette**：首页颜色定义在 `landing.css` 顶部的 `.lp-root`（OKLCH 变量），登录页的少量颜色在 `auth.css` 的 `.auth-page`。Paper Shaders 只认 hex/rgb，所以运行时用 1×1 canvas 把 OKLCH 变量换算成 rgba 再传入。品牌字标用 `--lp-coral-deep`，落在渐变上也满足 4.5:1。
- **Typography**：LXGW WenKai。首页大标题 `clamp(2.3rem, 6.2vw, 6.25rem)`，字距 -0.035em；中文正文 `word-break: keep-all` + `text-wrap: balance`，只在标点处换行。
- **Spacing / Radius / Shadow**：间距全部 `--space-*`；截图窗口圆角约 1.4rem、按钮 `--radius-full`；阴影只用 `--shadow-*`。
- **Motion style**：
  - 进场：角色、标题逐行、说明、按钮依次升起；五张卡从弧心往外依次升起。
  - 环境：渐变缓慢流动，角色轻轻浮动、偶尔眨眼，弧整体 ±3° 摆动。
  - 交互：眼睛跟着指针（弹簧），指针停在“开始学习”上时笑眯眼；卡片悬停上浮；逐步动画窗口滚进视口才自动播放，每步 2.8 秒，刻度按时长填满。
  - 降档：循环动画只在 full 档运行；减少动效时渐变静止（`speed 0`）、不自动播放、一切静止。

---

## 登录页

- 结构：`header`（品牌、返回首页）+ 居中的 `auth-right-surface`（AI 角色 + 登录卡）。页面标题是给读屏的 `h1.sr-only`（“one-tree 登录 / 注册”），卡内保留“欢迎回来”。
- 角色状态（`components/auth/useMascotWatch.ts`）：
  - `follow`：焦点在账号等文本框时，眼睛看向光标位置（canvas `measureText` 估算）。
  - `cover`：焦点在明文隐藏的密码框时捂眼。
  - `worried`：登录失败，且之后还没重新打字。
  - `happy`：登录成功。
- 实现要点：角色用原生 `focusin/input/keyup/click/focusout` 监听，并推到下一帧再改状态。之前用 React 的捕获阶段处理器在同一次派发里改父组件状态，受控输入框会被还原成旧值（打字被清空），这个坑已有 e2e 覆盖。

---

## 验收

- e2e（`e2e/auth.spec.ts`）：三种宽度下首页主按钮在第一屏、真实界面可见、无横向溢出、axe 无违规、无控制台报错；登录页“进入系统”在第一屏；“开始学习”直达注册；点第 5 步窗口换成第 5 步；登录角色输账号看着、输密码捂眼且账号不被清空；减少动效时首页和登录页没有在跑的动画。
- Chromium 的 WebGL 驱动性能提示（“GPU stall due to ReadPixels”）来自浏览器本身，e2e 收集控制台时忽略这一类。
- 性能（1440×900，生产构建，本机 GPU）：首页匀速滚动、登录页聚焦输入，在 1×/4×/6× CPU 降速下帧间隔 p95 都约 18.5ms，没有超过 50ms 的帧和长任务，动效档位保持 full。
- 素材：`frontend/src/pages/landing/shots/` 用生产构建加离线夹具（`frontend/e2e/support/`，课程内容按截图需要补全，不调用模型）拍摄，2026-12-23 按改版后的学生端重拍。五张界面视口 1440×900，存成 2200×1375；五步动画存成 1400×1094，场景内容沿用上一版模型生成的 n! 与 2^n，画面由现在的动画外壳渲染。界面再改版后需要重新截取。
