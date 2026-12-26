// @card group="反馈" height=170 subtitle="说明在上，数字大、单位小"
import { Button, StatFigures } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [passed, setPassed] = useState(12);
	return (
		<div className="pv">
			<div className="pv-row stat-row">
				<StatFigures
					label="学习统计"
					items={[
						{
							key: "passed",
							label: "通过的章节",
							value: passed,
							total: 32,
							unit: "章",
						},
						{ key: "score", label: "平均分", value: 86, unit: "分" },
						{ key: "tries", label: "作答次数", value: null },
					]}
				/>
				<Button
					size="sm"
					variant="secondary"
					onClick={() => setPassed((n) => Math.min(32, n + 5))}
				>
					再通过 5 章
				</Button>
			</div>
		</div>
	);
}
