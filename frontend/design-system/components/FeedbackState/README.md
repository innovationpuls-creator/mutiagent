# FeedbackState

一整块内容没有、没到或打不开时，占住它的位置并说明原因。

- **用在**：列表为空、整页或整块加载、加载失败。
- **不用在**：AI 正在生成内容（用 `GrowSteps`，在原位长出来）、单个控件出错（写在控件旁边）。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `variant` | `loading` `empty` `error` | 决定图标和读屏方式 |
| `title` | 字符串 | 一句话说清情况 |
| `description` | 文字 | 原因，或接下来做什么 |
| `actions` | 元素 | `empty` 给下一步，`error` 给重试 |
| `icon` | 元素 | 换掉默认图标 |
| `ariaLabel` | 字符串 | 这一块的读屏名称 |

```jsx
<FeedbackState variant="error" title="没能打开课程"
  description="网络断开了。检查网络后重试。"
  actions={<Button variant="secondary" onClick={retry}>重试</Button>} />
```

**动效**：加载提示晚 240ms 才淡入，很快回来的数据不会闪一下。图标不转圈。

**不用 React**：

```html
<div class="ui-feedback" data-variant="empty" role="status">
  <h2 class="ui-feedback-title">还没有课程</h2>
  <p class="ui-feedback-desc">先完成画像，再生成学习路径。</p>
  <div class="ui-feedback-actions"><button class="button button-primary ot-press">填写画像</button></div>
</div>
```

出错时写 `data-variant="error"` 和 `role="alert"`。
