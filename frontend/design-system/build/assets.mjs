/** 标志和背景图：线上存成素材，索引里各有一条记录。文件变了要重新上传，见 SYNC.md。 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const table = path.join(here, "assets", "index.json");
const sha = (file) =>
	createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/** 索引里的 groups 和 assetGroups。在网页上调过的顺序和大小保留。 */
export function assetIndex(current) {
	const groups = JSON.parse(fs.readFileSync(table, "utf8"));
	const assetGroups = { ...current.assetGroups };
	for (const [group, { tile, files }] of Object.entries(groups)) {
		const records = Object.entries(files).map(([name, file]) => {
			const source = path.join(here, file.from);
			if (file.sha256 !== sha(source))
				throw new Error(
					`${group}/${name} 还没上传，或者上传后又改过。上传后把编号、大小和 sha256 写进 assets/index.json（见 SYNC.md）。`,
				);
			const { blob, size, type } = file;
			return [name, { name, blob, size, type }];
		});
		const before = current.assetGroups?.[group];
		assetGroups[group] = {
			name: group,
			tile,
			order: Object.keys(files),
			...before,
			files: { ...before?.files, ...Object.fromEntries(records) },
		};
	}
	return {
		groups: [...new Set([...current.groups, ...Object.keys(groups)])],
		assetGroups,
	};
}

/** 每组素材的说明。 */
export function assetDocs() {
	return Object.keys(JSON.parse(fs.readFileSync(table, "utf8"))).map(
		(group) => [
			`assets/${group}/README.md`,
			fs.readFileSync(path.join(here, "assets", group, "README.md"), "utf8"),
		],
	);
}
