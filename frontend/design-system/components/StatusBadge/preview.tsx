// @card group="反馈" height=150 subtitle="圆点加文字，或胶囊"
import { StatusBadge } from "onetree";

export default function Preview() {
	return (
		<div className="pv">
			<div className="pv-row">
				<StatusBadge>未开始</StatusBadge>
				<StatusBadge tone="accent">正在学</StatusBadge>
				<StatusBadge tone="success">学完了</StatusBadge>
				<StatusBadge tone="warning">待复习</StatusBadge>
				<StatusBadge tone="error">没有完成</StatusBadge>
				<StatusBadge tone="info">可选</StatusBadge>
			</div>
			<div className="pv-row">
				<StatusBadge variant="pill">未开始</StatusBadge>
				<StatusBadge variant="pill" tone="accent">
					正在学
				</StatusBadge>
				<StatusBadge variant="pill" tone="success">
					学完了
				</StatusBadge>
				<StatusBadge variant="pill" tone="warning">
					待复习
				</StatusBadge>
				<StatusBadge variant="pill" tone="error">
					没有完成
				</StatusBadge>
			</div>
		</div>
	);
}
