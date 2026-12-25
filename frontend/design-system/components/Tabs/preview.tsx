// @card group="操作" height=150 subtitle="选中底块在标签之间滑动"
import { Tabs } from "onetree";
import { useState } from "react";

const SEMESTERS = [
	{ value: "y1", label: "大一" },
	{ value: "y2", label: "大二" },
	{ value: "y3", label: "大三" },
	{ value: "y4", label: "大四", disabled: true },
];
const FILTERS = [
	{ value: "all", label: "全部" },
	{ value: "todo", label: "没学完" },
	{ value: "done", label: "学完了" },
];

export default function Preview() {
	const [year, setYear] = useState("y2");
	const [filter, setFilter] = useState("all");
	return (
		<div className="pv">
			<div className="pv-row">
				<Tabs
					items={SEMESTERS}
					value={year}
					onChange={setYear}
					ariaLabel="学年"
				/>
				<Tabs
					mode="segmented"
					size="sm"
					items={FILTERS}
					value={filter}
					onChange={setFilter}
					ariaLabel="按进度筛选"
				/>
			</div>
		</div>
	);
}
