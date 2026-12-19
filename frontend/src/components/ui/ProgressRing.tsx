import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useVerb } from "../../lib/motion";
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
 * 出现时填充弧从后方约 60° 转到位并淡入：只动 transform 和 opacity。
 */
export function ProgressRing({
	rings,
	stroke = 10,
	className,
	children,
}: {
	rings: RingSpec[];
	/** 环宽，按 100 宽的画布算。 */
	stroke?: number;
	className?: string;
	children?: ReactNode;
}) {
	const reveal = useVerb("reveal");
	const gap = stroke * 0.32;
	return (
		<span
			className={className ? `progress-ring ${className}` : "progress-ring"}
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
								<motion.circle
									className="progress-ring-fill"
									cx="50"
									cy="50"
									r={r}
									strokeWidth={stroke}
									pathLength={100}
									strokeDasharray={`${pct} 100`}
									initial={reveal.pose({ rotate: -60, opacity: 0 })}
									animate={{ rotate: 0, opacity: 1 }}
									transition={{ ...reveal.enter, delay: index * 0.08 }}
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
