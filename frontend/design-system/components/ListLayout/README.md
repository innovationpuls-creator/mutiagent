# ListLayout

内容页的骨架：导航、深墨块、列表、进度条、操作结果。都是类名，静态页面和 React 都能用。

- **用在**：课程列表、设置、表单、长文。
- **不用在**：首页和落地页（用 `PageLayout`）、答题（用 `QuizLayout`）。

| 类名 | 用途 |
| --- | --- |
| `.page` | 写在 `<main>` 上：居中、限宽、留白。`data-width="wide"` 给两栏，`narrow` 给表单 |
| `.page-header` | 页头：标题，加右侧的按钮 |
| `.brand-ink` 加 `data-hero` | 页首的深墨块，放现在要做的那件事，每页一块。同一页已经有 `.field` 时不再用 |
| `.section-head` | 区块标题一行，右边可以放数量或按钮 |
| `.split` | 左宽右窄两栏，1024px 以下变单列 |
| `.list` `.list-row` `.list-body` | 列表、一行、展开后的内容。能展开的行写 `<details><summary class="list-row">` |
| `.form` | 写在 `<form>` 上，字段上下排开，最后放 `.actions` |
| `.choice-list` `.choice` | 单选、多选，写法见 `TextField` |
| `.actions` | 并排的几个按钮，放不下时换行 |
| `.progress-bar` | 进度条，里面放 `.motion-fill`，用 `--fill` 给比例 |
| `.site-nav` | 站点导航，宽屏在顶部，1024px 以下固定在底部。写在 `.page` 前面，最多五项。用了 `PageStage` 就写在它外面 |
| `.notice` | 操作结果 |

```html
<main class="page">
  <section class="brand-ink" data-hero>
    <h1 class="h2">第 3 章　极限与连续</h1>
    <p>还剩两节和一次测验。</p>
    <button class="button button-primary ot-press">继续学习</button>
  </section>
  <section>
    <header class="section-head"><h2>我的课程</h2><p class="body-sm">共 3 门</p></header>
    <div class="list"><div class="list-row"><p>高等数学</p><span>正在学</span></div></div>
  </section>
</main>
```

进度条要让读屏念得出：

```html
<div class="progress-bar" role="progressbar" aria-label="课程进度"
  aria-valuenow="25" aria-valuemin="0" aria-valuemax="100">
  <i class="motion-fill" style="--fill: .25"></i>
</div>
```

**操作结果**写在被操作的东西原来的位置，留到离开这一页，不自动消失，也不从屏幕角落弹出：

```html
<!-- 放在列表里，占住那一行原来的位置；用 flipList 换，下面的行平滑补上 -->
<p class="notice">已移除“线性代数”。<button class="button button-ghost button-sm">撤销</button></p>
<!-- 列表外面，一直在页面上，读屏软件从这里念出结果 -->
<p class="sr-only" role="status"></p>
```

别的行不跟着变：不禁用它们的按钮，可以接着移除下一门。

被点的按钮跟着那一行消失时，把焦点移到“撤销”；撤销后移回那一行的按钮。

区块之间用留白分开，不给区块套卡片。列表增删用 `OneTree.flipList`，留下的行会滑到新位置。离开的那一行会留一个带 `inert` 的副本在列表里淡出，所以数量从数据里算，不要直接数 `.list-row`。
