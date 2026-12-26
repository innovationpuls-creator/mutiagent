// @card group="浮层" height=520 subtitle="从右侧滑入，边看边改"
import { Button, Drawer, TextField } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	return (
		<div className="pv">
			<div className="pv-row">
				<Button variant="secondary" onClick={() => setOpen(true)}>
					编辑章节
				</Button>
			</div>
			<Drawer
				isOpen={open}
				onClose={close}
				title="编辑章节"
				footer={
					<>
						<Button variant="secondary" onClick={close}>
							取消
						</Button>
						<Button onClick={close}>保存</Button>
					</>
				}
			>
				<div className="drawer-fields">
					<TextField label="章节名称" name="t" defaultValue="极限与连续" />
					<TextField label="预计用时" name="h" defaultValue="4 小时" />
				</div>
			</Drawer>
		</div>
	);
}
