import type { SproutFoot as Foot } from "./sproutStageModel";

/** 成长阶段的刻度：第几阶就点亮几格（纯装饰，读屏读旁边的数字）。 */
function StageTicks({ index, count }: { index: number; count: number }) {
	return (
		<span className="sprout-ticks" aria-hidden="true">
			{Array.from({ length: count }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: 刻度只按位置区分，数量固定。
				<i key={i} data-on={i < index ? "" : undefined} />
			))}
		</span>
	);
}

/**
 * 首屏底边旁注带：成长阶段、已学完几门课，右边一句往下有学习画像。
 * 数据来自成森概览，没拿到的那一项直接不显示，不留占位。
 */
export function SproutFoot({ foot }: { foot: Foot }) {
	const { stage, lit } = foot;
	return (
		<div className="sprout-foot">
			<dl className="sprout-aside">
				{stage && (
					<div>
						<dt>成长阶段</dt>
						<dd>
							{stage.label}
							<StageTicks index={stage.index} count={stage.count} />
							{stage.index} / {stage.count}
						</dd>
					</div>
				)}
				{lit && (
					<div>
						<dt>已学完</dt>
						<dd>
							{lit.done} / {lit.total} 门课
						</dd>
					</div>
				)}
			</dl>
			<p className="stage-note sprout-scroll" aria-hidden="true">
				学习画像 ↓
			</p>
		</div>
	);
}
