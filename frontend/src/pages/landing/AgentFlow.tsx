import { AGENTS } from "./content";

/**
 * 三个智能体：从左到右依次接力。卡片之间的连线上有一束光往右跑，表示前一个的产出交给下一个。
 * 指针在卡片上移动时，一团暖光跟着指针（只改 transform）。
 */
export function AgentFlow() {
	return (
		<section className="lp-section lp-agents" aria-labelledby="lp-agents-title">
			<header className="lp-section-head">
				<p className="lp-kicker">三个智能体</p>
				<h2 id="lp-agents-title">各做一件事，接力排好你的路</h2>
				<p className="lp-section-lead">
					你只需要说出自己的情况和想法，剩下的交给它们。
				</p>
			</header>

			<ol className="lp-agent-row">
				{AGENTS.map((agent, i) => (
					<li key={agent.name} className="lp-agent">
						<SpotlightCard>
							<span className="lp-agent-index">0{i + 1}</span>
							<h3>{agent.name}</h3>
							<p className="lp-agent-does">{agent.does}</p>
							<p className="lp-agent-output">
								<span>交出</span>
								{agent.output}
							</p>
						</SpotlightCard>
						{i < AGENTS.length - 1 ? (
							<span className="lp-agent-link" aria-hidden="true">
								<span className="lp-agent-link-beam" />
							</span>
						) : null}
					</li>
				))}
			</ol>
		</section>
	);
}

function SpotlightCard({ children }: { children: React.ReactNode }) {
	const onMove = (event: React.PointerEvent<HTMLDivElement>) => {
		const el = event.currentTarget;
		const box = el.getBoundingClientRect();
		const glow = el.querySelector<HTMLElement>(".lp-spot");
		if (!glow) return;
		glow.style.transform = `translate(${event.clientX - box.left}px, ${event.clientY - box.top}px) translate(-50%, -50%)`;
	};
	return (
		<div className="lp-card" onPointerMove={onMove}>
			<span className="lp-spot" aria-hidden="true" />
			{children}
		</div>
	);
}
