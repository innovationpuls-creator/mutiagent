import { type CSSProperties, useState } from "react";
import { isTravelling, useMotionTier } from "../../lib/motion";
import { GroveCanvas } from "./GroveCanvas";

/** 登录后的五个阶段：产品的真实结构，树林按它们生长。 */
const STAGES = [
	["萌芽", "学习首页"],
	["繁枝", "学习路径"],
	["叶茂", "课程学习"],
	["成林", "章节测验"],
	["成森", "学习成长"],
] as const;

const rise = (i: number) => ({ "--i": i }) as CSSProperties;

const stageState = (index: number, current: number) =>
	index < current ? "done" : index === current ? "active" : "pending";

/**
 * 登录页 Hero（docs/ui-design/14）：品牌、大标语、一句说明，和一片按五个阶段长大的树林。
 * 进场是 CSS 依次升起；由换页过渡带进来时（例如退出登录）进场直接就位，树林照常生长。
 */
export function LoginHero() {
	const [still] = useState(isTravelling);
	const live = useMotionTier() === "full";
	const [stage, setStage] = useState(-1);
	return (
		<aside
			className={`login-hero${still ? " is-still" : ""}`}
			aria-label="one-tree 简介"
		>
			<header className="login-brand login-rise" style={rise(0)}>
				<span className="login-logo">
					<img src="/logo.png" alt="" />
				</span>
				<span className="login-brand-text">
					<strong>one-tree</strong>
					<span>多智能体协同学习系统</span>
				</span>
			</header>

			{/* 断行处浏览器会算出空格：读屏读完整的一句。 */}
			<h1
				className="login-headline login-rise"
				style={rise(1)}
				aria-label="一句提问，长成一片森林。"
			>
				<span>一句提问，</span>
				<span>
					长成<em>一片森林</em>。
				</span>
			</h1>
			<p className="login-lead login-rise" style={rise(2)}>
				从一句轻声的提问开始，三个智能体对照培养方案和教材，按学期为你排好课程，陪你从萌芽学到成森。
			</p>

			<section
				className="login-grove login-rise"
				style={rise(3)}
				aria-label="登录后的五个阶段"
			>
				<GroveCanvas live={live} onStage={setStage} />
				<ol className="login-stages">
					{STAGES.map(([name, role], index) => (
						<li key={name} data-state={stageState(index, stage)}>
							<strong>{name}</strong>
							<span>{role}</span>
						</li>
					))}
				</ol>
			</section>
		</aside>
	);
}
