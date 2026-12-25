// @card group="浮层" height=440 subtitle="确认一个不能撤销的动作"
import { Button, ConfirmDialog } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState("");
	const remove = () => {
		setBusy(true);
		setTimeout(() => {
			setBusy(false);
			setOpen(false);
			setNote("已删除“高等数学”。");
		}, 900);
	};
	return (
		<div className="pv">
			<div className="pv-row">
				<Button variant="danger" onClick={() => setOpen(true)}>
					删除课程
				</Button>
				<span className="pv-note" role="status">
					{note}
				</span>
			</div>
			<ConfirmDialog
				isOpen={open}
				destructive
				busy={busy}
				title="删除“高等数学”？"
				description="已生成的 12 章内容和测验记录会一起删除，不能恢复。"
				confirmLabel="删除"
				onConfirm={remove}
				onClose={() => setOpen(false)}
			/>
		</div>
	);
}
