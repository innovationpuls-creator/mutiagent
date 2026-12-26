面向大学生的 AI 学习规划系统：画像 → 路径 → 学习 → 测验 → 成长。招牌是一片暖光和一道弧线：弧线就是学习进度，AI 角色站在现在这一步。其余部分是暖色纸面，层级靠字号和留白。

做任何 OneTree 的界面、幻灯片、海报或原型，都从这一套里取：颜色、字体、间距、圆角、阴影、弹簧和组件都在。取值以令牌为准，不要另写近似值。

| 想知道 | 看哪里 |
| --- | --- |
| 有哪些颜色、间距、圆角、时长，各用在哪 | `tokens.json`，每个都写了用途和能放在哪些底色上 |
| 什么时候动、怎么动、动多久 | `motion.md` |
| 什么时候该加容器、AI 输出怎么排、交互怎么做 | `container-rules.md` |
| 首页、答题、内容页、幻灯片怎么排版 | `components/PageLayout/README.md`，以及 `QuizLayout`、`ListLayout`、`SlideLayout` |
| 某个组件怎么用 | `components/〈组件名〉/README.md` |
| 每个组件和函数的参数类型 | `components/index.d.ts` |
| 标志和背景图怎么用 | `assets/Logos/README.md`、`assets/Backgrounds/README.md` |

## 怎么用到新作品里

**1. 静态页面、文档、海报**

引入 `tokens.css` 和 `components/bundle.css`，直接用类名：

```html
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="components/bundle.css">

<main>
  <section class="field" data-fade>
    <div class="field-body">
      <h1 class="field-title">做第三章测验</h1>
      <p class="field-lead">做完 5 道题，这一章就算学完。</p>
      <div class="actions"><button class="button button-dark button-lg ot-press">开始测验</button></div>
    </div>
    <ol class="field-path" aria-label="进度">
      <li data-at="6" data-state="done"><b>第三章内容</b></li>
      <li data-at="9" aria-current="step"><b>第三章测验</b></li>
      <li data-at="12"><b>第四章</b></li>
    </ol>
    <!-- AI 角色站在现在这一步：见 PageLayout -->
  </section>
  <section class="page">…</section>
</main>
```

首页、落地页、海报从 `.field` 开始，见 `PageLayout`；内容页从 `<main class="page">` 开始，见 `ListLayout`。字体随 `tokens.css` 加载，按用到的字分片下载，`fonts/` 要和它放在一起。等宽字体 LXGW WenKai Mono 不附带，没装时代码用系统的等宽字体。标题用 `.h1` 到 `.h6`，学生端舞台用 `.stage-head`、`.stage-lead`、`.stage-note`。字号类名和 `--text-h1` 这类变量都在 `bundle.css` 里，窄屏会自动变小；自己写样式时用变量，不写死字号。

**2. 有交互的独立页面，不用 React 写界面**

再引入 React 和组件包，用 `window.OneTree`。React 固定用 18，19 没有可以直接引入的文件：

```html
<script src="https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
<script src="components/bundle.js"></script>
<script>
  OneTree.installFold();
  helpButton.onclick = () => OneTree.openDialog({ title: "怎么算学完", content: "测验通过就算学完。" });
  addButton.onclick = () => OneTree.flipList(list, () => list.append(newRow()));
</script>
```

首屏内容直接显示。确实要首屏进场时，把类名 `ot-reveal` 写在 HTML 里，不要等脚本来播。

| 函数 | 做什么 |
| --- | --- |
| `play(元素, 动词, { phase, from, delay })` | 播放一个动词，返回 Promise。`delay` 的单位是秒；`from` 写元素，或带 `x`、`y`、`width`、`height` 的矩形 |
| `stagger(元素列表, 动词)` | 依次出现 |
| `flipList(列表元素, 改动函数)` | 列表增、删、换位，留下的滑到新位置 |
| `swapText(元素, 新文字)` | 同一处换一个词 |
| `leaveAll(元素列表)` | 一组东西一起离开，返回 Promise。播完后元素还在页面里、只是看不见，由你移除：`leaveAll(rows).then(() => rows.forEach((row) => row.remove()))` |
| `sendTo(AI 角色, { from, stage, signal })` | 请求从刚才按下的地方飞进 AI。接住返回 `true`，用 `signal` 撤回返回 `false` |
| `writeText(段落, { delay, signal })` | AI 写的正文在原处一行行写出来。`delay` 的单位是毫秒 |
| `deliver(元素, AI 角色, 页面)` `takeBack(元素, AI 角色)` | 结果从 AI 身上长出来，再收回去 |
| `wavePage({ from, swap, stage, signal })` | 浪从提交处涌出，整页换成下一页，只给里程碑。浪涌出前可以用 `signal` 撤回 |
| `moveAlong(元素, 0 到 20 的站点, { onNear })` | AI 角色沿着弧线走到那一站；快到时调用 `onNear` |
| `easeHeight(找到元素的函数, 改动函数, { page })` | 换内容后高矮不一样，高度走过去，下面的跟着走；写了 `page` 就同时回到页面顶上 |
| `turnPage(页面, 改动函数)` | 旧页绕左边翻过去，只给幻灯片换章 |
| `revealOnView(元素列表)` | 长页面里，首屏外的块滚到才显现。返回停止函数 |
| `deck(元素)` | 放映幻灯片，返回 `{ next, back, go, stop }` |
| `openDialog({ title, content, size, surface, onClose })` | 打开对话框，从被点的按钮长出来，返回 `{ close }`。`content` 是纯文字或一个元素 |
| `openDialog({ title, content, confirmLabel, destructive, onConfirm })` | 有 `onConfirm` 就是确认框；它返回 Promise 时，做完才关，期间不会重复执行；失败时对话框不关，显示“没能完成‘删除’，请再试一次。”，错误会继续抛到页面上。`confirmLabel` 必须写成动作，例如“删除” |
| `installFold()` | 让页面上所有 `<details>` 用统一的展开收起 |

