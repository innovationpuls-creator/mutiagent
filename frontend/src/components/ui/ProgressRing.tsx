import { type ReactNode, useState } from "react";
import { isTravelling } from "../../lib/motion";
import "../../styles/progress-ring.css";

export type RingSpec = {
	/** 用作 key，也写到 data-ring 上，各页按它给填充弧配色（--ring-fill）。 */
	key: string;
	/** 0–1。 */
	value: number;
};

/**
 * 进度环（萌芽画像、成林通过率、成森成长环共用）：一道或几道同心环，中间可放数字。
 * 几何在这里定：12 点钟起笔、圆头、同心环等距；0 不画填充弧（圆头描边长度为 0 时仍会留一个点）。
 * 尺寸用 --ring-size，轨道色 --ring-track，各环填充色 --ring-fill，由各页样式给。
 * 出现时填充弧从后方约 60° 转到位并淡入：只动 transform 和 opacity，用 CSS 动画——
 * 不用 framer 每帧写样式：画像卡在原位长出时，逐帧写 svg 样式会让外层布局跟着重算、来回跳。
 */
export function ProgressRing({
	rings,
	stroke = 10,
	sweep = true,
	className,
	children,
}: {
	rings: RingSpec[];
	/** 环宽，按 100 宽的画布算。 */
	stroke?: number;
	/** 填充弧转入。所在的卡片自己有进场（例如画像卡在原位长出）时关掉：一个元素只有一种进场。 */
	sweep?: boolean;
	className?: string;
	children?: ReactNode;
}) {
	// 换页过渡在编排新页面怎么出现：那时环直接就位，不再叠自己的转入（同 reveal 动词）。
	const [still] = useState(isTravelling);
	const gap = stroke * 0.32;
	return (
		<span
			className={className ? `progress-ring ${className}` : "progress-ring"}
			data-still={still || !sweep || undefined}
		>
			<svg viewBox="0 0 100 100" aria-hidden="true">
				{rings.map((ring, index) => {
					const r = 50 - stroke / 2 - index * (stroke + gap);
					const pct = Math.max(0, Math.min(1, ring.value)) * 100;
					return (
						<g key={ring.key} data-ring={ring.key}>
							<circle
								className="progress-ring-track"
								cx="50"
								cy="50"
								r={r}
								strokeWidth={stroke}
							/>
							{pct > 0 && (
								<circle
									className="progress-ring-fill"
									cx="50"
									cy="50"
									r={r}
									strokeWidth={stroke}
									pathLength={100}
									strokeDasharray={`${pct} 100`}
									style={{ animationDelay: `${index * 80}ms` }}
								/>
							)}
						</g>
					);
				})}
			</svg>
			{children !== undefined && (
				<span className="progress-ring-center">{children}</span>
			)}
		</span>
	);
}
