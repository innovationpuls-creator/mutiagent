# MotionLogic

动画怎么来：先弄清楚发生了什么，再决定怎么动。参考页，不是组件：设计一个新的动效前看，已有组件能做的直接用组件。规则全文见 `motion.md` 第 1、2 节。

依次回答：**谁引起的，接着谁，停在哪里，后果多大，页面知不知道，反悔了怎么办。** 答不上来的那一处，就是动画别扭的地方。

- **起因**：系统记住刚才按在哪一点。`play(el, "reveal")`、`Reveal`、`sendTo`、`wavePage` 不写来处时都从那里出发。过了 1 秒才发生的变化不算这一下引起的，要写明来处，通常是 AI 角色。
- **接力**：`await` 上一个动作，再开始下一个，起点用上一个动作停下的元素。

```js
await OneTree.sendTo(ai, { stage: page });   // 请求从按钮飞进 AI，页面朝它倾一下
paragraph.textContent = text;
await OneTree.writeText(paragraph);          // AI 在原处写出来
await OneTree.deliver(message, ai, page);    // 结果从 AI 身上长出来
await OneTree.takeBack(message, ai);         // 收回去，播完再移除 message
```

- **反悔**：对同一个元素再调一次 `deliver` 或 `takeBack`，它从当时的大小接着走，不用等上一次播完。
- **幅度**：下面第三块依次是一到四级。第五级（`wavePage`）见 `Journey`，一段旅程只出现一次。
