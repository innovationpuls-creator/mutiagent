招牌背景的原图。网页里不用取图：`.field` 已经带着它们，会按屏幕形状自己换。只有不能引入 `bundle.css` 的地方（画布、别的演示工具、视频）才直接用图。

| 文件 | 尺寸 | 用在哪 |
| --- | --- | --- |
| `field-wide-warm.webp` | 1920×1200 | 幻灯片封面、横版海报 |
| `field-tall-warm.webp` | 840×1680 | 手机、竖版海报 |
| `field-arch-warm.webp` | 1920×720 | 横着的拱：并排的几件事、几个阶段 |
| `field-wide-gold.webp` `field-tall-gold.webp` `field-arch-gold.webp` | 同上，金色 | 只在学完、全对时用 |

标题放在浅色的一边，不压在弧线上，用 `color-text-primary`。图不裁掉弧线，不再叠加别的渐变。
