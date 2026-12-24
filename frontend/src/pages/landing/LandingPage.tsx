import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Mascot } from "../../components/brand/Mascot";
import { WarmField } from "../../components/brand/WarmField";
import { useAuth } from "../../contexts/AuthContext";
import { LessonShowcase } from "./LessonShowcase";
import { StageArc } from "./StageArc";
import "./landing.css";
import "./landing-sections.css";

interface EntryLink {
	to: string;
	label: string;
}

/** 已登录：按钮直接进学习；没登录：去注册 / 登录。 */
function useEntry(): {
	primary: EntryLink;
	secondary: EntryLink | null;
	nav: EntryLink;
} {
	const { user } = useAuth();
	if (!user) {
		return {
			primary: { to: "/login?mode=register", label: "开始学习" },
			secondary: { to: "/login", label: "我已有账号" },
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

export const HERO_TITLE = "说出目标，一整年的课排好了。";

type CSSVars = React.CSSProperties & Record<`--${string}`, number | string>;

/**
 * 首页（docs/ui-design/14）：借鉴 Duolingo / Headspace / Brilliant——品牌角色当主角；
 * 借鉴 Raycast / Stripe——满屏只有一个招牌视觉（流动的暖色渐变），文字居中、只留一句。
 * 第一屏：AI 角色 + 短标题 + 按钮，底部五张真实界面沿弧线排开；往下只有“逐步讲解”一屏和收尾。
 */
export function LandingPage() {
	const entry = useEntry();
	// 指针停在“开始学习”上时，角色笑眯眼
	const [cheer, setCheer] = useState(false);
	return (
		<div className="lp-root">
			<LandingNav entry={entry.nav} />
			<main>
				<section className="lp-hero" aria-labelledby="lp-hero-title">
					<WarmField />
					<Mascot
						className="lp-hero-mascot lp-rise"
						mode={cheer ? "happy" : "follow"}
					/>
					<h1 id="lp-hero-title" className="lp-title" aria-label={HERO_TITLE}>
						<span className="lp-title-line">
							<span className="lp-rise" style={{ "--i": 1 } as CSSVars}>
								说出目标，
							</span>
						</span>
						<span className="lp-title-line">
							<span className="lp-rise" style={{ "--i": 2 } as CSSVars}>
								一整年的课排好了。
							</span>
						</span>
					</h1>
					<p className="lp-lead lp-rise" style={{ "--i": 3 } as CSSVars}>
						三个智能体对照培养方案和教材，替你排课、讲解、出题。
					</p>
					<div className="lp-actions lp-rise" style={{ "--i": 4 } as CSSVars}>
						<Link
							className="lp-btn lp-btn--primary"
							to={entry.primary.to}
							onPointerEnter={() => setCheer(true)}
							onPointerLeave={() => setCheer(false)}
							onFocus={() => setCheer(true)}
							onBlur={() => setCheer(false)}
						>
							{entry.primary.label}
							<ArrowRight size={18} aria-hidden="true" />
						</Link>
						{entry.secondary ? (
							<Link className="lp-text-link" to={entry.secondary.to}>
								{entry.secondary.label}
							</Link>
						) : null}
					</div>
					<StageArc />
				</section>
				<LessonShowcase />
				<ClosingCta entry={entry.primary} />
			</main>
			<footer className="lp-footer">
				<span className="lp-brand-mark">
					<img src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
					one-tree
				</span>
				<span>多智能体协同学习系统</span>
			</footer>
		</div>
	);
}

function LandingNav({ entry }: { entry: EntryLink }) {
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
					<img src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
					one-tree
				</Link>
				<Link className="lp-btn lp-btn--small" to={entry.to}>
					{entry.label}
				</Link>
			</div>
		</header>
	);
}

function ClosingCta({ entry }: { entry: EntryLink }) {
	return (
		<section className="lp-cta" aria-labelledby="lp-cta-title">
			<div className="lp-cta-card">
				<WarmField variant="quiet" />
				<Mascot mode="happy" size="md" />
				<h2 id="lp-cta-title">
					今天，
					<br />
					种下第一棵树。
				</h2>
				<Link className="lp-btn lp-btn--night" to={entry.to}>
					{entry.label}
					<ArrowRight size={18} aria-hidden="true" />
				</Link>
			</div>
		</section>
	);
}
