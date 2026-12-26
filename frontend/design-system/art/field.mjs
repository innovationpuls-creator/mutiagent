/**
 * 画招牌背景：一片暖色光，中间一道珊瑚色弧线。弧线的位置由这里决定，章节、数字和 AI 角色才能准确地站在线上。
 *
 *   node design-system/art/field.mjs        # 重新画出 art/*.webp 和 art/paths.json（需要 cwebp）
 *
 * 颜色在 OKLab 里混合；大块渐变压成很小的图，颗粒由样式里的一张小贴图叠上去。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const lab = (l, c, h) => {
	const r = (h * Math.PI) / 180;
	return [l / 100, c * Math.cos(r), c * Math.sin(r)];
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
	const t = clamp((v - a) / (b - a));
	return t * t * (3 - 2 * t);
};
const gamma = (v) =>
	v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
function rgb([L, a, b]) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	].map((v) => clamp(gamma(clamp(v))) * 255);
}

/** 三次贝塞尔串成的弧线，返回等距的点。坐标以图片高度为 1。 */
function curve([p0, ...rest], n = 400) {
	const raw = [];
	let from = p0;
	for (let i = 0; i < rest.length; i += 3) {
		const [a, b, to] = rest.slice(i, i + 3);
		for (let k = 0; k <= 200; k += 1) {
			const t = k / 200;
			const u = 1 - t;
			raw.push(
				[0, 1].map(
					(d) =>
						u ** 3 * from[d] +
						3 * u * u * t * a[d] +
						3 * u * t * t * b[d] +
						t ** 3 * to[d],
				),
			);
		}
		from = to;
	}
	const at = [0];
	for (let i = 1; i < raw.length; i += 1)
		at.push(
			at[i - 1] +
				Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]),
		);
	const total = at.at(-1);
	const out = [];
	let j = 0;
	for (let i = 0; i <= n; i += 1) {
		const want = (i / n) * total;
		while (j < at.length - 2 && at[j + 1] < want) j += 1;
		const t = (want - at[j]) / (at[j + 1] - at[j] || 1);
		out.push(mix(raw[j], raw[j + 1], t));
	}
	return out;
}

/** 到弧线的带符号距离：弧线里面为负。 */
function distance(points, x, y) {
	let best = Infinity;
	let side = 1;
	let where = 0;
	// 先隔着找最近的一段，再在附近细找：不用每个像素都量完整条线。
	let near = 0;
	for (let i = 0; i < points.length; i += 16) {
		const d = (x - points[i][0]) ** 2 + (y - points[i][1]) ** 2;
		if (d < best) {
			best = d;
			near = i;
		}
	}
	best = Infinity;
	const end = Math.min(points.length - 1, near + 18);
	for (let i = Math.max(0, near - 18); i < end; i += 1) {
		const [ax, ay] = points[i];
		const dx = points[i + 1][0] - ax;
		const dy = points[i + 1][1] - ay;
		const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
		const ex = x - ax - dx * t;
		const ey = y - ay - dy * t;
		const d = ex * ex + ey * ey;
		if (d < best) {
			best = d;
			side = dx * (y - ay) - dy * (x - ax) > 0 ? -1 : 1;
			where = (i + t) / (points.length - 1);
		}
	}
	return [Math.sqrt(best) * side, where];
}

const MOODS = {
	/** 学习中：珊瑚、桃、玫瑰，外面是晨光。 */
	warm: {
		far: lab(79, 0.115, 45),
		mid: lab(88, 0.066, 52),
		near: lab(85, 0.075, 14),
		edge: lab(70, 0.165, 36),
		rim: lab(94.5, 0.045, 78),
		sun: lab(89, 0.1, 88),
		glow: lab(84, 0.1, 60),
	},
	/** 学完了：整片转成金色。 */
	gold: {
		far: lab(84, 0.115, 72),
		mid: lab(92.5, 0.065, 82),
		near: lab(89, 0.08, 55),
		edge: lab(74, 0.15, 48),
		rim: lab(96, 0.045, 88),
		sun: lab(91, 0.11, 96),
		glow: lab(88, 0.1, 78),
	},
};

