# 容器、内容和交互

颜色、字体、圆角、文案的红线在 `README.md` 里，动效在 `motion.md` 里，这里不重复。

## 1. 什么时候加容器

默认不加，先用留白、字号和横向细线分组。四边有边框、有底色或有阴影，就算一个容器；横向细线不算。

可以做成容器的只有：页面主面板（每页最多一个）、对话里的一条消息或一张阶段卡片、能独立操作的控件、浮层。容器里不再放容器。

选中、进行中、出错这类状态的底色不算容器，可以出现在卡片里。

| 不要 | 改为 |
| --- | --- |
| 列表每项一张卡、表格每行一张卡 | `.list` 或 `.data-table`，行间细线 |
| 出处、引用用带底色的块或左侧竖线 | 缩进加 `color-text-secondary`，默认收起 |
| 一句话也套一个框 | 直接写正文 |
| 卡片里放展示用的胶囊 | 圆点款 `StatusBadge` 或纯文字 |

## 2. 阶段卡片

一张卡片只有一层框。从上到下：标题、结论、下一步按钮，然后是用细线分开的明细，明细默认收起。高度不超过 1200px。页面上已经有同一个入口时，卡片里不再放一个。

## 3. AI 输出的正文

- 标题不加色条，不加框。
- 表格只有表头下和行间的细线，没有外框和斑马纹。
- 行内代码用 `.code` 加很浅的底色；代码块一块一个容器。
- 引用用缩进和次级文字色。公式居中，不加框。

## 4. 交互

1. 按钮写了什么就直接做什么，不要只把文字填进输入框。
2. 超过 3 秒的任务显示正在做什么和已用时间；超过 30 秒，告诉用户可以先去做别的。
3. 每个失败都有原因和下一步，同一个失败只提示一次。
4. 空状态写明为什么是空的，并给一个主按钮。
5. 提交中禁用按钮，回车和连点也只提交一次。
6. 对话输入框：Enter 发送，Shift+Enter 换行，旁边写明；中文输入法选词时按 Enter 不发送。
7. 新消息自动滚到底；用户正在往上翻时不滚。
8. 触控高度不小于 44px，所有能点的东西都能用键盘到达。状态不只靠颜色。
9. 宽度 1024px 以下改单列；375px 下不横向滚动，底部导航不遮住内容。

## 5. 交付前检查

- [ ] 运行下面的脚本，三个列表都是空的。
- [ ] 首屏能看到结论和下一步。
- [ ] 加载、空、出错、禁用四种状态都做了。
- [ ] 界面上没有 id、字段名、提示词和英文报错。
- [ ] 文案没有提到不存在的按钮。
- [ ] 按 `motion.md` 的清单走过一遍。

## 6. 检查脚本

在浏览器控制台运行。打开浮层后再运行一次，会改查浮层里的内容。三个列表都应该是空的：卡片套卡片、左侧色条、容器里的胶囊。

```js
const root = document.querySelector('[role="dialog"], [role="alertdialog"]') ?? document.querySelector('main') ?? document.body;
const sides = ['Top', 'Right', 'Bottom', 'Left'];
const boxy = (e) => { const c = getComputedStyle(e); return sides.every((s) => parseFloat(c[`border${s}Width`]) > 0) || c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none' || c.boxShadow !== 'none'; };
// 控件、状态底色、进度条、表头不算容器
const skip = 'button, a, input, textarea, select, [role="tab"], .ui-tabs *, [role="progressbar"], [role="progressbar"] *, .slide-submit *, .lp-mascot, .lp-mascot *, .slide, [data-state], [aria-selected], [aria-checked], [aria-current], .data-table-head, .ui-feedback-icon';
const boxedAncestor = (e) => { for (let a = e.parentElement; a && a !== root; a = a.parentElement) if (boxy(a)) return true; return false; };
const all = [...root.querySelectorAll('*')].filter((e) => !e.matches(skip));
const nested = all.filter((e) => { const r = e.getBoundingClientRect(); return r.width >= 150 && r.height >= 30 && boxy(e) && boxedAncestor(e); });
const leftBars = all.filter((e) => { const c = getComputedStyle(e); return parseFloat(c.borderLeftWidth) > 0 && !parseFloat(c.borderRightWidth) && !parseFloat(c.borderTopWidth); });
const pills = all.filter((e) => boxy(e) && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 999 && e.offsetHeight >= 16 && boxedAncestor(e));
({ nested, leftBars, pills });
```
