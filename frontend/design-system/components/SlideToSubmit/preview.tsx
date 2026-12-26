// @card group="操作" height=269 subtitle="拖过八成松手才提交；键盘按 Enter 提交"
import { Button, SlideToSubmit } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState(0);
	const [sent, setSent] = useState<"no" | "busy" | "done">("no");
	const [note, setNote] = useState("向右拖过八成再松手。");
	const submit = () => {
		setBusy(true);
		setNote("正在批改…");
		setTimeout(() => {
			setBusy(false);
			setFailure((n) => n + 1);
			setNote("没能提交测验：网络断开了。检查网络后再滑一次。");
		}, 1400);
	};
	const pass = () => {
		setSent("busy");
		setTimeout(() => setSent("done"), 1200);
	};
	return (
		<div className="pv">
			<div className="pv-row">
				<SlideToSubmit
					label="提交测验"
					origin="slide-paper"
					onSubmit={submit}
					busy={busy}
					busyText="正在批改…"
					failureKey={failure}
				/>
				<SlideToSubmit
					label="提交测验"
					origin="slide-disabled"
					onSubmit={() => undefined}
					disabled
					disabledText="还有 2 题没有作答"
				/>
			</div>
			<p className="pv-note" role="status">
				{note}
			</p>
			<div className="brand-ink slide-ink">
				<SlideToSubmit
					tone="ink"
					label="提交测验"
					origin="slide-ink"
					onSubmit={pass}
					busy={sent === "busy"}
					busyText="正在批改…"
					done={sent === "done"}
					doneText="100 分，全对"
				/>
				<Button
					variant="dark"
					size="sm"
					disabled={sent !== "done"}
					onClick={() => setSent("no")}
				>
					重做一遍
				</Button>
			</div>
		</div>
	);
}
