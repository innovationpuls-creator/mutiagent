export const DEMO_USER = {
	uid: "demo-user-1",
	username: "林一禾",
	identifier: "demo@onetree.local",
	role: "student" as const,
	school: "示例大学",
	major: "计算机科学与技术",
	class_name: "计科 2401",
	provider: "password",
	is_active: true,
	created_at: "2026-09-01T08:00:00Z",
	last_login_at: "2026-12-23T08:00:00Z",
};

export const DEMO_ADMIN_USER = {
	...DEMO_USER,
	uid: "demo-admin-1",
	username: "陈老师",
	identifier: "admin@onetree.local",
	role: "admin" as const,
};

export const DEMO_COURSE_ID = "year_1_course_2";

export const DEMO_PROFILE_DASHBOARD = {
	hasCompleteProfile: true,
	profile: {
		currentGrade: "大一",
		major: "计算机科学与技术",
		learningStage: "课程打基础",
		hasClearGoal: "是",
		learningMethodPreference: "先看直观例子，再用代码验证",
		learningPacePreference: "工作日晚上 + 周末集中",
		contentPreference: ["图文讲解", "交互动画", "代码练习"],
		needGuidance: "需要",
		knowledgeFoundation: "写过基础循环与函数，指针还不熟",
		strengths: "动手意愿强，习惯用小例子核对理解",
		weaknesses: "渐进复杂度证明与指针内存模型薄弱",
		experience: "完成过 C 语言课程小作业",
		shortTermGoal: "掌握复杂度分析与常见数据结构",
		longTermGoal: "打好系统与算法基础，能独立做完整工程项目",
		weeklyAvailableTime: "每周 10 小时",
		constraints: "期中周时间较少",
	},
	profileCompleteness: 100,
	profileSummaryText:
		"大一计算机学生，喜欢先看直观例子再用代码验证，近期目标是扎牢复杂度分析与数据结构。",
	todayLearning: {
		title: "今日学习",
		description: "继续学习《数学基础与复杂度分析》第一章。",
		source: "学习路径智能体",
		currentLearningCourse: {
			grade_id: "year_1",
			course_node_id: DEMO_COURSE_ID,
			course_or_chapter_theme: "数学基础与复杂度分析",
			course_goal: "掌握指数、对数、渐进记号，能分析简单代码的复杂度",
			time_arrangement: {
				semester_scope: "上学期",
				duration: "4 周",
				pace_reason: "先打牢增长率与渐进分析基础，再进入数组与链表",
			},
			current_focus: "1.1 为什么阶乘会反超指数",
			progress_state: "in_progress",
			next_action: "继续阅读并完成第一章测验",
		},
		currentCourseDetail: null,
		currentCourseOutline: {
			course_id: DEMO_COURSE_ID,
			course_name: "数学基础与复杂度分析",
			grade_year: "year_1",
			personalization_summary:
				"先用直观例子比较增长率，再用 C 代码验证并过渡到大 O 记号。",
			sections: [
				{
					section_id: "1",
					parent_section_id: null,
					depth: 1,
					title: "第一章：复杂度分析入门",
					order_index: 1,
					description: "比较常见增长率，掌握大 O 记号",
					key_knowledge_points: ["阶乘与指数", "大 O 记号"],
				},
				{
					section_id: "1.1",
					parent_section_id: "1",
					depth: 2,
					title: "为什么阶乘会反超指数",
					order_index: 2,
					description: "比较 n! 与 2^n 的增长",
					key_knowledge_points: ["比值判别", "循环验证"],
				},
				{
					section_id: "1.2",
					parent_section_id: "1",
					depth: 2,
					title: "大 O 记号与渐进分析",
					order_index: 3,
					description: "用定义描述运行时间的上界",
					key_knowledge_points: ["大 O 定义", "主项提取"],
				},
				{
					section_id: "2",
					parent_section_id: null,
					depth: 1,
					title: "第二章：分析真实代码",
					order_index: 4,
					description: "处理嵌套循环与提前退出",
					key_knowledge_points: ["嵌套循环", "摊还成本"],
				},
				{
					section_id: "2.1",
					parent_section_id: "2",
					depth: 2,
					title: "嵌套循环的执行次数",
					order_index: 5,
					description: "分析内层上界随外层变化的循环",
					key_knowledge_points: ["求和公式", "三角循环"],
				},
			],
			learning_sequence: ["1", "1.1", "1.2", "2", "2.1"],
			total_estimated_hours: "6 小时",
		},
		gradeCourses: [],
		followingCourses: [],
	},
	recommendations: [
		{
			title: "继续阅读 1.1 为什么阶乘会反超指数",
			reason: "包含公式推导、C 代码和可逐步播放的交互动画。",
			action_path: `/leaf/${DEMO_COURSE_ID}?section_id=1.1`,
		},
		{
			title: "完成第一章测验",
			reason: "共 3 道题（含 C 语言代码题），高于 70 分即可解锁第二章。",
			action_path: `/forest/${DEMO_COURSE_ID}?chapter_id=1`,
		},
	],
};

