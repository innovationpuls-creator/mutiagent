# PageLayout

首页和落地页的骨架。背景是一片暖光和一道弧线，弧线就是进度：站点写在线上，AI 角色站在现在这一步。

- **用在**：首页、落地页、海报，有进度可讲的页面。
- **不用在**：表单、设置、长文（用 `ListLayout`）。
- **要准备**：一句标题、一个主按钮、最多五站的名称和状态。

```html
<nav class="site-nav" data-over aria-label="主导航"><span class="site-brand">one-tree</span><a href="/" aria-current="page">首页</a>…</nav>
<main>
  <section class="field" data-fade>
    <div class="field-body">
      <h1 class="field-title">做第一章测验</h1>
      <p class="field-lead">共 3 题，超过 70 分通过。</p>
      <div class="actions"><button class="button button-dark button-lg ot-press">开始测验</button></div>
    </div>
    <ol class="field-path" aria-label="这门课的进度">
      <li data-at="6" data-state="done"><b>第一章内容</b><small>2 节都学完了</small></li>
      <li data-at="9" aria-current="step"><b>第一章测验</b></li>
      <li data-at="12"><b>第二章</b></li>
    </ol>
    <div class="field-walker" data-at="9"><!-- Mascot，size 用 perch，静态写法见 Mascot --></div>
  </section>
  <section class="page">
    <section><header class="section-head"><h2>我的课程</h2></header><div class="list">…</div></section>
  </section>
</main>
```

| 写法 | 用途 |
| --- | --- |
| `.field` | 招牌背景，每页一块，放在最上面。`data-fade` 让下沿化进纸面，`data-full` 铺满一屏 |
| `data-mood="gold"` | 整片转成金色，只在学完、全对时用 |
| `data-shape="arch"` | 横着的拱，站点从左排到右，给幻灯片的并列页 |
| `.field-title` `.field-lead` | 全页最大的一句和一句说明。标题写现在要做的事，8 个字以内。想在指定的地方换行，把每一截写成 `<span class="phrase">` |
| `.field-path` | 站点，用 `data-at` 站到线上，`data-state="done"` 打勾，`aria-current="step"` 是现在 |
| `.field-walker` | AI 角色的位置，和现在那一站同一个 `data-at` |
| `.site-nav[data-over]` | 浮在背景上的导航 |
| `.course-row` | 一门课一行：封面、课名、说明、按钮 |

- `data-at` 从 0 到 20。首页用 6 到 16，最多五站，相邻至少差 2；手机上 6 以前的位置会压到文字。站名 10 个字以内；手机上只显示现在这一站的说明。
- 没有放 AI 角色时，现在这一站自己显示圆点。
- 换到下一站用 `OneTree.moveAlong(元素, 9)`，角色沿着弧线走过去，不抄近道。
- 背景上的主按钮用深色款 `button-dark`，珊瑚色按钮在珊瑚色的光上看不清。
- 背景下面回到纸面：正文写在 `.page` 里，左边线自动和标题对齐。每一块内容（标题加它的列表）各写一个 `<section>`，块与块的距离才对。
- 手机上文字在上、弧线在下，不用另写。
- 海报导出成图片：窗口宽 1280px，截整页。直接打印成 A4 会分页，表格可能被截断。

列表、进度条、操作结果这些类名见 `ListLayout`，答题见 `QuizLayout`。