菜单、标签、抽屉没有单独的函数：用 `ReactDOM.createRoot` 在一个空元素上挂 `OneTree.Menu` 这类组件，写法见 `components/Menu/README.md`。其余导出见 `components/index.d.ts`。

**3. 用 React 写的原型**

引入的文件和第 2 种一样，组件都在 `window.OneTree` 里，图标在 `OneTree.icons` 里。不想装构建工具时这样写：

```js
const { Button, PageStage } = window.OneTree;
const h = React.createElement;
ReactDOM.createRoot(document.getElementById("root")).render(
  h(PageStage, { routeKey: "home" }, h(Button, { onClick: start }, "生成学习路径")),
);
```

要写 JSX，就用自己的构建工具，并把 `react`、`react-dom` 指到 `window.React`、`window.ReactDOM`。`PageStage` 包住 `<main class="page">`；`.site-nav` 写在 `PageStage` 外面、它的前面。需要直接写 framer-motion 时用 `OneTree.framer`，不要再引一个版本。

**4. 幻灯片**

画布 1920×1080，每页一个 `.slide`，封面、弧线、大数字、讲图、结尾的字号已经定好。放映用 `OneTree.deck`，写法见 `SlideLayout`。停下来时每一页都要完整，截图和导出不能缺内容。

## 不可违反的红线

1. 颜色只用 `--color-*`、`--gradient-*` 令牌，新颜色用 OKLCH。禁止 HEX、`rgb()`、`!important`。
2. 间距只用 `--space-*`。
3. 圆角不小于 `radius-sm`（16px），单选、多选框这类 20px 左右的小控件除外。阴影只用 `--shadow-sm`、`--shadow-md`、`--shadow-lg`，不写单层阴影，不用纯黑和冷灰。
4. 禁止左侧色条或左侧竖线。层级用缩进、间距和横向细线。
5. 禁止卡片套卡片。带边框、底色或阴影的区块，祖先里不能再有另一个。
6. 禁止 emoji、`// xxx` 式眉标、英文眉标和英文副标题。操作按钮上不加装饰图标。
7. 动效只用九个动词、上面的函数和令牌里的弹簧、时长，不手写时长和曲线。自己写动画时只动 `transform` 和 `opacity`。
8. 字体只用 LXGW WenKai（代码用 LXGW WenKai Mono）；Caveat 只给 `one-tree` 标志。字重只用 400 和 500，禁止 Bold、SemiBold。
9. 只有一套浅色主题。深色只作为局部的深墨块或深色面板，不做整页暗色模式。

## Content fundamentals

- **说人话，写“现在能做什么”。** 按钮写动作（“生成本章内容”），不写方案词（赋能、全链路、智能体协同）。
- **不写感性的句子。** 不拟人，不讲故事，不抒情。标题说事实，说明讲用途。
- **文案不得提到界面上不存在的按钮。**
- **同一概念一个叫法**：站 / 章 / 小节、画像、测验。学习进度只写“未开始”“正在学”“学完了”。
- **AI 的按钮**：生成本章内容、暂停生成、继续生成、重试未完成的小节。
- **错误文案**：先写什么没有完成，再写原因或保住了什么，最后写可以怎么做，旁边放重试。例如“批改没有完成，答案已保存在本机，可以重试。”“现在连不上服务器。请检查网络，连上后再点‘重新加载’。”
- **不向学生展示**：提示词、模型原始报错、英文 id、字段名、Provider 和 Token 等术语。
- 称呼用“你”。

## Visual foundations

