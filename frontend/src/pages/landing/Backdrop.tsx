/**
 * 首页与登录页共用的背景：三团缓慢漂移的暖色极光、一层只在中间显出的网格、顶部一束晨光。
 * 只动 transform 与 opacity；非 full 档与减少动效时静止（见 landing.css）。
 */
export function Backdrop({ variant = "hero" }: { variant?: "hero" | "quiet" }) {
	return (
		<div className={`lp-backdrop lp-backdrop--${variant}`} aria-hidden="true">
			<div className="lp-aurora">
				<span className="lp-aurora-blob lp-aurora-blob--a" />
				<span className="lp-aurora-blob lp-aurora-blob--b" />
				<span className="lp-aurora-blob lp-aurora-blob--c" />
			</div>
			<div className="lp-grid" />
			<div className="lp-beam" />
			<div className="lp-grain" />
		</div>
	);
}