export const DEMO_BRANCH_OVERVIEW = {
	years: {
		year_1: {
			grade_id: "year_1",
			grade_name: "大一",
			has_courses: true,
			has_outline_content: true,
			is_clickable: true,
			current_course_id: DEMO_COURSE_ID,
			courses: [
				{
					course_node_id: "year_1_course_1",
					course_or_chapter_theme: "数据结构接口：栈、队列与集合",
					course_goal: "分清抽象接口与底层实现",
					status: "completed",
					has_outline: true,
					source_mode: "textbook",
					time_arrangement: {
						semester_scope: "上学期",
						duration: "3 周",
					},
				},
				{
					course_node_id: DEMO_COURSE_ID,
					course_or_chapter_theme: "数学基础与复杂度分析",
					course_goal: "掌握指数、对数、渐进记号，能分析简单代码的复杂度",
					status: "current",
					has_outline: true,
					source_mode: "textbook",
					time_arrangement: {
						semester_scope: "上学期",
						duration: "4 周",
					},
				},
				{
					course_node_id: "year_1_course_3",
					course_or_chapter_theme: "基于数组的结构",
					course_goal: "理解连续存储、动态扩容与摊还成本",
					status: "locked",
					has_outline: false,
					source_mode: "textbook",
					time_arrangement: {
						semester_scope: "上学期",
						duration: "4 周",
					},
				},
				{
					course_node_id: "year_1_course_4",
					course_or_chapter_theme: "C 语言指针与内存管理",
					course_goal: "补齐指针、堆分配与常见越界排查",
					status: "locked",
					has_outline: false,
					source_mode: "general",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "3 周",
					},
				},
				{
					course_node_id: "year_1_course_5",
					course_or_chapter_theme: "链表",
					course_goal: "实现单链表、双链表的插入与删除",
					status: "locked",
					has_outline: false,
					source_mode: "textbook",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "3 周",
					},
				},
				{
					course_node_id: "year_1_course_6",
					course_or_chapter_theme: "跳表与哈希表",
					course_goal: "掌握期望时间复杂度与冲突处理",
					status: "locked",
					has_outline: false,
					source_mode: "textbook",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "4 周",
					},
				},
			],
		},
		year_2: {
			grade_id: "year_2",
			grade_name: "大二",
			has_courses: false,
			has_outline_content: false,
			is_clickable: false,
			current_course_id: null,
			courses: [],
		},
		year_3: {
			grade_id: "year_3",
			grade_name: "大三",
			has_courses: false,
			has_outline_content: false,
			is_clickable: false,
			current_course_id: null,
			courses: [],
		},
		year_4: {
			grade_id: "year_4",
			grade_name: "大四",
			has_courses: false,
			has_outline_content: false,
			is_clickable: false,
			current_course_id: null,
			courses: [],
		},
	},
	updated_at: "2026-12-18T10:00:00Z",
};

