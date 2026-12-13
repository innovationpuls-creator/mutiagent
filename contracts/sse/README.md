# SSE 共享契约帧

网关测试与前端测试读取同一份文件，任何一侧改了帧形状，另一侧的测试都会失败（验收 CT-1/CT-4）。

| 文件 | 来源 | 用途 |
| --- | --- | --- |
| `chat-frames.txt` | 手写 | `/api/chat/message` 的 11 类事件解析 |
| `leaf-chapter-generate.jsonl` | 网关真实输出（2 小节全部成功） | 章节生成接口的正常帧序列 |
| `leaf-chapter-partial.jsonl` | 网关真实输出（1.2 动画两次失败） | 自动重试、检查点复用与部分失败 |
| `leaf-chapter-terminals.jsonl` | 按 `completionPayload` 手写 | busy / needs_focus / refused / failed / 中断 五种终态 |

重新生成 jsonl 时，用 `ai-gateway/test/leaf.test.ts` 的同一套脚本模型跑接口并原样写出，不要手改帧内容。
