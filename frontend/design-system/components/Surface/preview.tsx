// @card group="浮层" height=600 subtitle="任何控件都能长成一块表面，再缩回去"
import { Button, originProps, PageStage, Surface } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	return (
		<PageStage routeKey="surface">
			<div className="pv">
				<h3 className="h3">第 3 章　极限与连续</h3>
				<p>读完三个小节后做一次测验，通过就能进入下一章。</p>
				<div className="pv-row">
					<Button
						{...originProps("surface-quiz")}
						onClick={() => setOpen(true)}
					>
						章节测验
					</Button>
				</div>
			</div>
			<Surface
				open={open}
				origin="surface-quiz"
				title="第 1 题"
				onClose={close}
				footer={
					<Button variant="secondary" onClick={close}>
						回到课文
					</Button>
				}
			>
				<p>函数在一点连续，需要满足哪几个条件？</p>
			</Surface>
		</PageStage>
	);
}
