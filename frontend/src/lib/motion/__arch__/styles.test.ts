import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 验收 VS-10：框架接入后新增的样式文件只用设计令牌。
 * 新的样式文件完成迁移后加进 FILES；旧文件随 M6 收尾逐个加入。
 */
const FILES = [
	"styles/leaf-generation.css",
	"pages/landing/landing.css",
	"pages/landing/landing-sections.css",
	"styles/auth.css",
	"styles/warm-field.css",
	"components/home/sprout-stage.css",
	"pages/branch/branch-trail.css",
	"pages/courses/catalog-v2.css",
	"styles/cover-art.css",
	"styles/leaf-nav-v2.css",
	"styles/leaf-reading.css",
	"styles/mascot.css",
	"styles/stage.css",
	"styles/progress-ring.css",
	"styles/stat-figures.css",
	"pages/canopy/milestone-trail.css",
	"pages/canopy/canopy.css",
	"pages/canopy/canopy-stage.css",
	"pages/canopy/canopy-quiet.css",
	"pages/forest/forest-answers.css",
	"pages/forest/forest-quiz.css",
];
const SRC = resolve(process.cwd(), "src");

/** 去掉注释后，按“属性: 值”拆开。 */
function declarations(css: string): Array<{ prop: string; value: string }> {
	const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
	return [...body.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)].map(
		([, prop, value]) => ({
			prop: prop.trim(),
			value: value.trim(),
		}),
	);
}

const SPACING =
	/^(margin|padding|gap|row-gap|column-gap|inset)(-|$)|^(margin|padding)-(block|inline)/;
const RAW_LENGTH = /(?<![\w-])\d*\.?\d+(px|rem|em)\b/;

function problems(css: string): string[] {
	const found: string[] = [];
	for (const { prop, value } of declarations(css)) {
		if (/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(value))
			found.push(`${prop}: ${value}（颜色要用 OKLCH 令牌）`);
		if (/oklch\(/i.test(value) && !prop.startsWith("--"))
			found.push(`${prop}: ${value}（颜色要用令牌，不在组件里写字面量）`);
		if (SPACING.test(prop) && RAW_LENGTH.test(value))
			found.push(`${prop}: ${value}（间距要用 --space-*）`);
		if (
			prop === "box-shadow" &&
			value !== "none" &&
			!/^var\(--shadow-/.test(value)
		)
			found.push(`${prop}: ${value}（阴影要用 --shadow-*）`);
		if (
			/^(transition|animation)$/.test(prop) &&
			/\b(width|height|top|left|margin|padding|filter)\b/.test(value)
		) {
			found.push(`${prop}: ${value}（动画只动 transform 和 opacity）`);
		}
	}
	return found;
}

describe("VS-10 设计令牌", () => {
	for (const file of FILES) {
		it(file, () =>
			expect(problems(readFileSync(resolve(SRC, file), "utf8"))).toEqual([]),
		);
	}

	it("扫描器能识别违规写法，也放过合规写法", () => {
		const bad =
			".a { color: #fff; background: oklch(50% 0.1 30); margin: 12px; box-shadow: 0 1px 2px black; transition: width 1s; }";
		expect(problems(bad)).toHaveLength(5);
		const good =
			".a { color: var(--color-text-primary); margin: var(--space-8) 0; box-shadow: var(--shadow-md); transition: opacity var(--duration-fast) ease; }";
		expect(problems(good)).toEqual([]);
	});
});
