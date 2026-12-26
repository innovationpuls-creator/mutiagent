/**
 * 比产品做得更好的地方。产品代码是起点，不是标准：这里的取值覆盖产品的同名令牌。
 * 每条都要写原因；差异清单 DIFFERENCES.md 由这张表和 src/improve.css 生成。
 */
export const IMPROVED = {
	"color-background": {
		value: "oklch(95.2% 0.032 77)",
		why: "原来偏桃色，珊瑚色和灰字在上面都显脏",
	},
	"color-background-warm": {
		value: "oklch(92.5% 0.046 72)",
		why: "跟着纸面调整",
	},
	"color-surface": {
		value: "oklch(97.6% 0.017 77)",
		why: "跟着纸面调整",
	},
	"color-surface-raised": {
		value: "oklch(99.4% 0.006 78)",
		why: "跟着纸面调整，卡片和纸面分得更清",
	},
	"color-surface-inset": {
		value: "oklch(91.2% 0.03 75)",
		why: "跟着纸面调整",
	},
	"color-text-secondary": {
		value: "oklch(39% 0.035 235)",
		why: "和加深后的次要灰字拉开一档",
	},
	"color-text-muted": {
		value: "oklch(48% 0.03 235)",
		why: "原来 3.2 到 4.1，读不清",
	},
	"color-primary": {
		value: "oklch(72% 0.142 42)",
		why: "原来是橙色，和按钮、滑块、进度环不是同一个珊瑚",
	},
	"color-primary-hover": {
		value: "oklch(67% 0.148 41)",
		why: "跟着主色调整",
	},
	"color-primary-text": {
		value: "oklch(48% 0.13 38)",
		why: "跟着主色调整",
	},
	"color-primary-soft": {
		value: "oklch(91.5% 0.045 48)",
		why: "跟着主色调整",
	},
	"color-on-primary": {
		value: "oklch(23% 0.05 40)",
		why: "主按钮文字更清楚",
	},
	"gradient-coral": {
		value: "linear-gradient(180deg, oklch(76% 0.13 46), oklch(71% 0.145 40))",
		why: "原来渐变的末端就是错误红",
	},
	"color-focus-ring": {
		value: "oklch(48% 0.13 38)",
		why: "原来约 1.3，键盘操作时看不见",
	},
	"color-error": {
		value: "oklch(50% 0.165 20)",
		why: "原来当文字只有约 2.1；色相也和珊瑚分开",
	},
	"color-error-bg": {
		value: "oklch(92.5% 0.035 16)",
		why: "跟着错误色调整",
	},
	"color-success": {
		value: "oklch(43% 0.1 145)",
		why: "原来 1.8，圆点看不清；比珊瑚和警告色深一档，不只靠红绿区分",
	},
	"color-intent-success": {
		value: "oklch(43% 0.1 145)",
		why: "和完成色统一",
	},
	"color-success-bg": {
		value: "oklch(90% 0.055 145)",
		why: "原来和纸面几乎同色",
	},
	"color-warning": {
		value: "oklch(57% 0.115 70)",
		why: "原来 1.4，圆点看不清",
	},
	"color-warning-bg": {
		value: "oklch(90% 0.08 82)",
		why: "原来和纸面同色，胶囊没有形状",
	},
	"color-intent-warning": {
		value: "oklch(57% 0.115 70)",
		why: "原来在浅底上约 1.9，图形看不清；和警告色统一",
	},
	"color-intent-info": {
		value: "oklch(55% 0.09 250)",
		why: "原来在浅底上约 2.1，图形看不清",
	},
	"dark-text-muted": {
		value: "oklch(69% 0.02 235)",
		why: "原来在抬起的深色层上只有 4.0 到 4.3",
	},
	"font-mono": {
		value: '"LXGW WenKai Mono", ui-monospace, "LXGW WenKai", monospace',
		why: "没装霞鹜等宽的电脑上，代码会落到不等宽的字体",
	},
	"color-disabled-text": {
		value: "oklch(49% 0.02 235)",
		why: "禁用控件里的值也要能读",
	},
	"color-disabled-bg": {
		value: "oklch(91% 0.014 78)",
		why: "原来比可用的按钮还重",
	},
	"color-overlay": {
		value: "oklch(26% 0.03 50 / 0.36)",
		why: "原来的蓝黑遮罩叠在暖纸上发灰绿",
	},
	"color-primary-graphic": {
		value: "oklch(58% 0.14 45)",
		why: "新增。进度环和圆点用主色时对比度不到 3",
	},
	"color-control-border": {
		value: "oklch(57% 0.035 65)",
		why: "新增。输入框的边原来约 1.6，看不出哪里能填",
	},
	"color-border": {
		value: "oklch(85% 0.024 76)",
		why: "跟着纸面调整",
	},
	"color-border-subtle": {
		value: "oklch(62% 0.03 72 / 0.26)",
		why: "跟着纸面调整",
	},
	"material-dark-panel": {
		value: "oklch(25% 0.036 240)",
		why: "原来接近纯黑，在暖纸上像个洞",
	},
	"material-dark-panel-raised": {
		value: "oklch(30% 0.036 240)",
		why: "跟着深墨调整",
	},
	"dark-surface": {
		value: "oklch(23% 0.036 240)",
		why: "跟着深墨调整",
	},
	"dark-surface-raised": {
		value: "oklch(28% 0.036 240)",
		why: "跟着深墨调整",
	},
	"dark-surface-inset": {
		value: "oklch(18% 0.034 240)",
		why: "凹槽和底分得开",
	},
	"gradient-night": {
		value:
			"linear-gradient(160deg, oklch(27% 0.036 240), oklch(22% 0.036 240))",
		why: "跟着深墨调整",
	},
	"stage-coral-text": {
		value: "oklch(48% 0.13 38)",
		why: "和 color-primary-text 统一",
	},
	"overlay-blur": {
		value: "blur(0)",
		why: "模糊会把刚按下的按钮抹成一团，看不出浮层从哪里来",
	},
	"shadow-inset": {
		value: "inset 0 1px 2px oklch(38% 0.03 60 / 0.07)",
		why: "原来有蓝灰的内影和白边，像挖出来的槽",
	},
	"shadow-md": {
		value:
			"0 1px 2px oklch(38% 0.04 55 / 0.07), 0 8px 24px oklch(38% 0.04 55 / 0.09)",
		why: "换成暖色影子",
	},
	"shadow-lg": {
		value:
			"0 2px 6px oklch(34% 0.04 55 / 0.08), 0 20px 48px oklch(34% 0.04 55 / 0.16)",
		why: "原来太淡，浮层抬不起来",
	},
	"text-button": {
		value: "1rem",
		why: "整数字号，文字才能垂直居中",
	},
	"text-body-sm": {
		value: "0.875rem",
		why: "整数字号",
	},
	"tracking-stage-eyebrow": {
		value: "0.04em",
		why: "原来的字距把“第 3 章”拆散了",
	},
};

