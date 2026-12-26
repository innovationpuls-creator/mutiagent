/**
 * 产品源码的一份改进副本：复制 `frontend/src` 到 dist/work，再套上 product.patch。
 * 组件包、类型检查都用这份副本，产品源码本身不动。
 *
 *   node design-system/build/work.mjs save    # 改完 dist/work/src 里的文件后，存回 product.patch
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const frontend = path.dirname(here);
export const work = path.join(here, "dist", "work");
const patchFile = path.join(here, "product.patch");

const git = (args, options) =>
	spawnSync("git", args, { encoding: "utf8", ...options });

const stamp = path.join(here, "dist", "work.sha");
/** 副本里全部产品文件的指纹：用来发现改了却没存回补丁的内容。 */
function fingerprint() {
	const hash = createHash("sha1");
	for (const f of fs
		.readdirSync(path.join(work, "src"), { recursive: true })
		.map(String)
		.sort()) {
		const file = path.join(work, "src", f);
		if (fs.statSync(file).isFile())
			hash.update(f).update(fs.readFileSync(file));
	}
	return hash.digest("hex");
}

export function prepareWork() {
	if (
		fs.existsSync(work) &&
		fs.existsSync(stamp) &&
		fs.readFileSync(stamp, "utf8") !== fingerprint()
	)
		throw new Error(
			"dist/work/src 里有没存回的改动。先运行 node design-system/build/work.mjs save，不要的话删掉 dist/work。",
		);
	fs.rmSync(work, { recursive: true, force: true });
	fs.mkdirSync(path.join(work, "design-system"), { recursive: true });
	const copy = (from, to) =>
		fs.cpSync(from, path.join(work, to), {
			recursive: true,
			filter: (file) => !/\.test\.tsx?$|__arch__/.test(file),
		});
	copy(path.join(frontend, "src"), "src");
	copy(path.join(frontend, "tsconfig.json"), "tsconfig.json");
	for (const name of ["src", "components", "tsconfig.json"])
		copy(path.join(here, name), path.join("design-system", name));
	const applied = git(
		[
			"apply",
			"--unsafe-paths",
			`--directory=${path.relative(repo(), work)}`,
			patchFile,
		],
		{ cwd: repo() },
	);
	if (applied.status !== 0)
		throw new Error(
			`product.patch 套不上：产品改了同一处代码。对照下面的位置更新补丁（见 SYNC.md）。\n${applied.stderr}`,
		);
	fs.writeFileSync(stamp, fingerprint());
}

const repo = () =>
	execFileSync("git", ["rev-parse", "--show-toplevel"], {
		cwd: here,
		encoding: "utf8",
	}).trim();

/** 把副本里改过的产品文件和产品源码比一遍，写成补丁。 */
export function savePatch() {
	const changed = fs
		.readdirSync(path.join(work, "src"), { recursive: true })
		.map(String)
		.filter((f) => /\.(tsx?|css)$/.test(f))
		.sort()
		.filter(
			(f) =>
				!fs.existsSync(path.join(frontend, "src", f)) ||
				fs.readFileSync(path.join(frontend, "src", f), "utf8") !==
					fs.readFileSync(path.join(work, "src", f), "utf8"),
		);
	const text = changed.map((f) => {
		const { stdout } = git(
			[
				"diff",
				"--no-index",
				"--no-color",
				path.join("src", f),
				path.join("design-system/dist/work/src", f),
			],
			{ cwd: frontend },
		);
		return stdout.replaceAll(
			`b/design-system/dist/work/src/${f}`,
			`b/src/${f}`,
		);
	});
	fs.writeFileSync(patchFile, text.join(""));
	fs.writeFileSync(stamp, fingerprint());
	console.log(`product.patch：${changed.length} 个文件\n${changed.join("\n")}`);
}

if (
	process.argv[1] === fileURLToPath(import.meta.url) &&
	process.argv[2] === "save"
)
	savePatch();
