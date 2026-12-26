// @card group="内容" height=148 subtitle="同一块地方换了内容"
import { Reveal, Tabs } from "onetree";
import { useState } from "react";

const PARTS: Record<string, string> = {
	a: "数列越往后，越靠近一个固定的数，这个数就是它的极限。",
	b: "自变量靠近某一点时，函数值靠近的那个数，叫函数在这一点的极限。",
	c: "极限值正好等于函数值，函数在这一点就连续。",
};

export default function Preview() {
	const [part, setPart] = useState("a");
	return (
		<div className="pv">
			<div>
				<Tabs
					items={[
						{ value: "a", label: "数列的极限" },
						{ value: "b", label: "函数的极限" },
						{ value: "c", label: "连续性" },
					]}
					value={part}
					onChange={setPart}
					ariaLabel="小节"
				/>
			</div>
			<Reveal key={part}>
				<p>{PARTS[part]}</p>
			</Reveal>
		</div>
	);
}
