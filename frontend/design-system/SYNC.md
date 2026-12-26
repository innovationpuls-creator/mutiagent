# 更新 claude.ai 上的 OneTree 设计系统

地址：https://claude.ai/artifact/RkN7zpuGXQrPjmPm4PJALR（slug `c8695375-156e-4675-afde-94b84f033192`）

产品代码是起点，不是标准。令牌、弹簧、组件从 `frontend/src` 生成，再盖上这里的改进；产品源码本身不动。不要直接在网页上改，下次同步会覆盖。

## 改哪里

| 想改 | 改这里 |
| --- | --- |
| 颜色、字号、阴影等令牌的取值 | `build/improve.mjs`，要写原因 |
| 组件样式 | `src/improve.css`，每段开头用一行注释写明改了什么、为什么 |
| 组件和动效库的代码 | 改 `dist/work/src` 里的文件，再存回 `product.patch`（见下） |
| 内容页和幻灯片版式 | `src/layout.css` |
| 招牌背景、首页、答题、弧线站点 | `src/field.css` |
| 招牌背景的颜色和弧线形状 | `art/field.mjs`，改完运行它，重新画图（需要 `cwebp`） |
| 动词的类名、独立页面用的函数 | `src/verbs.css`、`src/kit.ts`、`src/play.ts` |
| 起因、接力、浪潮翻页 | `src/cause.ts`、`src/relay.ts`、`src/wave.ts` |
| 令牌的用途说明，文字颜色能放在哪些底色上 | `build/notes.mjs`。写了底色的颜色，对比度不够会直接报错 |
| 标志、背景图 | `assets/`，见下面“换素材” |
| 封面 | `components/Cover/preview.html`，一张 SVG 加两行字，不放图片和角色 |
| 组件的预览和说明 | `components/<组件>/preview.tsx`、`README.md` |
| 总说明、动效规则、容器规则 | `docs/` |
| 组件包导出什么 | `src/index.ts`，类型写进 `src/types/index.d.ts`；有自己文件夹的再写进 `components/order.json` |

和产品的差异在 [DIFFERENCES.md](DIFFERENCES.md)，由 `build/improve.mjs`、`src/improve.css` 的注释和 `build/additions.json` 生成，只留在仓库里，不放到线上：线上的说明只写怎么用。产品改成和这里一样之后，生成时会提醒删掉那条。

### 改组件代码

`build.mjs` 会把 `frontend/src` 复制到 `dist/work/src`，套上 `product.patch`，再从这份副本打包。

1. 运行一次 `node design-system/build.mjs`，得到最新的副本。
2. 改 `dist/work/src` 里的文件。
3. `node design-system/build/work.mjs save`，存回 `product.patch`。没存回就生成会报错，不会丢改动。
4. 重新生成。

产品改了同一处代码时，生成会报 `product.patch 套不上` 并指出位置：对照产品的新写法改补丁里那一段。产品已经有了同样的改进，就把那一段删掉。

### 换素材

标志和背景图在线上是单独上传的素材，索引里各有一条记录。

1. 换掉 `assets/index.json` 里 `from` 指向的文件。
2. 把它作为素材上传到同一个地址，拿到编号和大小。
3. 把编号 `blob`、大小 `size` 和文件的 `sha256` 写回 `assets/index.json`。没写回时，带 `--index` 的生成会报错。

### 按 Claude 的设计系统规则

线上的页面是 Claude 的“设计系统”类型，写法以它自己的说明为准（那份 artifact 里的 `SKILL.md` 和 `artifact-type/reference/`）。这里要守住的几条：

- `tokens.css` 只放 `tokens.json` 里有的东西。有人在网页上保存时会重写它，多写的会丢；随宽度变化的字号和字号类名放在 `bundle.css`。
- 总说明开头不写标题，不写来历和制作过程，提到别的文件时写路径。
- 每个预览第一行的高度要和实际高度一致，否则页面加载时会跳。

## 生成

在 `frontend` 目录：

```bash
node design-system/build.mjs
```

需要 `hb-subset`（`brew install harfbuzz`）。第一次约 9 秒，之后字体有缓存，约 1 秒。用到没定义的变量、组件缺说明都会直接报错。生成之后检查类型：

```bash
npx tsc -p design-system/dist/work/design-system/tsconfig.json --noEmit
```

## 发布

让 Claude 按这个文件做：

1. 读线上现在的 `project/design-system.json`，存成本地文件。
2. `node design-system/build.mjs --index <那个文件> --note "改了什么"`。
3. 把 `dist/project` 里的文件发到同一个地址，路径前加 `project/`，`design-system.json` 最后发。
4. 线上有、本地已经没有的文件，确认后移除。

`dist/` 是生成物，不提交。`product.patch` 要提交。`font-order.txt` 要提交：它固定字体分片的顺序，改几个字不会让所有字体文件都变。
