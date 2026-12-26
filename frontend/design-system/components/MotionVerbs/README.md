# MotionVerbs

先用 `MotionLogic` 的六个问题想清楚发生了什么，再从这九个动词里选。参考页，不是组件：组件没有覆盖的变化才用 `play` 或 `ot-` 类名。组件不自己写时长和曲线。

幅度从 1 到 5，后果越大动静越大，也越少见。幅度 3 以上同一时刻只放一个。

```jsx
const press = useVerb("press");           // 组件里：{ enter, exit, pose, allowTransform }
```

```js
await OneTree.play(el, "grow");                          // 普通页面
await OneTree.play(el, "arrive", { from: mascotEl });    // 从 AI 角色送到
await OneTree.play(el, "reveal", { phase: "exit" });     // 退场，之后自己移除元素
OneTree.stagger(list.children, "reveal");                // 依次出现
```

不写脚本时用类名：`ot-press` `ot-reveal` `ot-grow` `ot-rise` `ot-arrive` `ot-turn` `ot-shake` `ot-leave`，成组时父元素加 `ot-stagger`，占位呼吸用 `ot-breathe`。

`gaze` 只给 AI 角色用，由 `Mascot` 的 `lookAt` 驱动。`rise` 在界面里请用 `Surface` 或 `Dialog`，它们会从起点控件长出来；这里播放的是没有起点时的简化版。

`reveal` 不写 `from` 时，从刚才按下的那一侧过来。AI 送来结果用 `OneTree.deliver(el, mascotEl, stage)`：结果从 AI 身上长出来，页面朝它倾一下。请求、写字、收回和整页翻过去见 `motion.md` 第 3 节。
