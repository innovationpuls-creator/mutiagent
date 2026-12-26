# Frontend AGENTS.md

React 18 + TypeScript + Vite + Tailwind CSS 3，动画用 Framer Motion，图标用 `lucide-react`。

## 改界面前先读

设计规范在 [`docs/ui-design/`](../docs/ui-design/)，只读和这次改动有关的：

| 要改 | 先读 |
| --- | --- |
| 学生端页面 | `15-学生端界面统一标准.md`、`16-样板链路规则.md` |
| 首页、登录页 | `14-首页Hero与登录页.md` |
| 动效、AI 生成过程的界面 | `12-动效与AI动作框架.md`，验收看 `13-动效与AI动作框架验收标准.md` |
| 颜色、字体、间距、阴影、暗色 | `01` 到 `05` |

## 样式

- 颜色、间距、阴影和字体都用 `src/styles/tokens.css` 里的变量。需要新值时先加变量；颜色用 OKLCH，不写 HEX 或 RGB。新增样式文件时，把它加进 `src/lib/motion/__arch__/styles.test.ts` 的 `FILES`，测试才会检查它。
- 字体只用 LXGW WenKai，品牌 Logo 除外。最粗到 Medium，不用 Bold。
- 暗色模式不用纯黑和纯白。
- 界面文字直接写状态和下一步操作，不写拟人、抒情或讲故事的句子。

## 动效

- 只动画 `transform` 和 `opacity`，并支持 `prefers-reduced-motion`。
- 页面和组件使用 `src/lib/motion` 提供的组件和 hook，不直接写动画时长、`useReducedMotion` 或 `scrollIntoView`。
- 换页用 `lazyPage` 和框架里的过渡，不直接用 `React.lazy` 或 `startViewTransition`。
- `src/lib/motion/__arch__/` 的测试会检查这些规则。`allowlist.json` 只能减少，不要为了通过测试往里加。

## 代码

- 不用 `any`。`src/types/api.ts` 和 `openapi.json` 是生成的，不手改，用 `npm run gen:api` 更新。
- 请求接口用 `src/api/` 里的函数；AI 生成类操作用 `src/lib/ai-action`，它处理了进度、暂停和重试。
- `src/lib/` 的 `motion`、`sse`、`presence`、`ai-action` 是框架层，不能引用 `pages`；文件不超过 800 行，函数不超过 50 行，嵌套不超过 4 层。这些也有测试检查。
- 改完运行 `npx biome check --write .`、`npm test` 和 `npm run build`。改了界面还要在浏览器里看 375px 和 1440px 两种宽度。
