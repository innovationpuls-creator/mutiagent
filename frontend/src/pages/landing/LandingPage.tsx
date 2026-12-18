import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { useVerb } from "../../lib/motion";
import { AgentFlow } from "./AgentFlow";
import { Backdrop } from "./Backdrop";
import { FACTS } from "./content";
import { ProductStage } from "./ProductStage";
import { StageTour } from "./StageTour";
import "./landing.css";
import "./landing-stage.css";
import "./landing-sections.css";

/** 已登录：按钮直接进学习；没登录：去注册 / 登录。 */
function useEntry() {
	const { user } = useAuth();
	if (!user) {
		return {
			primary: { to: "/login?mode=register", label: "开始学习" },
			secondary: { to: "/login", label: "已有账号，登录" },
			nav: { to: "/login", label: "登录" },
		};
	}
	const home = user.role === "admin" ? "/admin/programs" : "/sprout";
	return {
		primary: { to: home, label: "进入学习" },
		secondary: null,
		nav: { to: home, label: "进入学习" },
	};
}

/** 首页（docs/ui-design/14）：产品介绍。登录在 /login 单独一页。 */
export function LandingPage() {
	const entry = useEntry();
	return (
		<div className="lp-root">
			<LandingNav entry={entry.nav} />
			<main>
				<section className="lp-hero" aria-labelledby="lp-hero-title">
					<Backdrop />
					<div className="lp-hero-copy">
						<p className="lp-eyebrow lp-rise" style={{ "--i": 0 } as CSSVars}>
							<span className="lp-eyebrow-dot" />
							多智能体协同学习系统
						</p>
						<h1
							id="lp-hero-title"
							className="lp-title"
							aria-label="说出你想成为谁，一整年的课替你排好。"
						>
							<span className="lp-title-line">
								<span className="lp-rise" style={{ "--i": 1 } as CSSVars}>
									说出你想成为谁，
								</span>
							</span>
							<span className="lp-title-line">
								<em className="lp-rise" style={{ "--i": 2 } as CSSVars}>
									一整年的课替你排好。
								</em>
							</span>
						</h1>
						<p className="lp-lead lp-rise" style={{ "--i": 3 } as CSSVars}>
							画像、检索、路径三个智能体对照你的培养方案和教材，按学期排课，生成讲解、动画和章节测验，陪你从萌芽学到成森。
						</p>
						<div className="lp-actions lp-rise" style={{ "--i": 4 } as CSSVars}>
							<Link className="lp-btn lp-btn--primary" to={entry.primary.to}>
								{entry.primary.label}
								<ArrowRight size={18} aria-hidden="true" />
							</Link>
							{entry.secondary ? (
								<Link className="lp-btn lp-btn--ghost" to={entry.secondary.to}>
									{entry.secondary.label}
								</Link>
							) : null}
						</div>
						<ul className="lp-facts lp-rise" style={{ "--i": 5 } as CSSVars}>
							{FACTS.map((fact) => (
								<li key={fact}>{fact}</li>
							))}
						</ul>
					</div>
					<ProductStage />
				</section>

				<InView id="stages" reserve="64rem">
					<StageTour />
				</InView>
				<InView id="agents" reserve="40rem">
					<AgentFlow />
				</InView>
				<InView reserve="28rem">
					<ClosingCta entry={entry.primary} />
				</InView>
			</main>
			<footer className="lp-footer">
				<span className="lp-brand-mark">
					<img src="/logo.png" alt="" />
					one-tree
				</span>
				<span>多智能体协同学习系统</span>
			</footer>
		</div>
	);
}

type CSSVars = React.CSSProperties & Record<`--${string}`, number | string>;

function LandingNav({ entry }: { entry: { to: string; label: string } }) {
	const [scrolled, setScrolled] = useState(false);
	useEffect(() => {
		const onScroll = () => setScrolled(window.scrollY > 12);
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);
	return (
		<header className="lp-nav" data-scrolled={scrolled || undefined}>
			<div className="lp-nav-inner">
				<Link className="lp-brand-mark" to="/" aria-label="one-tree 首页">
					<img src="/logo.png" alt="" />
					one-tree
				</Link>
				<nav className="lp-nav-links" aria-label="首页导航">
					<a href="#stages">五个阶段</a>
					<a href="#agents">三个智能体</a>
				</nav>
				<Link className="lp-btn lp-btn--small" to={entry.to}>
					{entry.label}
				</Link>
			</div>
		</header>
	);
}

/**
 * 第一屏以下的区块：离视口还有一屏远时才挂载（首屏只渲染第一屏，慢设备上不在加载时连续掉帧），
 * 挂载后滚到时从下方淡入落位；减少动效时只淡入（useVerb）。
 * 锚点 id 放在占位上，导航跳过去时区块随即挂载。
 */
function InView({
	children,
	id,
	reserve,
}: {
	children: ReactNode;
	id?: string;
	reserve: string;
}) {
	const reveal = useVerb("reveal");
	const ref = useRef<HTMLDivElement>(null);
	const [near, setNear] = useState(false);
	useEffect(() => {
		const el = ref.current;
		if (!el || near) return;
		if (typeof IntersectionObserver === "undefined") {
			setNear(true);
			return;
		}
		const io = new IntersectionObserver(
			([entry]) => entry.isIntersecting && setNear(true),
			{ rootMargin: "100% 0px" },
		);
		io.observe(el);
		return () => io.disconnect();
	}, [near]);
	return (
		<div
			id={id}
			ref={ref}
			className="lp-anchor"
			style={near ? undefined : { minBlockSize: reserve }}
		>
			{near ? (
				<motion.div
					initial={reveal.pose({ opacity: 0, y: 32 })}
					whileInView={{ opacity: 1, y: 0, transition: reveal.enter }}
					viewport={{ once: true, amount: 0.15 }}
				>
					{children}
				</motion.div>
			) : null}
		</div>
	);
}

function ClosingCta({ entry }: { entry: { to: string; label: string } }) {
	return (
		<section className="lp-section lp-cta" aria-labelledby="lp-cta-title">
			<div className="lp-cta-card">
				<Backdrop variant="quiet" />
				<h2 id="lp-cta-title">今天，种下第一棵树。</h2>
				<p>先聊几句你的情况，画像和这一学年的路径就会排出来。</p>
				<Link className="lp-btn lp-btn--primary" to={entry.to}>
					{entry.label}
					<ArrowRight size={18} aria-hidden="true" />
				</Link>
			</div>
		</section>
	);
}
