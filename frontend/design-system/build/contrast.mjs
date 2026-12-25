/** OKLCH 颜色的 WCAG 对比度。半透明的前景先叠到背景上再算。 */
const parse = (v) => {
	const m = /oklch\(([\d.]+)% ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(v);
	return {
		L: m[1] / 100,
		C: +m[2],
		h: (m[3] * Math.PI) / 180,
		a: +(m[4] ?? 1),
	};
};
function toLinear({ L, C, h }) {
	const a = C * Math.cos(h);
	const b = C * Math.sin(h);
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	].map((x) => Math.min(1, Math.max(0, x)));
}
const encode = (x) =>
	x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
const decode = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const luminance = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

export function contrast(front, back) {
	const f = parse(front);
	const bg = toLinear(parse(back));
	const fg = toLinear(f).map((x, i) =>
		decode(encode(x) * f.a + encode(bg[i]) * (1 - f.a)),
	);
	const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
	return (hi + 0.05) / (lo + 0.05);
}
