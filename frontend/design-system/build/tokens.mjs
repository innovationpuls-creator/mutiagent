/** 令牌：值全部从 tokens.css、brand-surfaces.css 和动效库读出，这里只做归类和换写法。 */

import { contrast } from "./contrast.mjs";
import { customProps, topLevel } from "./css.mjs";
import * as notes from "./notes.mjs";
import { TYPE_FAMILIES, TYPE_GROUPS } from "./type.mjs";

const COLOR_VALUE = /^oklch\([\d.%\s/-]+\)$/;
const MAX_VALUE = 200;

/** 两个文件里顶层 :root 的变量（不含媒体查询里的改写）。 */
export function productVars(sources) {
	const vars = new Map();
	for (const css of sources)
		for (const { prelude, body } of topLevel(css))
			if (prelude === ":root" && body)
				for (const [name, value] of customProps(body)) vars.set(name, value);
	return vars;
}

const number = (n) => {
	const s = n.toFixed(3).replace(/\.?0+$/, "");
	return s.startsWith("0.") ? s.slice(1) : s === "-0" ? "0" : s;
};

/** 缓动函数 → CSS linear()：在长度上限内取尽量多的等距点。 */
export function toLinear(ease) {
	const at = (n) =>
		`linear(${Array.from({ length: n + 1 }, (_, i) => number(ease(i / n))).join(",")})`;
	let n = 12;
	while (at(n + 1).length <= MAX_VALUE) n += 1;
	return at(n);
}

const bezier = (ease) => `cubic-bezier(${ease.join(", ")})`;
const ms = (seconds) => `${Math.round(seconds * 1000)}ms`;

function pick(vars, table) {
	return Object.entries(table).map(([name, usage]) => {
		const value = vars.get(name);
		if (value === undefined) throw new Error(`产品代码里没有 --${name}`);
		return { name, value, usage };
	});
}

function colors(vars) {
	return pick(vars, notes.COLOR).map((entry) => {
		const token = {
			...entry,
			usage: notes.withGrounds(entry.name, entry.usage),
		};
		const alias = /^var\(--([\w-]+)\)$/.exec(token.value)?.[1];
		if (alias) {
			if (!(alias in notes.COLOR))
				throw new Error(`--${token.name} 指向未登记的 --${alias}`);
			return { ...token, value: `{${alias}}` };
		}
		if (!COLOR_VALUE.test(token.value))
			throw new Error(`--${token.name} 不是 oklch：${token.value}`);
		return token;
	});
}

/** 弹簧：曲线和时长都由产品的 compositorTransition 给出，和界面上跑的是同一条。 */
function springs({ springTokens, compositorTransition }) {
	return Object.entries(notes.SPRING).flatMap(([key, usage]) => {
		const { duration, ease } = compositorTransition(springTokens[key]);
		const { visualDuration, bounce } = springTokens[key];
		return [
			{
				name: `spring-${key}`,
				value: toLinear(ease),
				usage: `${usage} 和 spring-${key}-duration 成对使用。原参数 ${visualDuration}s / ${bounce}。`,
			},
			{
				name: `spring-${key}-duration`,
				value: ms(duration),
				usage: `spring-${key} 从起步到停稳的时长。`,
			},
		];
	});
}

