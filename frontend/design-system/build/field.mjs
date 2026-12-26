/** 招牌背景：把 art/ 里的图和弧线上的站点位置写成样式。图直接放进样式，样式被内联到别处也不会丢。 */
import fs from "node:fs";
import path from "node:path";

const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .36 0 0 0 0 .2 0 0 0 0 .12 0 0 0 .5 -.16"/></filter><rect width="180" height="180" filter="url(#n)" opacity=".85"/></svg>',
)}")`;

export function buildField(art) {
	const paths = JSON.parse(
		fs.readFileSync(path.join(art, "paths.json"), "utf8"),
	);
	const data = (name) =>
		`url("data:image/webp;base64,${fs.readFileSync(path.join(art, `${name}.webp`)).toString("base64")}")`;
	const images = Object.keys(paths).flatMap((shape) =>
		["warm", "gold"].map(
			(mood) =>
				`\t--field-${shape}-${mood}: ${data(`field-${shape}-${mood}`)};`,
		),
	);
	const pct = (v) => `${+(v * 100).toFixed(2)}%`;
	const stops = paths.wide.points.map((_, i) => {
		const at = Object.entries(paths).map(([shape, { points }]) => {
			const [x, y] = points[i];
			return `--${shape}-x: ${pct(x)}; --${shape}-y: ${pct(y)};`;
		});
		return `[data-at="${i}"] { ${at.join(" ")} }`;
	});
	return `:root {\n\t--field-grain: ${GRAIN};\n${images.join("\n")}\n}\n${stops.join("\n")}`;
}