function paint({ width, height, points, flip, far }, m) {
	const px = Buffer.alloc(width * height * 3);
	const aspect = width / height;
	for (let j = 0; j < height; j += 1)
		for (let i = 0; i < width; i += 1) {
			const x = (i + 0.5) / height;
			const y = (j + 0.5) / height;
			const u = x / aspect;
			// 轻轻揉一下边缘，不要像圆规画的；弧线本身不动。
			const [raw, t] = distance(points, x, y);
			const d = raw * (flip ? -1 : 1);
			const wave =
				0.5 + 0.5 * Math.sin(3.1 * x + 2.3 * y + 1.4 * Math.sin(2.2 * y + 0.6));
			let c;
			if (d < 0) {
				const e = -d;
				c = mix(m.near, m.mid, smooth(0.02, 0.3 + 0.1 * wave, e));
				// 远处的颜色按位置给，不按距离：按距离会在中轴上折出一道印子。
				c = mix(c, m.far, clamp(far(u, y) + 0.12 * (wave - 0.5)));
				// 珊瑚从线上往里化开，中段最浓
				const w = 0.055 + 0.06 * Math.sin(Math.PI * clamp(t));
				c = mix(c, m.edge, 0.94 * Math.exp(-((e / w) ** 1.25)));
			} else {
				c = mix(m.rim, m.sun, smooth(0.05, 0.42, d + 0.1 * (y - 0.45)));
				c = mix(c, m.glow, smooth(0.25, 0.9, d + 0.45 * (0.45 - y)));
				// 线的两边在线上是同一个颜色，边缘才是柔的
				c = mix(c, m.near, 0.4 * Math.exp(-((d / 0.06) ** 2)));
				c = mix(c, m.edge, 0.94 * Math.exp(-((d / 0.016) ** 1.6)));
			}
			const n = (Math.random() - 0.5) * 1.6;
			const [r, g, b] = rgb(c);
			px.set(
				[r + n, g + n, b + n].map((v) => clamp(Math.round(v), 0, 255)),
				(j * width + i) * 3,
			);
		}
	return px;
}

function save(name, { width, height }, px, quality = 92) {
	const ppm = path.join(os.tmpdir(), `${name}-${process.pid}.ppm`);
	fs.writeFileSync(
		ppm,
		Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), px]),
	);
	const out = path.join(here, `${name}.webp`);
	execFileSync("cwebp", [
		"-quiet",
		"-sharp_yuv",
		"-m",
		"6",
		"-q",
		String(quality),
		ppm,
		"-o",
		out,
	]);
	fs.rmSync(ppm);
	console.log(name, `${(fs.statSync(out).size / 1024).toFixed(1)} KB`);
}

const SHAPES = {
	// 横幅：从顶边进来，在右边鼓出去，再收回底边。文字在弧线里面，站名在外面。
	wide: {
		width: 1920,
		height: 1200,
		far: (u, y) => 0.9 * smooth(0.5, -0.12, u + 0.18 * (y - 0.3)),
		points: curve([
			[0.66, -0.06],
			[1.0, 0.04],
			[1.2, 0.26],
			[1.2, 0.5],
			[1.2, 0.74],
			[1.04, 0.9],
			[0.8, 1.06],
		]),
	},
	// 竖幅：文字在上面，弧线从右边进来，往左鼓，再从底边出去。
	tall: {
		width: 840,
		height: 1680,
		flip: true,
		far: (u, y) => 0.7 * smooth(0.75, 1.5, u + 0.6 * (y - 0.5)),
		points: curve([
			[0.56, 0.42],
			[0.3, 0.47],
			[0.115, 0.56],
			[0.115, 0.7],
			[0.115, 0.84],
			[0.2, 0.94],
			[0.38, 1.06],
		]),
	},
	// 横条：一道平缓的拱，站点从左排到右。给窄屏的答题页和幻灯片的并列页。
	arch: {
		width: 1920,
		height: 720,
		far: (_, y) => 0.8 * smooth(0.75, 1.25, y),
		points: curve([
			[-0.12, 1.02],
			[0.35, 0.5],
			[0.85, 0.34],
			[1.4, 0.34],
			[1.95, 0.34],
			[2.4, 0.5],
			[2.8, 1.02],
		]),
	},
};

const paths = {};
for (const [shape, s] of Object.entries(SHAPES)) {
	paths[shape] = {
		aspect: s.width / s.height,
		points: s.points
			.filter((_, i) => i % 20 === 0)
			.map(([x, y]) => [+(x / (s.width / s.height)).toFixed(4), +y.toFixed(4)]),
	};
	for (const [mood, m] of Object.entries(MOODS))
		save(`field-${shape}-${mood}`, s, paint(s, m));
}
fs.writeFileSync(path.join(here, "paths.json"), `${JSON.stringify(paths)}\n`);