function durations(vars, motion) {
	const { motionTokens, travelMotion, springTokens } = motion;
	const here = { x: 0, y: 0, width: 100, height: 100 };
	const far = { x: 9000, y: 0, width: 100, height: 100 };
	return [
		...pick(vars, notes.DURATION),
		{
			name: "duration-lazy",
			value: ms(motionTokens.lazy.duration),
			usage: "抽屉滑入等低频展示。",
		},
		{
			name: "duration-travel-in",
			value: ms(travelMotion.grow.duration),
			usage:
				"进入课程、测验：从按下的控件展开。末段很慢，看上去约 300ms 就到位。",
		},
		{
			name: "duration-travel-out",
			value: ms(travelMotion.shrink.duration),
			usage: "返回：缩回当初按下的控件。",
		},
		{
			name: "duration-rise-min",
			value: `${motion.morphDuration(here, here)}ms`,
			usage: "起点长成浮层的最短时长；离得远、差得大就更久。",
		},
		{
			name: "duration-rise-max",
			value: `${motion.morphDuration(here, far)}ms`,
			usage: "起点长成浮层的最长时长。关闭是打开的 0.6 倍。",
		},
		{
			name: "duration-turn",
			value: ms(springTokens.turn.duration),
			usage: "翻页（turn），只给里程碑。和 ease-turn 成对使用。",
		},
		{
			name: "duration-return",
			value: ms(springTokens.return.duration),
			usage: "送达的结果飞回起点。和 ease-return 成对使用。",
		},
		{
			name: "duration-count-up",
			value: `${motion.COUNT_UP_MS}ms`,
			usage: "统计数字数到当前值。",
		},
		{
			name: "duration-shake",
			value: ms(motion.SHAKE_TRANSITION.duration),
			usage: "校验或保存失败时轻摇一次。",
		},
		{
			name: "stagger-step",
			value: ms(motion.getStaggerDelay(1)),
			usage: "成组出现时，后一个比前一个晚多少。",
		},
		{
			name: "stagger-cap",
			value: ms(motion.getStaggerDelay(9999)),
			usage: "错峰的上限：再往后的一起出现，不让人等。",
		},
	];
}

function easings(vars, motion) {
	return [
		...pick(vars, notes.EASING),
		{
			name: "ease-travel",
			value: bezier(motion.travelMotion.grow.ease),
			usage: "进出课程、测验。",
		},
		{
			name: "ease-rise",
			value: motion.MORPH_EASING,
			usage: "起点长成浮层、缩回起点。",
		},
		{
			name: "ease-turn",
			value: bezier(motion.springTokens.turn.ease),
			usage: "翻页：慢起慢停。",
		},
		{
			name: "ease-return",
			value: bezier(motion.springTokens.return.ease),
			usage: "送达的结果飞回起点，到达时减速。",
		},
	];
}

function typeGroups(vars) {
	return TYPE_GROUPS.map((group) => ({
		...group,
		styles: group.styles.map(({ from, ...style }) => {
			if (!from) return style;
			const rem = /^([\d.]+)rem$/.exec(vars.get(from) ?? "");
			if (!rem) throw new Error(`字号 --${from} 不是 rem`);
			return {
				name: style.name,
				fontSize: `${Number((Number(rem[1]) * 16).toFixed(2))}px`,
				...style,
			};
		}),
	}));
}

export function buildTokens(vars, motion, fonts) {
	for (const [key, stack] of Object.entries(TYPE_FAMILIES))
		if (vars.get(`font-${key}`) !== stack)
			throw new Error(`字体栈 --font-${key} 和产品不一致`);
	const list = (table) => ({ tokens: pick(vars, table) });
	const json = {
		name: "OneTree",
		version: 2,
		color: {
			themes: [{ id: "light", name: "暖纸（唯一主题）" }],
			tokens: colors(vars),
		},
		type: { fonts, families: TYPE_FAMILIES, groups: typeGroups(vars) },
		spacing: list(notes.SPACING),
		radius: list(notes.RADIUS),
		shadow: list(notes.SHADOW),
		duration: {
			note: "日常操作的上限：按压 120、悬停和选中 180、换标签 240、打开浮层 320、进入课程 300。这些是看上去到位的时间，令牌里的时长含收尾，会长一些。更长的只给首屏和里程碑。",
			tokens: durations(vars, motion),
		},
		easing: {
			note: "透明度、颜色和循环用曲线；位移和缩放用弹簧。",
			tokens: easings(vars, motion),
		},
		spring: {
			note: "产品弹簧的等价 CSS 曲线：animation-timing-function 用曲线，animation-duration 用同名的 -duration。",
			tokens: springs(motion),
		},
		gradient: list(notes.GRADIENT),
		blur: { note: "只作静态材质，不做动画。", ...list(notes.BLUR) },
		layout: list(notes.LAYOUT),
	};
	check(json);
	return json;
}

