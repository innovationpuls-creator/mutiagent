// @card group="浮层" height=280 subtitle="从按钮的角展开的小菜单"
import { Menu } from "onetree";
import { useState } from "react";

const SOURCES = [
	{ value: "profile", label: "按画像推荐" },
	{ value: "basic", label: "看基础讲解" },
	{ value: "deep", label: "看进阶讲解" },
];
const EXPORTS = [
	{ value: "pdf", label: "导出为 PDF" },
	{ value: "print", label: "打印" },
	{ value: "word", label: "导出为 Word", disabled: true },
];

export default function Preview() {
	const [source, setSource] = useState("profile");
	const [note, setNote] = useState("");
	return (
		<div className="pv">
			<div className="pv-row">
				<Menu
					label="换一个来源"
					items={SOURCES}
					value={source}
					onSelect={setSource}
				/>
				<Menu
					label="导出"
					items={EXPORTS}
					onSelect={(v) => setNote(v === "pdf" ? "已选 PDF" : "已选打印")}
				/>
				<span className="pv-note" role="status">
					{note}
				</span>
			</div>
		</div>
	);
}
