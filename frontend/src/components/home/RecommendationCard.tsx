import type { LearningRecommendation } from "../../types/profile";

interface RecommendationCardProps {
	data: LearningRecommendation;
}

/**
 * 底部推荐小卡片
 * 复刻 Headspace 底部 3 个场景化推荐（通勤/会前/收件箱）的版式
 * 每张卡片使用不同的柔色背景（lavender / sage / peach）
 * 入场由页面层统一负责，卡片不再各自错峰淡入。
 */
export function RecommendationCard({ data }: RecommendationCardProps) {
	return (
		<article
			className={`rec-card rec-card--${data.accent}`}
			aria-label={`${data.title} — ${data.duration}`}
		>
			<div className={`rec-dot rec-dot--${data.accent}`} aria-hidden="true" />
			<h4 className="rec-title">{data.title}</h4>
			<p className="rec-meta">
				{data.duration} · {data.description}
			</p>
		</article>
	);
}
