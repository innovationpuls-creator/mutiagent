// @card group="动效" height=460 subtitle="整页的进入、等待和翻页"
import { Button, PageStage, Tabs, wavePage } from "onetree";
import { useState } from "react";
import { flushSync } from "react-dom";

const PAGES: Record<string, [string, string]> = {
	sprout: ["萌芽", "看今天该学什么。"],
	leaf: ["叶茂", "读一章的讲解、视频和动画。"],
	forest: ["成林", "做章节测验。"],
	canopy: ["成森", "看学完的课和成长报告。"],
};

export default function Preview() {
	const [page, setPage] = useState("leaf");
	const [title, text] = PAGES[page];
	return (
		<div className="pv">
			<div className="pv-row">
				<Tabs
					items={Object.entries(PAGES).map(([value, [label]]) => ({
						value,
						label,
					}))}
					value={page}
					onChange={setPage}
					ariaLabel="页面"
				/>
				<Button
					disabled={page === "canopy"}
					onClick={() =>
						wavePage({ swap: () => flushSync(() => setPage("canopy")) })
					}
				>
					学完这一章
				</Button>
			</div>
			<PageStage routeKey={page} className="stage-page">
				<h3 className="h1">{title}</h3>
				<p>{text}</p>
			</PageStage>
		</div>
	);
}
