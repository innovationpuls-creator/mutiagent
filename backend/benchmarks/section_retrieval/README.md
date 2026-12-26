# 教材小节检索评测集（第二版查询）

比较两种让 Agent 找教材小节的做法：改动前的“列教材、看整本目录”（B 组），和现在的“先搜索、结果不合适再展开章节”（E 组）。语料是知识库里已发布的两本英文教材，共 339 个小节：

| 代号 | 教材 | 小节数 |
| --- | --- | ---: |
| `ai` | Artificial Intelligence: Foundations of Computational Agents（库里只有第 1 至 7 章） | 186 |
| `ods` | Open Data Structures（Python 版） | 153 |

分析方法和判定规则写在 [`PLAN.md`](PLAN.md)，在任何运行之前提交。

## 查询

165 条，全部是新写的。上一版评测用过的 110 条查询已经参与过产品决定，这里不再使用，也不改写它们。

| 类型 | 含义 | 只有 `ai` | 只有 `ods` | 两本都有 | 合计 |
| --- | --- | ---: | ---: | ---: | ---: |
| `colloquial` | 口语描述，尽量不说术语 | 15 | 15 | 0 | 30 |
| `concept` | 问一个概念或性质 | 15 | 15 | 0 | 30 |
| `mixed` | 中英混用 | 15 | 15 | 0 | 30 |
| `goal` | 描述想做什么、想学会什么 | 15 | 15 | 0 | 30 |
| `cross_section` | 答案分布在多个小节 | 14 | 14 | 2 | 30 |
| `no_answer` | 两本教材都没有讲 | — | — | — | 15 |

150 条有答案的查询共 288 个相关小节标注（平均 1.9 个，最多 11 个）。按章统计，涉及该章小节的查询数：

| 章 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ai` | 16 | 6 | 12 | 15 | 12 | 8 | 12 | | | | | | | |
| `ods` | 13 | 7 | 9 | 5 | 6 | 7 | 6 | 3 | 8 | 5 | 6 | 5 | 5 | 6 |

## 标注规则

1. 以小节为单位，一条查询可以有多个相关小节，只分“相关”和“不相关”。
2. 按正文判断，不按标题。教材解析有错位：下一章的导言常被切进上一章的 Exercises、Discussion 或 Footnotes 小节。只要正文直接回答了问题，这类小节也算相关。
3. 只是顺带提到、习题题干、参考文献，以及不能回答问题的小结，都不算相关。
4. 每个相关小节带一段证据：`quote` 是正文里不超过 14 个词的原文（`ai` 教材是 CC BY-NC-ND，不摘录更长的内容，也不翻译），`evidence` 是它在 `content_original` 中的字符区间 `[起, 止)`。它只指向一处关键词句，不是完整证据。
5. 标注只看小节正文，在全书中用子串和正则查找术语补全相关小节。提交查询之前，没有对它们运行过任何检索（向量、全文都没有）或 Agent。
6. **提交之后不再修改。** 看过任何检索或 Agent 结果后，查询和标注一律不动；`PLAN.md` 和运行日志记录查询文件的 SHA-256。

## 已知局限

- **查询和标注由 AI（Claude）起草。** 运行前随机抽出 12 条由人工看过，没有改动；其余没有人工核对。 引用数字时要一并说明。评测模型是另一家的模型。
- 没有做检索结果池化标注，可能漏标少数相关小节；漏标会让两组的分数都偏低。
- 查询说法可能不如真实学生多样。`mixed` 自带英文词，对英文语料的检索有利，所以结果要分类型看。
- 每类只有 30 条，分类型的小差距不能当结论。
- 只有两本书，结论不能外推到更大的知识库。查询是新写的，但开发时选切块方式、排序权重和“先搜索”的规则，用的也是这两本书。
- 产品没有固定的默认模型，由用户自己选择；换模型后结果可能不同。
- 两组都请求 medium 思考强度，但 1,944 次模型调用里只有 16 次报告了思考 token，所以结果基本反映模型不展开思考时的表现。
- E 组只测了向量搜索。没有 pgvector 或嵌入服务时搜索退回全文检索，那种情况没有测。

## 运行

评测模型是 `openai-codex / gpt-6-luna`（medium），走评测账号的 ChatGPT 登录：`~/.config/onetree-eval/auth.json`，只在运行时读取（Pi 刷新令牌后会写回该文件）。660 次运行预计用掉约 400 万输入 token；上一版的实测速度推算并发 2 要一个多小时，遇到限流会更久。

需要一个数据库，里面有 `manifest.json` 记录的两本已发布教材，并且已经用下面的嵌入模型建好索引。评测只用只读连接，`DATABASE_URL` 必须显式给出。

```bash
# 终端 1：嵌入服务
llama-server -m <目录>/Qwen3-Embedding-0.6B-Q8_0.gguf --embedding --pooling last \
  -c 8192 -np 1 -b 2048 -ub 2048 --host 127.0.0.1 --port 56991

# 终端 2（在 ai-gateway/ 下）
export DATABASE_URL=<评测库>
export EMBEDDING_BASE_URL=http://127.0.0.1:56991
export EMBEDDING_MODEL_ID=qwen3-embedding-0.6b-q8_0
export EMBEDDING_DIMENSIONS=1024
export EMBEDDING_QUERY_PREFIX=$'Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery:'
npm run -s eval:textbook-agent -- --confirm-quota \
  --out ../backend/benchmarks/section_retrieval/results/agent-runs.jsonl

# 计分（在 backend/ 下），所有数字都从日志重新算
uv run python -m benchmarks.section_retrieval.agent_report \
  benchmarks/section_retrieval/results/agent-runs.jsonl
```

中断后用同一条命令续跑。工作区里产品代码、评测代码或查询有未提交改动时拒绝运行。日志只记工具参数、长度、用量和提交的小节 ID，不记回答和教材正文。

## 文件

- `queries.json`：查询、类型、理由、相关小节。
- `manifest.json`：每个小节标题加正文的 SHA-256。语料变了，评测脚本拒绝运行，避免旧标注配新语料。
- `tool_server.py`：评测用的只读内部接口。
- `agent_report.py`、`metrics.py`：从运行日志算指标、区间和判定。
- `results/`：2026-12-26 正式运行的日志、报告和汇总。`PLAN.md` 写于人工抽查之前，其中“没有人工抽查”一句已不适用，为保留预注册原文没有改。
- `ai-gateway/evals/textbook-agent/`：两组的定义、运行、续跑和限流处理。
