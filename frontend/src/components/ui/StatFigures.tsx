import { useCountUp } from "../../lib/motion";
import "../../styles/stat-figures.css";

export type StatFigure = {
	key: string;
	label: string;
	/** 数字；null 显示“—”。 */
	value: number | null;
	/** 数字后面小一档的字：“分”“次”“门”。 */
	unit?: string;
	/** 有总数时写成“1 / 8 门”，“/ 8 门”小一档。 */
	total?: number;
	/** 已经写好的数（千分位、百分号、币种）；给了就不数数，直接显示。 */
	text?: string;
};

/** 数字从 0 数到当前值；读屏读最终值。 */
function Counted({ value }: { value: number }) {
	const shown = useCountUp(value);
	return (
		<>
			<span className="sr-only">{value}</span>
			<span aria-hidden="true">{shown}</span>
		</>
	);
}

/**
 * 统计数字（课程学习、成林、成森、模型配置共用）：说明在上，数字大、单位小一档；
 * 列与列之间用留白，不画竖线。compact 用于模型配置这类一排七八个数的地方。
 */
export function StatFigures({
	items,
	compact = false,
	className,
	label,
}: {
	items: StatFigure[];
	compact?: boolean;
	className?: string;
	label?: string;
}) {
	const classes = [
		"stat-figures",
		compact ? "stat-figures--compact" : "",
		className ?? "",
	]
		.filter(Boolean)
		.join(" ");
	return (
		<dl className={classes} aria-label={label}>
			{items.map((item) => (
				<div key={item.key} className="stat-figure" data-stat={item.key}>
					<dt>{item.label}</dt>
					<dd>
						<strong>
							{item.value === null ? (
								"—"
							) : item.text !== undefined ? (
								item.text
							) : (
								<Counted value={item.value} />
							)}
						</strong>
						{item.value !== null && (item.total !== undefined || item.unit) && (
							<small>
								{item.total !== undefined ? `/ ${item.total}` : ""}
								{item.total !== undefined && item.unit ? " " : ""}
								{item.unit ?? ""}
							</small>
						)}
					</dd>
				</div>
			))}
		</dl>
	);
}
