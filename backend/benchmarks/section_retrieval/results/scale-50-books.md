# 教材增加到 50 本时的搜索命中率（2026-12-26）

检验教材变多以后，正确小节还能不能排进搜索结果的前几名。只测搜索，没有让 Agent 重新运行。

## 结果

| 已发布教材 | Agent 的搜索词 Hit@5 | Agent 的搜索词 Hit@1 | 中文原句 Hit@5 | 中文原句 Hit@1 | 数据库搜索耗时中位数 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 96.7% | 74.3% | 86.7% | 62.0% | 8 ms |
| 10 | 96.7% | 74.3% | 83.3% | 60.7% | 59 ms |
| 25 | 96.0% | 72.3% | 78.0% | 56.0% | 99 ms |
| 50 | 95.0% | 70.3% | 76.0% | 54.7% | 203 ms |

从 2 本到 50 本，Hit@5 的变化（按查询自助抽样，95% 区间）：Agent 的搜索词 -1.7 个百分点（-4.0 至 0.0），中文原句 -10.7 个百分点（-16.0 至 -6.0）。

## 方法

- **语料**：原来的 2 本教材，加上下面 48 本，共 6,446 个小节、53,981 段。增加的书都收录于 Open Textbook Library，排除了计算机、数学、统计、哲学等可能答得上原查询的学科。
- **查询**：原评测里 150 条有答案的查询，标注没有修改。“Agent 的搜索词”是 2 本教材那次正式评测的日志里，每次运行的第一条 `search_sections` 查询（每条查询 2 次，先取平均）；“中文原句”是把学生的问题直接拿去搜索。
- **分档**：增加的书用固定种子排序，小档是大档的子集。切分、向量和搜索都用产品代码。
- **耗时**：本机逐条执行，只算数据库部分，不含生成查询向量。向量列没有近似索引，每次都扫描全部段落。

## 局限

- 增加的书和原查询不同学科。同学科教材变多时更难区分，这里没有测。
- 搜索词是 Agent 面对 2 本教材时写的。面对 50 本时它可能写得不同，也可能再次搜索或展开章节，所以这里不是 Agent 的最终命中率。
- 增加的书没有重新标注。查看了 Agent 搜索词丢失正确小节的 5 次，靠前的新书小节只凭标题判断都不相关，没有逐篇读正文。

## 增加的教材

正文没有放进仓库。提交号是下载时的版本。