/** 用途里写的“不低于多少”按取值核对，改了颜色也不会说错。 */
function checkContrast({ tokens }) {
	const value = (name) => {
		const found = tokens.find((t) => t.name === name)?.value;
		if (!found) throw new Error(`没有颜色 ${name}`);
		const alias = /^\{(.+)\}$/.exec(found)?.[1];
		return alias ? value(alias) : found;
	};
	for (const [name, [grounds, floor]] of Object.entries(notes.GROUNDS))
		for (const ground of grounds) {
			const got = contrast(value(name), value(ground));
			if (got < floor)
				throw new Error(
					`${name} 放在 ${ground} 上只有 ${got.toFixed(2)}:1，低于 ${floor}:1`,
				);
		}
}

const OTHER = [
	"spacing",
	"radius",
	"shadow",
	"duration",
	"easing",
	"spring",
	"gradient",
	"blur",
	"layout",
];

function check(json) {
	checkContrast(json.color);
	const seen = new Set();
	const all = [json.color, ...OTHER.map((key) => json[key])];
	for (const family of all)
		for (const { name, value, usage } of family.tokens) {
			if (seen.has(name)) throw new Error(`令牌重名：${name}`);
			seen.add(name);
			if (!usage) throw new Error(`令牌缺用途：${name}`);
			if (/var\(|url\(|color-mix/.test(value))
				throw new Error(`令牌值不能引用别的变量：${name}`);
		}
	for (const key of OTHER)
		if (json[key].tokens.length > 60) throw new Error(`${key} 超过 60 个`);
}

export const tokenNames = (json) =>
	new Set([
		...json.color.tokens.map((t) => t.name),
		...OTHER.flatMap((key) => json[key].tokens.map((t) => t.name)),
		...Object.keys(json.type.families).map((key) => `font-${key}`),
	]);

const line = ({ name, value }) =>
	`  --${name}: ${value.replace(/^\{(.+)\}$/, "var(--$1)")};`;

/** 字号类名。放在 bundle.css 里，窄屏能跟着变量变小；网页保存时只重写 tokens.css，不会丢。 */
export function typeCss(json) {
	const sizes = new Map(
		TYPE_GROUPS.flatMap((g) => g.styles.map((s) => [s.name, s.from])),
	);
	return json.type.groups
		.flatMap((group) =>
			group.styles.map((s) => {
				const from = sizes.get(s.name);
				const size = from ? `var(--${from})` : s.fontSize;
				return `.${s.name} { font-family: var(--font-${group.family}); font-size: ${size}; line-height: ${s.lineHeight}; font-weight: ${s.fontWeight}; }`;
			}),
		)
		.join("\n");
}

/**
 * tokens.css：和网页保存时由 tokens.json 写出的格式一致，不多放东西，否则在网页上保存一次就丢了。
 * 随宽度变化的字号和字号类名在 bundle.css 里。
 */
export function tokensCss(title, json) {
	const faces = json.type.fonts.map(
		(f) =>
			`@font-face { font-family: "${f.family}"; src: url("${f.file}") format("woff2"); font-weight: ${f.weight}; font-style: ${f.style}; font-display: swap;${f.unicodeRange ? ` unicode-range: ${f.unicodeRange};` : ""} }`,
	);
	return [
		`/* ${title} — generated from tokens.json */`,
		...faces,
		':root, [data-theme="light"] {',
		...json.color.tokens.map(line),
		...json.shadow.tokens.map(line),
		"}",
		":root {",
		...OTHER.filter((key) => key !== "shadow").flatMap((key) =>
			json[key].tokens.map(line),
		),
		...Object.entries(json.type.families).map(
			([key, stack]) => `  --font-${key}: ${stack};`,
		),
		"}",
		"",
	].join("\n");
}
