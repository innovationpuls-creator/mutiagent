# PageStage

包在页面内容最外层，整页的动效都由它做。

- **用在**：路由切换的页面内容。
- **不用在**：同一页里换一块内容（用 `Reveal`）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `routeKey` | 字符串 | 变了就播放一次进入，并重新挂载里面的内容，组件状态会清空；首屏不播 |
| `variant` | `student` `admin` | 学生端从刚才点的那一侧过来 14px，说不清时上移 10px，淡入 240ms；管理端只淡入 160ms |
| `reactsToWait` | 布尔 | 有浮层打开时是否缩到 98.5%，默认是 |
| `onEnter` | 函数 | 换页那一刻调用，例如滚回顶部 |
| 子元素 | `<main class="page">` | 整页内容 |

```jsx
<PageStage routeKey={path}>{page}</PageStage>
```

**学完一章**：用 `wavePage`，浪从提交的那一点涌出来，浪过之处就是新的一页。不写 `from` 时从刚才按下的地方出发。

```jsx
wavePage({
  from: submitRef.current,
  // 换页要在回调里同步完成；打开着的浮层会随旧页一起被带走
  swap: () => {
    ReactDOM.flushSync(() => setPage("done"));
    // 原来的按钮已经不在了：把焦点交给新页的标题
    const title = document.querySelector("h1");
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  },
});
```

浪涌出来之前的半秒旧页不接收操作，连点两下也只翻一次；浪涌出来以后新页立刻能点。这半秒里要反悔，传 `signal` 撤回，页面恢复原样。

不用 React：`OneTree.wavePage({ swap: () => page.replaceChildren(nextPage) })`。

只给两个时刻：登录进入萌芽、学完一章。没通过测验就不翻页。设备较弱、减少动效或浏览器不支持时，直接换页并淡入。

**底色**：整页的底色放在 `body` 上，不放在 `PageStage` 或它里面的 `<main>` 上。页面会朝 AI 倾、会缩到 98.5%，底色跟着动就会露出边。

**位置**：`PageStage` 包住 `<main class="page">`，`.site-nav` 写在它外面、它的前面。

只做进入，旧页面直接卸下，点了就能用。里面的内容不要再各自做整页淡入。