const GROWTH_ANIMATION_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 18px 20px 16px;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    background: #fdf6ec;
    color: #1f333e;
  }
  .legend { display: flex; gap: 16px; font-size: 13px; margin-bottom: 14px; align-items: center; }
  .dot { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
  .chart {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 14px;
    align-items: end;
    height: 185px;
    padding: 26px 8px 6px;
    border-bottom: 1px solid #dfd3c3;
  }
  .group { display: flex; flex-direction: column; align-items: center; gap: 8px; opacity: 0; transform: translateY(8px); transition: opacity .28s ease, transform .28s ease; }
  .group.visible { opacity: 1; transform: translateY(0); }
  .bars { display: flex; align-items: end; gap: 8px; height: 132px; }
  .col { display: flex; flex-direction: column; align-items: center; justify-content: end; gap: 4px; height: 100%; }
  .val { font-size: 12px; font-variant-numeric: tabular-nums; color: #364b56; }
  .bar { width: 28px; border-radius: 7px 7px 3px 3px; transition: height .32s ease; }
  .bar.fact { background: #ec9c63; }
  .bar.fact.win { background: #cf6b34; }
  .bar.pow { background: #c5e3f0; }
  .label { font-size: 13px; color: #566872; }
  .footer { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; gap: 12px; flex-wrap: wrap; }
  .caption { font-size: 13px; color: #3c505b; }
  .controls { display: flex; align-items: center; gap: 8px; }
  .dots { display: flex; gap: 5px; }
  .step-dot { width: 14px; height: 4px; border-radius: 2px; background: #e3d6c5; }
  .step-dot.active { background: #ec9c63; width: 22px; }
  button {
    border: 1px solid #d9cbb8; background: #fffaf3; color: #243844;
    border-radius: 999px; padding: 5px 12px; font-size: 12px; cursor: pointer;
  }
  button.primary { background: #ec9c63; border-color: #ec9c63; color: #fff; }
  button:disabled { opacity: .45; cursor: default; }
</style>
</head>
<body>
  <div class="legend">
    <span><span class="dot" style="background:#ec9c63"></span>n!</span>
    <span><span class="dot" style="background:#c5e3f0"></span>2ⁿ（柱高按对数）</span>
  </div>
  <div class="chart" id="chart"></div>
  <div class="footer">
    <div class="caption" id="caption"></div>
    <div class="controls">
      <button id="prev">上一步</button>
      <div class="dots" id="dots"></div>
      <button id="next" class="primary">下一步</button>
      <button id="reset">重播</button>
    </div>
  </div>
  <script>
    const data = [
      { n: 1, fact: 1, pow: 2, text: "1/5 n = 1：1 比 2，指数领先" },
      { n: 2, fact: 2, pow: 4, text: "2/5 n = 2：2 比 4，仍是指数更大" },
      { n: 3, fact: 6, pow: 8, text: "3/5 n = 3：6 比 8，差距已经缩小" },
      { n: 4, fact: 24, pow: 16, text: "4/5 n = 4：24 比 16，阶乘反超" },
      { n: 5, fact: 120, pow: 32, text: "5/5 n = 5：120 比 32，差距继续拉大" }
    ];
    let step = 4;
    const h = (v) => Math.max(20, Math.round(Math.log2(v + 1) * 18));
    function render() {
      const chart = document.getElementById("chart");
      chart.innerHTML = data.map((d, i) => {
        const cls = i < step ? "group visible" : "group";
        const win = d.fact > d.pow ? " win" : "";
        return '<div class="' + cls + '">' +
          '<div class="bars">' +
            '<div class="col"><span class="val">' + d.fact + '</span><div class="bar fact' + win + '" style="height:' + (i < step ? h(d.fact) : 4) + 'px"></div></div>' +
            '<div class="col"><span class="val">' + d.pow + '</span><div class="bar pow" style="height:' + (i < step ? h(d.pow) : 4) + 'px"></div></div>' +
          '</div>' +
          '<div class="label">n = ' + d.n + '</div>' +
        '</div>';
      }).join("");
      document.getElementById("caption").textContent = data[step - 1].text;
      document.getElementById("dots").innerHTML = data.map((_, i) => '<span class="step-dot' + (i === step - 1 ? ' active' : '') + '"></span>').join("");
      document.getElementById("prev").disabled = step <= 1;
      document.getElementById("next").disabled = step >= data.length;
    }
    document.getElementById("prev").onclick = () => { if (step > 1) { step--; render(); } };
    document.getElementById("next").onclick = () => { if (step < data.length) { step++; render(); } };
    document.getElementById("reset").onclick = () => { step = 1; render(); };
    render();
  </script>
</body>
</html>`;

export const SECTION_1_1_COMPOSED = {
	section_id: "1.1",
	parent_section_id: "1",
	title: "为什么阶乘会反超指数",
	markdown: "# 为什么阶乘会反超指数",
	generated_at: "2026-12-18T10:12:00Z",
	blocks: [
		{
			type: "markdown",
			markdown: [
				"## 学习目标",
				"",
				"- 说清楚 $n!$ 和 $2^n$ 每一步各乘了什么",
				"- 用一段 C 代码找到阶乘第一次超过指数的位置",
				"",
				"## 核心概念",
				"",
				"把两者写成比值就能一眼看清增长率的变化：",
				"",
				"$$\\frac{n!}{2^n} = \\prod_{k=1}^{n} \\frac{k}{2}, \\qquad \\frac{4!}{2^4} = \\frac{24}{16} = 1.5$$",
				"",
				"| $n$ | $n!$ | $2^n$ | 比值 |",
				"| ---: | ---: | ---: | ---: |",
				"| 3 | 6 | 8 | 0.75 |",
				"| 4 | 24 | 16 | 1.50 |",
				"| 5 | 120 | 32 | 3.75 |",
				"",
				"```c",
				"int first_exceed(void) {",
				"    int n = 1;",
				"    long fact = 1, power = 2;",
				"    while (fact <= power) { /* n! <= 2^n 时继续 */",
				"        n++;",
				"        fact *= n;          /* 乘的数越来越大 */",
				"        power *= 2;         /* 永远只乘 2 */",
				"    }",
				"    return n;               /* 4 */",
				"}",
				"```",
				"",
				"## 来源",
				"",
				"《开放数据结构》（Open Data Structures）第 1 章（演示合成数据）。",
			].join("\n"),
		},
		{
			type: "animation",
			brief_id: "anim_growth",
			title: "n! 从哪一步开始反超 2ⁿ",
			status: "available",
			html: GROWTH_ANIMATION_HTML,
		},
		{
			type: "video",
			brief_id: "video_growth",
			title: "增长率直觉补充",
			purpose: "通过图形比较常见复杂度量级",
			status: "unavailable",
			videos: [],
		},
	],
};

export const SECTION_1_2_COMPOSED = {
	section_id: "1.2",
	parent_section_id: "1",
	title: "大 O 记号与渐进分析",
	markdown: "# 大 O 记号与渐进分析",
	generated_at: "2026-12-18T10:15:00Z",
	blocks: [
		{
			type: "markdown",
			markdown: [
				"## 学习目标",
				"",
				"- 用常数 $c$ 和阈值 $n_0$ 说明大 O 上界",
				"- 忽略低阶项与常数系数，判断常见代码段的量级",
				"",
				"## 核心概念",
				"",
				"若存在正整数 $n_0$ 和常数 $c > 0$，使所有 $n \\ge n_0$ 都满足 $0 \\le f(n) \\le c \\cdot g(n)$，则记作 $f(n) = O(g(n))$。",
				"",
				"## 步骤讲解",
				"",
				"1. 先标出每条基本操作的执行次数。",
				"2. 把各层循环的次数相乘或相加，写出完整表达式。",
				"3. 保留随 $n$ 增长最快的一项，去掉常数系数。",
				"",
				"## 来源",
				"",
				"《开放数据结构》（Open Data Structures）第 1 章（演示合成数据）。",
			].join("\n"),
		},
	],
};

export const DEMO_LEAF_BASE = {
	access_state: "available",
	course: {
		course_node_id: DEMO_COURSE_ID,
		grade_id: "year_1",
		course_or_chapter_theme: "数学基础与复杂度分析",
		course_goal: "掌握指数、对数、渐进记号，能分析简单代码的复杂度",
		status: "current",
		has_outline: true,
		source_mode: "textbook",
	},
	outline: {
		course_id: DEMO_COURSE_ID,
		course_name: "数学基础与复杂度分析",
		sections: [
			{
				section_id: "1",
				parent_section_id: null,
				title: "第一章：复杂度分析入门",
			},
			{
				section_id: "1.1",
				parent_section_id: "1",
				title: "为什么阶乘会反超指数",
			},
			{
				section_id: "1.2",
				parent_section_id: "1",
				title: "大 O 记号与渐进分析",
			},
			{
				section_id: "2",
				parent_section_id: null,
				title: "第二章：分析真实代码",
			},
			{
				section_id: "2.1",
				parent_section_id: "2",
				title: "嵌套循环的执行次数",
			},
		],
	},
	sections: [
		{
			section_id: "1",
			parent_section_id: null,
			depth: 1,
			title: "第一章：复杂度分析入门",
			order_index: 1,
			description: "比较常见增长率，掌握大 O 记号",
			key_knowledge_points: ["阶乘与指数", "大 O 记号"],
			source_textbook_id: "tb-ods",
			source_textbook_title: "开放数据结构",
			source_section_ids: ["1"],
			source_section_titles: ["第一章：复杂度分析入门"],
			source_content_chars: 2800,
		},
		{
			section_id: "1.1",
			parent_section_id: "1",
			depth: 2,
			title: "为什么阶乘会反超指数",
			order_index: 2,
			description: "比较 n! 与 2^n 的增长",
			key_knowledge_points: ["比值判别", "循环验证"],
			source_textbook_id: "tb-ods",
			source_textbook_title: "开放数据结构",
			source_section_ids: ["1.1"],
			source_section_titles: ["为什么阶乘会反超指数"],
			source_content_chars: 1400,
		},
		{
			section_id: "1.2",
			parent_section_id: "1",
			depth: 2,
			title: "大 O 记号与渐进分析",
			order_index: 3,
			description: "用定义描述运行时间的上界",
			key_knowledge_points: ["大 O 定义", "主项提取"],
			source_textbook_id: "tb-ods",
			source_textbook_title: "开放数据结构",
			source_section_ids: ["1.2"],
			source_section_titles: ["大 O 记号与渐进分析"],
			source_content_chars: 1400,
		},
		{
			section_id: "2",
			parent_section_id: null,
			depth: 1,
			title: "第二章：分析真实代码",
			order_index: 4,
			description: "处理嵌套循环与提前退出",
			key_knowledge_points: ["嵌套循环", "摊还成本"],
			source_textbook_id: "tb-ods",
			source_textbook_title: "开放数据结构",
			source_section_ids: ["2"],
			source_section_titles: ["第二章：分析真实代码"],
			source_content_chars: 2200,
		},
		{
			section_id: "2.1",
			parent_section_id: "2",
			depth: 2,
			title: "嵌套循环的执行次数",
			order_index: 5,
			description: "分析内层上界随外层变化的循环",
			key_knowledge_points: ["求和公式", "三角循环"],
			source_textbook_id: "tb-ods",
			source_textbook_title: "开放数据结构",
			source_section_ids: ["2.1"],
			source_section_titles: ["嵌套循环的执行次数"],
			source_content_chars: 1100,
		},
	],
	section_composed_markdowns: {
		"1.1": SECTION_1_1_COMPOSED,
		"1.2": SECTION_1_2_COMPOSED,
	} as Record<string, unknown>,
	section_resource_errors: {},
	section_progress: {
		"1.1": {
			markdown: "completed",
			video: "completed",
			animation: "completed",
			compose: "completed",
		},
		"1.2": {
			markdown: "completed",
			video: "completed",
			animation: "completed",
			compose: "completed",
		},
	} as Record<string, Record<string, string>>,
	chapter_progress: [
		{
			chapter_id: "1",
			state: "available",
			best_score: 0,
			latest_score: null,
			latest_passed: null,
			passing_score: 70,
			weak_section_ids: [],
		},
		{
			chapter_id: "2",
			state: "locked",
			best_score: 0,
			latest_score: null,
			latest_passed: null,
			passing_score: 70,
			weak_section_ids: [],
		},
	],
	generation_status: null,
	can_generate: true,
	first_generatable_chapter_id: "1",
	locked_reason: null,
};

export const DEMO_QUIZ = {
	quiz_id: "quiz-demo-ch1",
	quiz_version: "d".repeat(64),
	course_node_id: DEMO_COURSE_ID,
	chapter_id: "1",
	status: "ready",
	questions: [
		{
			question_id: "q1",
			type: "single_choice",
			prompt: "$n$ 从 1 开始增大，$n!$ 第一次超过 $2^n$ 是在哪一步？",
			options: [
				{ option_id: "A", text: "$n = 2$" },
				{ option_id: "B", text: "$n = 3$" },
				{ option_id: "C", text: "$n = 4$" },
				{ option_id: "D", text: "始终不会超过" },
			],
			starter_code: "",
			image_prompt: "",
			points: 30,
		},
		{
			question_id: "q2",
			type: "short_answer",
			prompt: "请用一句话说明大 O 记号里为什么可以忽略低阶项和常数系数。",
			options: [],
			starter_code: "",
			image_prompt: "",
			points: 30,
		},
		{
			question_id: "q3",
			type: "code",
			prompt:
				"补全 `first_exceed`，返回满足 $n! > 2^n$ 的最小正整数 $n$：\n\n- 只用一层循环\n- 每一步在上一轮结果上更新",
			options: [],
			starter_code:
				"int first_exceed(void) {\n    int n = 1;\n    long fact = 1, power = 2;\n    while (fact <= power) {\n        n++;\n        fact *= n;\n        power *= 2;\n    }\n    return n;\n}",
			image_prompt: "",
			points: 40,
		},
	],
	generation_error: "",
	created_at: "2026-12-18T10:20:00Z",
	updated_at: "2026-12-18T10:20:00Z",
};

export const DEMO_CANOPY = {
	courses: [
		{
			id: "year_1_course_1",
			title: "数据结构接口：栈、队列与集合",
			grade: "year_1",
			status: "completed",
			score: 90,
			description: "分清抽象接口与底层实现",
			prerequisite_ids: [],
		},
		{
			id: DEMO_COURSE_ID,
			title: "数学基础与复杂度分析",
			grade: "year_1",
			status: "current",
			score: 96,
			description: "掌握指数、对数、渐进记号，能分析简单代码的复杂度",
			prerequisite_ids: ["year_1_course_1"],
		},
		{
			id: "year_1_course_3",
			title: "基于数组的结构",
			grade: "year_1",
			status: "locked",
			score: null,
			description: "理解连续存储、动态扩容与摊还成本",
			prerequisite_ids: [DEMO_COURSE_ID],
		},
	],
	growth_stage: 3,
	completed_count: 1,
	active_rate: 33,
	avg_score: 93,
	quiz_attempts: 3,
	milestones: [
		{
			date: "2026.12.10",
			title: "萌芽期 - 画像建立完成",
			desc: "完成开场对话，有了自己的学习画像。",
			reached: true,
		},
		{
			date: "2026.12.11",
			title: "繁枝期 - 学习路径规划完成",
			desc: "学习路径智能体排好了课程顺序。",
			reached: true,
		},
		{
			date: "2026.12.12",
			title: "叶茂期 - 点亮第一门课程",
			desc: "第一门课程有了章节大纲与交互动画。",
			reached: true,
		},
		{
			date: "2026.12.14",
			title: "成林期 - 开启首次章节测验",
			desc: "完成第一次章节测验并得到批改。",
			reached: true,
		},
		{
			date: "2026.12.16",
			title: "成森期 - 顺利通过首门测验",
			desc: "第一章测验得分 96 分，解锁第二章。",
			reached: true,
		},
	],
	focus_course_id: DEMO_COURSE_ID,
};

export const DEMO_GROWTH_REPORT = {
	overview:
		"你已经通过数学基础与复杂度分析第一章（96 分），第二章首次尝试 62 分、复测提升到 88 分。增长率比较较稳，嵌套循环的计数还需要巩固。",
	strengths: [
		{
			title: "能用代码验证增长快慢",
			body: "第一章首次作答得到 96 分，代码题一次写对，每一步都在上一步的结果上更新。",
			evidence_ids: ["quiz:ch1", "chapter:1.1"],
		},
	],
	improvements: [
		{
			title: "嵌套循环的执行次数",
			body: "第二章首次 62 分，失分集中在内层循环上界随外层变化的情况，最近一次提高到 88 分。",
			evidence_ids: ["quiz:ch2"],
		},
	],
	actions: [
		{
			title: "重做循环计数的例题",
			body: "先手算 n = 4 时内层循环执行几次，再写出通式。",
			evidence_ids: ["quiz:ch2"],
			check: "能不查资料写出三角循环的求和结果",
			course_id: DEMO_COURSE_ID,
		},
	],
	generated_at: "2026-12-18T16:30:00Z",
	stats: { passed_chapters: 2, tested_chapters: 2, attempts: 3 },
	evidence: [
		{
			id: "quiz:ch1",
			kind: "quiz",
			title: "数学基础与复杂度分析 · 章节 1",
			detail:
				"作答 1 次；首次 96 分，最近 96 分；最近作答 2026-12-12T12:10:00+00:00。分数变化仅描述记录，不等同能力增长。",
			course_id: DEMO_COURSE_ID,
		},
		{
			id: "chapter:1.1",
			kind: "chapter",
			title: "数学基础与复杂度分析 · 为什么阶乘会反超指数",
			detail: "章节说明：比较 n! 与 2^n 的增长",
			course_id: DEMO_COURSE_ID,
		},
		{
			id: "quiz:ch2",
			kind: "quiz",
			title: "数学基础与复杂度分析 · 章节 2",
			detail:
				"作答 2 次；首次 62 分，最近 88 分；最近作答 2026-12-16T12:40:00+00:00。分数变化仅描述记录，不等同能力增长。",
			course_id: DEMO_COURSE_ID,
		},
	],
	coverage: "统计覆盖累计记录；正文判断关联具体测验与小节（演示合成数据）。",
};

export const DEMO_MODEL_CONFIG = {
	providers: [
		{
			provider_id: "deepseek",
			display_name: "DeepSeek",
			is_builtin: true,
			protocol: "openai-completions",
			base_url: "https://api.deepseek.com/v1",
			headers: {},
			auth_type: "api_key",
			has_secret: true,
			secret_mask: "••••71ab",
			oauth_status: null,
			oauth_expires_at: null,
			oauth_account_label: null,
			enabled: true,
			updated_at: "2026-12-18T08:00:00Z",
		},
		{
			provider_id: "openai",
			display_name: "OpenAI",
			is_builtin: true,
			protocol: "openai-responses",
			base_url: "",
			headers: {},
			auth_type: "api_key",
			has_secret: true,
			secret_mask: "••••92f0",
			oauth_status: null,
			oauth_expires_at: null,
			oauth_account_label: null,
			enabled: true,
			updated_at: "2026-12-18T08:00:00Z",
		},
	],
	custom_models: [
		{
			id: "cm-vision",
			provider_id: "openai",
			model_id: "gpt-4o",
			display_name: "GPT-4o（视觉）",
			reasoning: false,
			vision: true,
			tools: true,
			context_window: 128000,
			max_tokens: 8192,
		},
	],
	preferences: {
		config_mode: "advanced",
		default_model_ref: { provider_id: "deepseek", model_id: "deepseek-chat" },
		default_vision_model_ref: { provider_id: "openai", model_id: "gpt-4o" },
		default_thinking_level: "medium",
		runtime_options: {},
		slot_bindings: {
			chat_profile: {
				primary: { provider_id: "deepseek", model_id: "deepseek-chat" },
				thinking_level: "low",
				fallbacks: [],
			},
			quiz_vision: {
				primary: { provider_id: "openai", model_id: "gpt-4o" },
				thinking_level: "medium",
				fallbacks: [],
			},
		},
		updated_at: "2026-12-18T08:00:00Z",
	},
};

export const DEMO_MODEL_CATALOG = {
	providers: [
		{
			id: "deepseek",
			name: "DeepSeek",
			supports_api_key: true,
			supports_oauth: false,
			models: [
				{
					id: "deepseek-chat",
					name: "DeepSeek Chat",
					api: "openai-completions",
					reasoning: false,
					vision: false,
					tools: true,
					context_window: 64000,
					max_tokens: 8192,
				},
			],
		},
		{
			id: "openai",
			name: "OpenAI",
			supports_api_key: true,
			supports_oauth: false,
			models: [
				{
					id: "gpt-4o",
					name: "GPT-4o",
					api: "openai-responses",
					reasoning: false,
					vision: true,
					tools: true,
					context_window: 128000,
					max_tokens: 8192,
				},
			],
		},
	],
};

export const DEMO_USAGE_SUMMARY = {
	days: 30,
	total_requests: 128,
	total_tokens: 412600,
	total_cost_usd: 1.42,
	buckets: [
		{
			date: "2026-12-16",
			scene: "chat_profile",
			requests: 28,
			success_requests: 28,
			input_tokens: 52000,
			output_tokens: 18400,
			cache_read_tokens: 12000,
			cache_write_tokens: 0,
			reasoning_tokens: 0,
			estimated_cost_usd: 0.14,
		},
		{
			date: "2026-12-17",
			scene: "course_resources",
			requests: 64,
			success_requests: 63,
			input_tokens: 180000,
			output_tokens: 92000,
			cache_read_tokens: 24000,
			cache_write_tokens: 0,
			reasoning_tokens: 0,
			estimated_cost_usd: 0.86,
		},
		{
			date: "2026-12-18",
			scene: "growth_report",
			requests: 36,
			success_requests: 36,
			input_tokens: 48200,
			output_tokens: 22000,
			cache_read_tokens: 8000,
			cache_write_tokens: 0,
			reasoning_tokens: 0,
			estimated_cost_usd: 0.42,
		},
	],
};

export const DEMO_ADMIN_TEXTBOOKS = [
	{
		textbook_id: "tb-ods",
		title: "开放数据结构",
		original_title: "Open Data Structures",
		description: "公开教材，按章节解析并翻译为中文（演示数据）。",
		source_name: "Open Data Structures",
		source_url: "https://opendatastructures.org",
		language: "zh",
		status: "published",
		student_availability_status: "available",
		outline_confirmed: true,
		parse_status: "ready",
		section_count: 18,
		created_at: "2026-11-10T08:00:00Z",
		updated_at: "2026-12-10T08:00:00Z",
	},
];
