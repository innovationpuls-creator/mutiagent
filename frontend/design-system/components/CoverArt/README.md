# CoverArt

课程封面：和招牌背景同一族的弧线，每门课一种颜色，右边浅色一侧放一枚线条图标。

- **用在**：课程列表和课程页的封面。
- **不用在**：章节、小节、和课程无关的配图。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `tone` | `coral` `sky` `sage` `plum` `sand` `mist` | 必填，`mist` 只给没解锁的课 |
| `size` | `hero` `banner` `mark` | 大封面、横条、80px 以下的小图标。默认 `hero` |
| `seed` | 0 到 1 | 必填，用 `coverSeed(课程名)`，同一门课的弧线位置不变 |
| 子元素 | 图标 | lucide 线条图标 |

```jsx
const { icon: Icon, tone } = courseMarkOf(course.id);
<CoverArt tone={tone} seed={coverSeed(course.name)} className="cover"><Icon /></CoverArt>
```

高度和圆角由使用者的类名给。色调只用来区分课程，不表示学科。

**动效**：没有。**无障碍**：装饰，对读屏隐藏，旁边要写课程名。
