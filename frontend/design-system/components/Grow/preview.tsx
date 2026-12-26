// @card group="内容" height=300 subtitle="AI 生成的内容在原位长出来"
import { Button, framer, Grow } from "onetree";
import { useState } from "react";

const CARDS = ["数列的极限", "函数的极限", "连续性"];

export default function Preview() {
	const [count, setCount] = useState(2);
	return (
		<div className="pv">
			<div className="pv-row">
				<Button
					size="sm"
					disabled={count === CARDS.length}
					onClick={() => setCount((n) => n + 1)}
				>
					长出下一节
				</Button>
				<Button
					size="sm"
					variant="secondary"
					disabled={count === 0}
					onClick={() => setCount((n) => n - 1)}
				>
					收回一节
				</Button>
			</div>
			<div className="grow-grid">
				<framer.AnimatePresence>
					{CARDS.slice(0, count).map((title) => (
						<Grow key={title} className="grow-card">
							<h4 className="h5">{title}</h4>
							<p className="pv-note">讲解、视频、动画都准备好了</p>
						</Grow>
					))}
				</framer.AnimatePresence>
			</div>
		</div>
	);
}