- **招牌背景**：`.field`，每页最多一块，放在最上面。它承载全页最大的一句话、一个主按钮和进度。没有进度可讲的页面（表单、设置、长文）不用它，直接用纸面。
- **弧线有含义**：线上的点必须是真的步骤、章节、题目或并列的几件事，不能只当装饰。
- **金色**：只表示学完、全对。
- **大小要拉开**：首屏标题用 `.field-title`（手机 44px，宽屏到 128px），说明用 `.field-lead`（手机 18px，宽屏 22px），中间不放别的字号。一屏一个主角，其他都比它安静。
- **纸面**：`color-background` 为底，`color-surface`、`color-surface-raised` 给卡片和主面板。
- **深墨**：没有 `.field` 的页面，用一块 `.brand-ink` 放现在要做的那件事，每页最多一块；其余内容直接写在暖纸上。
- **一个视图一个工作面**：区块之间用 1px 横向细线 `color-border-subtle`，不再套一层框。
- **色彩**：同屏一个主色，点缀不超过两个。珊瑚给主操作和正在学的内容，绿色只表示学完。
- **圆角**：输入框和内层控件 `radius-sm`，常规卡片 `radius-md`，大卡片和浮层 `radius-lg`，按钮和状态胶囊 `radius-full`。
- **胶囊**：可以用，但不放进另一个带边框、底色或阴影的容器里。编号、时间、行内代码不做胶囊。
- **选中态**：分段切换用浅色浮起底块（`color-surface-raised` 加 `shadow-sm`）。
- **玻璃**：`.glass-surface` 只给浮在内容上方的层；完整的玻璃质感只给 AI 角色。
- **阴影**：只给主面板、悬停卡片和浮层。
- **字体**：正文行高 2，密集信息 1.6；正文最小 14px，说明最小 12px；标题字距为 0；`.field-title` 自带 -0.02em，不要再改。
- **动效**：九个动词，五级幅度，任何时候都能打断。详见 `motion.md`。

## 对比度

按 WCAG 计算，在 `color-background`、`color-background-warm`、`color-surface`、`color-surface-raised`、`color-surface-inset` 五种纸面上的范围。文字不低于 4.5，图形不低于 3。

| 用法 | 比值 | 怎么用 |
| --- | --- | --- |
| `color-text-primary` | 11.9 到 15.2 | 标题、正文 |
| `color-text-secondary` | 7.3 到 9.4 | 说明、标签 |
| `color-text-muted` | 5.0 到 6.4 | 时间、来源、占位文字 |
| `color-primary-text` | 5.3 到 6.8 | 珊瑚色的文字 |
| `color-error` | 5.0 到 6.4 | 错误文字、边框、图标 |
| `color-focus-ring` | 5.3 到 6.8 | 焦点框，2px 实线 |
| `color-success` | 6.0 到 7.6 | 学完了的圆点和图标，不当文字用 |
| `color-warning` `color-primary-graphic` `color-control-border` | 3.5 到 4.5 | 圆点、进度、图标、输入框的边，不当文字用。警告色和珊瑚深浅一样，旁边必须有文字或图标 |

`color-primary` 只作按钮和大块底色。`color-accent-*` 是淡色装饰，浅底上不到 3，不表示状态。文字不压在 `.field` 的弧线上。`.brand-ink` 和深色对话框里，文字、边框和焦点框会自动换成浅色。

## Iconography

- **图标**：只用于能点的入口或状态，用 [lucide](https://lucide.dev) 的单色线条图标，不自己画。不给每个小标题配图标，不用彩色图标，不用 emoji 代替。
- `OneTree.icons` 里有 ArrowLeft、ArrowRight、Check、ChevronDown、ChevronLeft、ChevronRight、Plus、Search、X。不用 React 时直接写 lucide 的 svg：`viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`。
- **标志**：`assets/Logos/logo.png`，左边放图，右边写 `one-tree`（`.site-brand`，字体 `--font-brand`）。原样使用，不重画、不改色。`favicon.svg` 只作标签页图标。
- **AI 角色**：用 `Mascot`，不画成图片，不当标志用。
- **背景图**：网页里用 `.field`；不能引入样式的地方用 `assets/Backgrounds/`。

## 常见做法

| 要做的事 | 用这些 | 不要 |
| --- | --- | --- |
| 阶段卡片（画像、大纲、路径） | `color-surface` + `color-border` + `radius-lg`，内部用横向细线 | 给分区、列表项再套卡片 |
| 出处、依据、来源 | `color-text-secondary` 文字，默认用 `Fold` 收起 | 带底色的块、左侧竖线 |
| 选中项 | `color-primary-soft` 底色或整圈边框 | 左侧粗竖条 |
| 表格 | `.data-table`，行间细线 | 斑马纹、每行一张卡、单元格内胶囊 |
| 行内代码 | `.code` | 边框、胶囊 |
| 状态词 | `StatusBadge`；在卡片里用圆点款 | 把胶囊放进卡片 |
| 不能点的按钮 | `disabled`，旁边写一行原因 | 不说明就置灰 |
| AI 正在生成 | `GrowSteps`，在内容最终的位置 | 整页遮罩、只有一个转圈 |
| 保存、移除的结果 | `.notice`，写在原来的位置，带撤销 | 从屏幕角落弹出的提示 |
| 打开一个浮层 | `Dialog` 或 `Surface`，从按钮长出来 | 从屏幕中央弹出 |
