// @card group="浮层" height=560 subtitle="从点开它的按钮长成，关闭时缩回去"
import { Button, Dialog, TextAreaField } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [open, setOpen] = useState<"default" | "dark" | null>(null);
	const close = () => setOpen(null);
	return (
		<div className="pv">
			<div className="pv-row">
				<Button variant="secondary" onClick={() => setOpen("default")}>
					填写侧重点
				</Button>
				<Button variant="dark" onClick={() => setOpen("dark")}>
					查看依据
				</Button>
			</div>
			<Dialog
				isOpen={open === "default"}
				onClose={close}
				title="这一章想重点学什么"
				footer={
					<>
						<Button variant="secondary" onClick={close}>
							取消
						</Button>
						<Button onClick={close}>按侧重点生成</Button>
					</>
				}
			>
				<TextAreaField
					label="侧重点"
					name="focus"
					rows={3}
					placeholder="例如：多讲讲极限的几何意义"
				/>
			</Dialog>
			<Dialog
				isOpen={open === "dark"}
				onClose={close}
				title="为什么推荐这一章"
				size="compact"
				surface="dark"
			>
				<p>上一章测验里，和极限有关的 3 道题错了 2 道。</p>
			</Dialog>
		</div>
	);
}
