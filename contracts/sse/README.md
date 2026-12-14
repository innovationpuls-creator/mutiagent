# SSE 共享契约帧

网关测试与前端测试读取同一份文件，任何一侧改了帧形状，另一侧的测试都会失败（验收 CT-1～CT-4）。

| 文件 | 来源 | 场景 |
| --- | --- | --- |
| `chat-frames.txt` | 手写 | `/api/chat/message` 的 11 类事件解析 |
| `leaf-chapter-generate.jsonl` | 网关真实输出 | 2 个小节全部成功，视频找到 |
| `leaf-chapter-video-unavailable.jsonl` | 网关真实输出 | 未配置联网搜索，视频阶段平稳跳过（`video_unavailable`） |
| `leaf-chapter-retry.jsonl` | 网关真实输出 | 1.1 文案三次不合格失败，整章自动重试后成功 |
| `leaf-chapter-partial.jsonl` | 网关真实输出 | 1.2 动画两轮都失败，其余成功（`outcome=completed` 带 `failed`） |
| `leaf-chapter-failed.jsonl` | 网关真实输出 | 全部小节失败（`outcome=failed`） |
| `leaf-chapter-resume.jsonl` | 网关真实输出 | 暂停后续跑：已完成阶段直接复用检查点 |
| `leaf-chapter-busy.jsonl` | 网关真实输出 | 章节锁未释放（`outcome=busy`） |
| `leaf-chapter-needs-focus.jsonl` | 网关真实输出 | 整章已生成，需要先给侧重点 |
| `leaf-chapter-refused.jsonl` | 网关真实输出 | 章节未开放 |
| `leaf-chapter-oauth-expired.jsonl` | 手写，终态由网关测试与 `errorPayload` 比对 | 模型授权过期中断 |
| `forest-grade-pass.jsonl` | 后端真实输出 | 成林测验批改：批改 → 分析 → 完成 |
| `forest-grade-error.jsonl` | 后端真实输出 | 批改中模型异常：只给固定中文说明（不透出内部异常），状态 500 |

重新生成网关真实输出：

```bash
cd ai-gateway && UPDATE_CONTRACTS=1 npx vitest run test/contracts.test.ts
```

重新生成后端真实输出：

```bash
cd backend && UPDATE_CONTRACTS=1 uv run pytest tests/test_forest_stream_contract.py
```

前端适配器对每份夹具的期望单元表放在 `frontend/src/lib/ai-action/adapters/__fixtures__/*.expected.json`。
