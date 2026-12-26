// @card group="品牌" height=244 subtitle="AI 角色：看着指针、捂眼、笑、担心"
import { Mascot, Tabs } from "onetree";
import { useState } from "react";

const MODES = [
	{ value: "follow", label: "看着你" },
	{ value: "happy", label: "完成" },
	{ value: "worried", label: "出错" },
	{ value: "cover", label: "输密码" },
] as const;

export default function Preview() {
	const [mode, setMode] = useState<(typeof MODES)[number]["value"]>("follow");
	return (
		<div className="pv">
			<div className="pv-row mascot-row">
				<Mascot mode={mode} />
				<Mascot size="md" look="right" still />
				<Mascot size="md" mode="happy" still />
			</div>
			<div>
				<Tabs
					mode="segmented"
					size="sm"
					items={MODES}
					value={mode}
					onChange={setMode}
					ariaLabel="表情"
				/>
			</div>
		</div>
	);
}
