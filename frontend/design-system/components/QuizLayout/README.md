# QuizLayout

答题页。题干最大，题号排在弧线上，AI 角色停在正在答的那一题。全部答对时，背景转成金色。

- **用在**：一屏一题的测验。
- **不用在**：正文里的一道随堂题（用 `TextField` 里的 `.choice-list`）。
- **要准备**：题干、选项、每题的状态。换题和判分由页面自己写。

```html
<main class="field" data-full>
  <div class="field-body">
    <p>第 1 题，共 2 题</p>
    <h1 class="quiz-title" tabindex="-1">n! 第一次超过 2ⁿ 是在哪一步？</h1>
    <div class="quiz-figure"><svg>…</svg></div>
    <fieldset class="quiz-options" aria-label="选一个答案">
      <label class="quiz-option"><input type="radio" name="q1">n = 3</label>
      <label class="quiz-option"><input type="radio" name="q1">n = 4</label>
    </fieldset>
    <div class="actions"><button class="button button-dark button-lg">下一题</button></div>
  </div>
  <ol class="field-path" aria-label="题目">
    <li data-at="9"><button class="field-stop" aria-current="step" aria-label="第 1 题，没答">1</button></li>
    <li data-at="11"><button class="field-stop" aria-label="第 2 题，没答">2</button></li>
  </ol>
  <div class="field-walker" data-at="9"><!-- Mascot，size 用 perch，静态写法见 Mascot --></div>
</main>
```

| 写法 | 用途 |
| --- | --- |
| `.quiz-title` | 题干，留够两行，换题时下面不跳。想在指定的地方换行，把每一截写成 `<span class="phrase">`。角色会挡住现在的题号，所以上面要写“第几题，共几题” |
| `.quiz-figure` | 题目配的图，画真实内容，不放装饰图 |
| `.quiz-options` `.quiz-option` | 选项两列，整块可点，选中变成深墨。交卷后回看：给 `<fieldset>` 加 `disabled`，选项写 `data-state="right"` 或 `wrong` |
| `.field-stop` | 圆形题号，可以点。`data-state="done"` 答了，`wrong` 答错了 |

- 刚解锁的下一站带 `data-arriving`：先只有一个点，角色走到了再去掉它，站名这时才出现。
- 手机上往下滚过再换题：给 `easeHeight` 写 `{ page: 整页的元素 }`，整页一起滑回顶上；翻页时才直接跳。
- 换题：用 `OneTree.easeHeight` 换内容（手机上弧线排在文字下面，不跳），焦点移到题干，再 `OneTree.moveAlong(角色, 那一题的 data-at)`。
- 题号从 `data-at="9"` 开始，隔 2 排开，一屏最多五题。题更多时，弧线上放大题，编号写在 `aria-label` 里。
- 交卷后给下一步：答错写清是哪一题、为什么、重做；全对才加 `data-mood="gold"`。
- 选项是长句子时，给 `.quiz-options` 写 `style="grid-template-columns: 1fr"`，字号改成 `--text-stage-lead`。
