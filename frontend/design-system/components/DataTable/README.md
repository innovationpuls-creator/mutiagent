# DataTable

管理端的表格：整张表一层表面，行与行之间一条细线。

- **用在**：管理端列表、需要逐行比较的数据。
- **不用在**：两三条内容（写成列表）、学生端的课程（用封面）。

| 类名 | 用途 |
| --- | --- |
| `.data-table` | 外层，窄屏时自己横向滚动 |
| `.data-table-grid` | 写在原生 `<table>` 上；这是首选写法 |
| `.data-table-row` | 一行，写在 `<tr>` 上 |
| `.data-table-head` | 表头行，和 `.data-table-row` 一起写 |
| `.data-table-sticky-end` | 固定在右侧的操作列 |

不用斑马纹，不给每行套卡片，单元格里的状态用圆点款 `StatusBadge`，不用胶囊。

```html
<div class="data-table"><table class="data-table-grid">
  <thead><tr class="data-table-row data-table-head"><th scope="col">章节</th>…</tr></thead>
  <tbody><tr class="data-table-row"><td>极限与连续</td>…</tr></tbody>
</table></div>
```

**动效**：只有悬停换底色，180ms。
