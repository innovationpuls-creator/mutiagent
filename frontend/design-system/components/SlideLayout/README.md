# SlideLayout

幻灯片的几种版式。画布 1920×1080，每页一个 `.slide`，字号、边距和动效位移都已经按这个画布定好。

- **用在**：放映、导出 PDF 或图片。
- **不用在**：能滚动的网页（用 `PageLayout` 或 `ListLayout`）。

| 版式 | 写法 | 用在 |
| --- | --- | --- |
| 封面、换章 | `.slide.field` 里放 `.slide-cover`，标题用 `.field-title`，AI 角色写在 `.field-walker` | 第一页、一章开头。标题 5 个字左右；超过 6 个字写 `data-long`，字号变成 136px，最多 16 个字 |
| 结尾 | 同封面，加 `data-mood="gold"` | 最后一页，写要做的事 |
| 弧线上的几件事 | `.slide.field[data-shape="arch"]` 里放 `.field-path`，三站用 `data-at="5"`、`10`、`15` | 并列或有先后的两到四件事，每件配一张小图。名称 7 个字一行，最多两行 |
| 大数字 | `.slide-split[data-wide="start"]`：左边 `.slide-number` 和结论，右边 `<div class="slide-dots" aria-hidden="true">` 里放 100 个 `<i></i>`，一格是一份，点亮的写 `<i data-on></i>` | 一个数就能说明问题 |
| 讲图 | `.slide.brand-ink` 里放 `.slide-split`：左边 `.slide-main`，右边一张图 | 函数图像、结构图 |
| 分栏、文字 | `.slide-cols`、`.slide-main` | 内容多、不适合上面几种时 |

同一份里暖色背景、纸面、深墨交替出现，不要连着三页同一种。

| 字号 | 大小 |
| --- | --- |
| 封面标题 `.field-title` | 232px |
| 大数字 `.slide-number` | 480px |
| 页标题 `h2` | 80px |
| 站点名 `.field-path b` | 56px |
| 导语 `.slide-lead`、栏标题 `h3`、`.slide-main` 的句子 | 44px |
| 其他正文 | 36px，不小于 32px |
| 来源和注释 `.slide-note` | 26px |

```html
<main id="deck" class="deck">
  <section class="slide field">
    <div class="slide-cover"><h1 class="field-title">极限与连续</h1><p class="slide-lead">高等数学第 3 章</p></div>
    <div class="field-walker" data-at="10"><!-- Mascot，size 用 lg，静态写法见 Mascot --></div>
  </section>
  <section class="slide">
    <h2>学完这一章要会两件事</h2>
    <div class="slide-cols">
      <div data-step><h3>求数列极限</h3><p>用定义和夹逼准则</p></div>
      <div data-step><h3>判断连续</h3><p>极限值等于函数值</p></div>
    </div>
  </section>
  <section class="slide field" data-chapter>…</section>
</main>
<script>OneTree.deck(document.getElementById("deck"));</script>
```

- `data-step` 的块按一次出一个；`data-chapter` 的页用翻页进来。
- 方向键、翻页键、空格，或点画面切换（左边三分之一是上一页）。焦点在按钮、视频上或对话框开着时，按键归它们；画布自动缩放到放得下。
- 往回走不重播，直接是完整的一页。打印或导出 PDF 时一页一张，都是完整的。用脚本导出写 `page.pdf({ preferCSSPageSize: true, printBackground: true })`，否则按信纸导出，上下有白边。
- 标题写结论，不写“背景介绍”这类名词。一页一个要点。会换行时，把每一截写成 `<span class="phrase">`，否则可能从词中间断开，例如“左右极限相／等才连续”。

- `deck()` 返回 `{ next, back, go, stop }`，`go(2)` 跳到第三页，分步的块仍按一次出一个。

要逐页截图时不调用 `deck`，直接截每个 `.slide`。
