// @card group="反馈" height=200 subtitle="一道或几道同心环，中间可放数字"
import { Button, ProgressRing } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [round, setRound] = useState(0);
	return (
		<div className="pv">
			<div className="pv-row ring-row" key={round}>
				<ProgressRing className="ring-lg" rings={[{ key: "one", value: 0.72 }]}>
					72%
				</ProgressRing>
				<ProgressRing
					className="ring-lg ring-three"
					stroke={9}
					rings={[
						{ key: "learn", value: 0.86 },
						{ key: "quiz", value: 0.64 },
						{ key: "review", value: 0.3 },
					]}
				/>
				<ProgressRing className="ring-sm" rings={[{ key: "none", value: 0 }]}>
					0
				</ProgressRing>
				<Button
					size="sm"
					variant="secondary"
					onClick={() => setRound((n) => n + 1)}
				>
					重放
				</Button>
			</div>
		</div>
	);
}
