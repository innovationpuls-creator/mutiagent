import { useEffect, useRef, useState } from "react";
import { useMotionTier } from "../../lib/motion";
import { SHOTS, STAGES, type Stage } from "./content";

/** 每个阶段停留多久（毫秒）；进度条用同一个时长，CSS 里读 --lp-tour-ms。 */
export const TOUR_MS = 6000;

/** 区块在视口里、页面可见、指针没停在上面时才自动轮播。 */
function useAutoplay(count: number, enabled: boolean) {
	const [index, setIndex] = useState(0);
	const [paused, setPaused] = useState(false);
	const [visible, setVisible] = useState(false);
	const ref = useRef<HTMLElement>(null);

	useEffect(() => {
		const el = ref.current;
		if (!el || typeof IntersectionObserver === "undefined") return;
		const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), {
			threshold: 0.35,
		});
		io.observe(el);
		return () => io.disconnect();
	}, []);

	const running = enabled && visible && !paused;
	useEffect(() => {
		if (!running) return;
		const timer = window.setTimeout(
			() => setIndex((i) => (i + 1) % count),
			TOUR_MS,
		);
		return () => window.clearTimeout(timer);
	}, [running, count]);

	return { index, setIndex, running, setPaused, ref };
}

export function StageTour() {
	const live = useMotionTier() === "full";
	const tour = useAutoplay(STAGES.length, live);
	const active = STAGES[tour.index];

	return (
		<section
			className="lp-section lp-tour"
			ref={tour.ref}
			aria-labelledby="lp-tour-title"
			onPointerEnter={() => tour.setPaused(true)}
			onPointerLeave={() => tour.setPaused(false)}
			onFocusCapture={() => tour.setPaused(true)}
			onBlurCapture={() => tour.setPaused(false)}
		>
			<header className="lp-section-head">
				<p className="lp-kicker">五个阶段</p>
				<h2 id="lp-tour-title">从萌芽到成森，一条路走到底</h2>
				<p className="lp-section-lead">
					登录之后的每一页，都是这条路上的一站。下面是真实的产品界面。
				</p>
			</header>

			<div className="lp-tour-body">
				<div className="lp-tour-list" role="tablist" aria-label="五个阶段">
					{STAGES.map((stage, i) => (
						<StageTab
							key={stage.id}
							stage={stage}
							step={i + 1}
							selected={i === tour.index}
							running={tour.running}
							onSelect={() => tour.setIndex(i)}
						/>
					))}
				</div>

				<div
					className="lp-tour-panel"
					id="lp-tour-panel"
					role="tabpanel"
					aria-labelledby={`lp-tab-${active.id}`}
				>
					<div className="lp-tour-screen">
						{STAGES.map((stage, i) => (
							<img
								key={stage.id}
								src={SHOTS[stage.id]}
								alt={i === tour.index ? `${stage.name}·${stage.role}界面` : ""}
								aria-hidden={i !== tour.index || undefined}
								data-active={i === tour.index || undefined}
								loading="lazy"
								decoding="async"
								width={2200}
								height={1375}
							/>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}

function StageTab({
	stage,
	step,
	selected,
	running,
	onSelect,
}: {
	stage: Stage;
	step: number;
	selected: boolean;
	running: boolean;
	onSelect: () => void;
}) {
	return (
		<button
			type="button"
			role="tab"
			id={`lp-tab-${stage.id}`}
			aria-selected={selected}
			aria-controls="lp-tour-panel"
			className="lp-tour-tab"
			data-active={selected || undefined}
			onClick={onSelect}
		>
			<span className="lp-tour-tab-head">
				<span className="lp-tour-step">0{step}</span>
				<strong>{stage.name}</strong>
				<span className="lp-tour-role">{stage.role}</span>
			</span>
			<span className="lp-tour-summary">{stage.summary}</span>
			{selected ? (
				<span className="lp-tour-points">
					{stage.points.map((p) => (
						<span key={p}>{p}</span>
					))}
				</span>
			) : null}
			<span className="lp-tour-progress" aria-hidden="true">
				{selected ? (
					<span
						className="lp-tour-progress-fill"
						data-running={running || undefined}
					/>
				) : null}
			</span>
		</button>
	);
}