| 教材 | 来源仓库 | 提交 | 许可 | 小节 |
| --- | --- | --- | --- | ---: |
| American Government 4e | [`osbooks-american-government`](https://github.com/openstax/osbooks-american-government) | `a267724524` | CC BY-NC-SA 4.0 | 94 |
| Anatomy and Physiology 2e | [`osbooks-anatomy-physiology`](https://github.com/openstax/osbooks-anatomy-physiology) | `f273762340` | CC BY-NC-SA 4.0 | 197 |
| Astronomy 2e | [`osbooks-astronomy`](https://github.com/openstax/osbooks-astronomy) | `dff6acf8df` | CC BY-NC-SA 4.0 | 185 |
| Biology 2e | [`osbooks-biology-bundle`](https://github.com/openstax/osbooks-biology-bundle) | `b015417337` | CC BY-NC-SA 4.0 | 255 |
| Business Ethics | [`osbooks-business-ethics`](https://github.com/openstax/osbooks-business-ethics) | `37c6dbe07b` | CC BY-NC-SA 4.0 | 57 |
| Business Law I Essentials 2e | [`osbooks-business-law`](https://github.com/openstax/osbooks-business-law) | `0502c9f293` | CC BY-NC-SA 4.0 | 33 |
| Chemistry 2e | [`osbooks-chemistry-bundle`](https://github.com/openstax/osbooks-chemistry-bundle) | `78b742a7fe` | CC BY-NC-SA 4.0 | 135 |
| College Physics 2e | [`osbooks-college-physics-bundle`](https://github.com/openstax/osbooks-college-physics-bundle) | `66fcef2959` | CC BY-NC-SA 4.0 | 278 |
| Entrepreneurship | [`osbooks-entrepreneurship`](https://github.com/openstax/osbooks-entrepreneurship) | `2ac8635c07` | CC BY-NC-SA 4.0 | 77 |
| Introduction to Anthropology | [`osbooks-introduction-anthropology`](https://github.com/openstax/osbooks-introduction-anthropology) | `e466666414` | CC BY-NC-SA 4.0 | 120 |
| Introduction to Business 2e | [`osbooks-introduction-business`](https://github.com/openstax/osbooks-introduction-business) | `2a839877ab` | CC BY-NC-SA 4.0 | 151 |
| Introduction to Intellectual Property | [`osbooks-introduction-intellectual-property`](https://github.com/openstax/osbooks-introduction-intellectual-property) | `6dad5479f5` | CC BY 4.0 | 47 |
| Introduction to Political Science | [`osbooks-introduction-political-science`](https://github.com/openstax/osbooks-introduction-political-science) | `61afbf50d2` | CC BY-NC-SA 4.0 | 106 |
| Introduction to Sociology 3e | [`osbooks-introduction-sociology`](https://github.com/openstax/osbooks-introduction-sociology) | `1fb76e6477` | CC BY-NC-SA 4.0 | 95 |
| Lifespan Development | [`osbooks-lifespan-development`](https://github.com/openstax/osbooks-lifespan-development) | `ebed4ae43c` | CC BY-NC-SA 4.0 | 99 |
| Microbiology | [`osbooks-microbiology`](https://github.com/openstax/osbooks-microbiology) | `ccd8e2339a` | CC BY-NC-SA 4.0 | 153 |
| Organic Chemistry | [`osbooks-organic-chemistry`](https://github.com/openstax/osbooks-organic-chemistry) | `72cb625c8f` | CC BY-NC-SA 4.0 | 337 |
| Principles of Accounting, Volume 1: Financial Accounting | [`osbooks-principles-accounting-bundle`](https://github.com/openstax/osbooks-principles-accounting-bundle) | `2165bf6454` | CC BY-NC-SA 4.0 | 100 |
| Principles of Economics 3e | [`osbooks-principles-economics-bundle`](https://github.com/openstax/osbooks-principles-economics-bundle) | `3a278d79f1` | CC BY-NC-SA 4.0 | 176 |
| Principles of Finance 2e | [`osbooks-principles-finance`](https://github.com/openstax/osbooks-principles-finance) | `e3e5135ae3` | CC BY-NC-SA 4.0 | 130 |
| Principles of Marketing | [`osbooks-principles-marketing`](https://github.com/openstax/osbooks-principles-marketing) | `d1a10f7b8f` | CC BY-NC-SA 4.0 | 131 |
| Principles of Management | [`osbooks-principles-of-management-bundle`](https://github.com/openstax/osbooks-principles-of-management-bundle) | `f2b749648a` | CC BY-NC-SA 4.0 | 131 |
| Psychology 2e | [`osbooks-psychology`](https://github.com/openstax/osbooks-psychology) | `b4d9073301` | CC BY-NC-SA 4.0 | 104 |
| U.S. History | [`osbooks-us-history`](https://github.com/openstax/osbooks-us-history) | `c05b860a03` | CC BY-NC-SA 4.0 | 169 |
| World History Volume 1, to 1500 | [`osbooks-world-history`](https://github.com/openstax/osbooks-world-history) | `c0dd82697b` | CC BY-NC-SA 4.0 | 80 |
| Writing Guide with Handbook | [`osbooks-writing-guide`](https://github.com/openstax/osbooks-writing-guide) | `7312ec11c4` | CC BY-NC-SA 4.0 | 186 |
| International Business | [`text_international-business`](https://github.com/saylordotorg/text_international-business) | `f52dcb72b2` | CC BY-NC-SA 3.0 | 103 |
| International Economics: Theory and Policy | [`text_international-economics-theory-and-policy`](https://github.com/saylordotorg/text_international-economics-theory-and-policy) | `6b1bcf1de4` | CC BY-NC-SA 3.0 | 209 |
| International Finance: Theory and Policy | [`text_international-finance-theory-and-policy`](https://github.com/saylordotorg/text_international-finance-theory-and-policy) | `93b39035ad` | CC BY-NC-SA 3.0 | 94 |
| International Trade: Theory and Policy | [`text_international-trade-theory-and-policy`](https://github.com/saylordotorg/text_international-trade-theory-and-policy) | `f9b1caa2dc` | CC BY-NC-SA 3.0 | 116 |
| Introductory Chemistry | [`text_introductory-chemistry`](https://github.com/saylordotorg/text_introductory-chemistry) | `2c6e4eddd6` | CC BY-NC-SA 3.0 | 115 |
| Launch! Advertising and Promotion in Real Time | [`text_launch-advertising-and-promotion-in-real-time`](https://github.com/saylordotorg/text_launch-advertising-and-promotion-in-real-time) | `56a88bbfd0` | CC BY-NC-SA 3.0 | 86 |
| Law for Entrepreneurs | [`text_law-for-entrepreneurs`](https://github.com/saylordotorg/text_law-for-entrepreneurs) | `2288e69c4e` | CC BY-NC-SA 3.0 | 241 |
| Managerial Accounting | [`text_managerial-accounting`](https://github.com/saylordotorg/text_managerial-accounting) | `6b8ed09bd6` | CC BY-NC-SA 3.0 | 100 |
| Mastering Strategic Management | [`text_mastering-strategic-management`](https://github.com/saylordotorg/text_mastering-strategic-management) | `00a90b1978` | CC BY-NC-SA 3.0 | 62 |
| Money and Banking | [`text_money-and-banking-v2.0`](https://github.com/saylordotorg/text_money-and-banking-v2.0) | `c78e2ccd95` | CC BY-NC-SA 3.0 | 160 |
| Organizational Behavior | [`text_organizational-behavior-v1.1`](https://github.com/saylordotorg/text_organizational-behavior-v1.1) | `5893a11552` | CC BY-NC-SA 3.0 | 138 |
| Personal Finance | [`text_personal-finance`](https://github.com/saylordotorg/text_personal-finance) | `bceb2f2a7e` | CC BY-NC-SA 3.0 | 68 |
| Principles of Social Psychology | [`text_principles-of-social-psychology`](https://github.com/saylordotorg/text_principles-of-social-psychology) | `effd195791` | CC BY-NC-SA 3.0 | 77 |
| Risk Management for Enterprises and Individuals | [`text_risk-management-for-enterprises-and-individuals`](https://github.com/saylordotorg/text_risk-management-for-enterprises-and-individuals) | `6e307b657f` | CC BY-NC-SA 3.0 | 126 |
| Small Business Management in the 21st Century | [`text_small-business-management-in-the-21st-century`](https://github.com/saylordotorg/text_small-business-management-in-the-21st-century) | `8fde8266d1` | CC BY-NC-SA 3.0 | 84 |
| Social Problems: Continuity and Change | [`text_social-problems-continuity-and-change`](https://github.com/saylordotorg/text_social-problems-continuity-and-change) | `9ac61cebaa` | CC BY-NC-SA 3.0 | 112 |
| Stand Up, Speak Out: The Practice and Ethics of Public Speaking | [`text_stand-up-speak-out-the-practice-and-ethics-of-public-speaking`](https://github.com/saylordotorg/text_stand-up-speak-out-the-practice-and-ethics-of-public-speaking) | `2c7ba794c8` | CC BY-NC-SA 3.0 | 103 |
| The Basics of General, Organic, and Biological Chemistry | [`text_the-basics-of-general-organic-and-biological-chemistry`](https://github.com/saylordotorg/text_the-basics-of-general-organic-and-biological-chemistry) | `2aa4c6bcd3` | CC BY-NC-SA 3.0 | 177 |
| The Power of Selling | [`text_the-power-of-selling`](https://github.com/saylordotorg/text_the-power-of-selling) | `192c8f9143` | CC BY-NC-SA 3.0 | 83 |
| The Sustainable Business Case Book | [`text_the-sustainable-business-case-book`](https://github.com/saylordotorg/text_the-sustainable-business-case-book) | `4b576dafda` | CC BY-NC-SA 3.0 | 76 |
| Understanding Media and Culture: An Introduction to Mass Communication | [`text_understanding-media-and-culture-an-introduction-to-mass-communication`](https://github.com/saylordotorg/text_understanding-media-and-culture-an-introduction-to-mass-communication) | `dc2b219f4d` | CC BY-NC-SA 3.0 | 87 |
| World Regional Geography: People, Places and Globalization | [`text_world-regional-geography-people-places-and-globalization`](https://github.com/saylordotorg/text_world-regional-geography-people-places-and-globalization) | `6aaa87dcf4` | CC BY-NC-SA 3.0 | 77 |
