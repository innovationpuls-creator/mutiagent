# BrandInk

学生端的版面材料：一块深墨承载现在要做的那件事，其余内容直接写在暖纸上。

都是类名，不是组件。

- **用在**：没有 `.field` 的学生端页面，放现在要做的那件事。
- **不用在**：已经有 `.field` 的页面、管理端、同一页的第二块内容。

| 类名 | 用途 |
| --- | --- |
| `.brand-ink` | 深墨块，每页最多一块。文字用 `ink-text`、`ink-muted`，13px 珊瑚字用 `ink-kicker` |
| `.brand-matte` | 哑光奶白面，放课程图标、画像这类品牌物件 |
| `.stage-tint` | 页首的一层色温，`data-tone` 可选 `warm`、`cool`（没通过）、`gold`（全部学完） |
| `.stage-eyebrow` `.stage-lead` `.stage-note` `.stage-say` | 舞台字号，深墨块里自动换成浅色 |

```html
<body style="position: relative; isolation: isolate">
  <div class="stage-tint" data-tone="warm" aria-hidden="true"></div>
  <main class="page"><section class="brand-ink" data-hero>…</section></main>
</body>
```

`.stage-tint` 要放在和屏幕一样宽的元素里，不能放进限宽的 `main`，否则两侧会有色界。

深墨块里可以放按钮、输入框和滑块，它们会自动换成浅色；不再放带底色的卡片。它自己不做动画。