/** 把改进盖到产品变量上，返回差异；产品已经改成一样的，提醒删掉这一条。 */
export function improve(vars) {
	const changes = [];
	const done = [];
	for (const [name, { value, why }] of Object.entries(IMPROVED)) {
		const before = vars.get(name);
		if (before === value) done.push(name);
		else changes.push({ name, before, value, why });
		vars.set(name, value);
	}
	if (done.length)
		console.log(
			`产品已经和改进一致，可以从 build/improve.mjs 删掉：${done.join("、")}`,
		);
	return changes;
}

const cell = (text) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ");

/** improve.css 里每段开头写 `/* 组件：改了什么。原因 *\/`。 */
const styleNotes = (css) =>
	[...css.matchAll(/^\/\* ([^：*]+)：([^*]+?) \*\/$/gm)].map((m) => ({
		where: m[1].trim(),
		what: m[2].trim(),
	}));

export function differencesDoc(changes, css, extra) {
	const rows = (list) => list.map((r) => `| ${r.map(cell).join(" | ")} |`);
	return [
		"# 和产品的差异",
		"",
		"这套系统从产品代码出发，下面这些地方做了改进，所以和产品现在的样子不同。新作品以这里为准；产品要不要跟上，由你决定。",
		"",
		"## 令牌",
		"",
		"| 令牌 | 产品 | 这里 | 原因 |",
		"| --- | --- | --- | --- |",
		...rows(
			changes.map((c) => [
				`\`${c.name}\``,
				c.before ? `\`${c.before}\`` : "没有",
				`\`${c.value}\``,
				c.why,
			]),
		),
		"",
		"## 组件样式",
		"",
		"| 位置 | 改了什么 |",
		"| --- | --- |",
		...rows(styleNotes(css).map((n) => [n.where, n.what])),
		"",
		"## 新增和行为",
		"",
		"| 位置 | 改了什么 |",
		"| --- | --- |",
		...rows(extra),
		"",
	].join("\n");
}
