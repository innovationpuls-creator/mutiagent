// @card group="反馈" height=380 subtitle="加载、空、出错三种整块提示"
import { Button, FeedbackState } from "onetree";

export default function Preview() {
	return (
		<div className="pv feedback-grid">
			<FeedbackState
				variant="empty"
				title="还没有学习路径"
				description="先完善画像，再生成四年的课程安排。"
				actions={<Button size="sm">完善画像</Button>}
			/>
			<FeedbackState
				variant="error"
				title="没能打开课程"
				description="网络断开了。检查网络后重试。"
				actions={
					<Button size="sm" variant="secondary">
						重试
					</Button>
				}
			/>
			<FeedbackState variant="loading" title="正在打开课程" />
		</div>
	);
}
