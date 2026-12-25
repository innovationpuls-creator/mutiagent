// @card group="AI 动作" height=420 subtitle="分步生成，在原位显示走到哪一步"
import { Button, GrowSteps } from "onetree";

export default function Preview() {
	return (
		<div className="pv grow-steps-grid">
			<GrowSteps
				title="正在生成 2.1 · 2/4 步"
				steps={[
					{ id: "text", label: "讲解", state: "ready" },
					{
						id: "video",
						label: "视频讲解",
						state: "failed",
						text: "没能找到视频：这一节太新，还没有合适的讲解。可以换个说法再找",
						action: (
							<Button variant="secondary" size="sm">
								重试
							</Button>
						),
					},
					{ id: "anim", label: "动画", state: "growing", text: "正在做动画" },
					{ id: "layout", label: "排版", state: "seed" },
				]}
			/>
			<GrowSteps
				paused
				title="已暂停 · 已完成 1/4 步"
				steps={[
					{ id: "text", label: "讲解", state: "ready" },
					{ id: "video", label: "视频", state: "seed" },
					{ id: "anim", label: "动画", state: "skipped" },
					{ id: "layout", label: "排版", state: "seed" },
				]}
			/>
		</div>
	);
}
