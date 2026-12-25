# 后端与网关、前端共用的内部契约

| 文件 | 谁读 | 约束什么 |
| --- | --- | --- |
| `grade-cases.json` | 后端 `tests/test_grade_contract.py`、网关 `test/profileContract.test.ts`、前端 `src/lib/profileContract.test.ts` | 文字年级到 `year_1`～`year_5` 的映射 |
| `chat-context.json` | 后端 `tests/test_student_state_api.py`、网关 `test/profileUpdate.test.ts` | `/internal/chat/sessions/{id}/context` 的字段；测验薄弱点在 `quiz_weaknesses`，不混进 `profile` |
| `mixed-source-courses.json` | 网关 `test/sourceMode.test.ts`、后端 `tests/test_source_mode_flow.py` | 无教材课与教材课混排的草案：`submitted_courses` 经网关校验得到 `accepted_courses`，后端再用它走完路径、大纲和正文 |
| `chat-agents.json` | 网关 `test/chat.test.ts`、前端 `src/lib/chatAgents.test.ts` | 对话流里的智能体名、显示名，以及画像、路径、大纲生成后的更新类型 |
| `textbook-tools.json` | 后端 `tests/test_textbook_reading_and_search.py`、网关 `test/textbookNavigation.test.ts` | 教材分级阅读与搜索四个内部接口（`chapters`、`chapter`、`section`、`search`）的字段 |
