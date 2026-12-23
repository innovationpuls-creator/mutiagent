import { SHOTS, STAGES } from "./content";

type CSSVars = React.CSSProperties & Record<`--${string}`, number | string>;

/**
 * 第一屏底部：五张真实界面沿一道弧线排开（借鉴 Brilliant 首页的课程卡弧），中间一张最正、两侧依次转开。
 * 整道弧在 full 档缓慢来回摆动；指针移到卡上时那张卡抬起来、转正一点。卡上只标阶段名。
 */
export function StageArc() {
	const middle = (STAGES.length - 1) / 2;
	return (
		<ol className="lp-arc" aria-label="五个阶段的真实界面">
			{STAGES.map((stage, index) => (
				<li
					key={stage.id}
					className="lp-arc-slot"
					style={
						// 中间那张压在最上面，越往两边越靠后
						{
							"--k": index - middle,
							zIndex: 10 - Math.abs(index - middle),
						} as CSSVars
					}
					data-edge={Math.abs(index - middle) > 1 ? "" : undefined}
				>
					<figure className="lp-arc-card">
						<img
							src={SHOTS[stage.id]}
							alt={`${stage.name}·${stage.role}界面`}
							decoding="async"
							loading={index === middle ? "eager" : "lazy"}
						/>
						<figcaption>
							<strong>{stage.name}</strong>
							<span>{stage.role}</span>
						</figcaption>
					</figure>
				</li>
			))}
		</ol>
	);
}
