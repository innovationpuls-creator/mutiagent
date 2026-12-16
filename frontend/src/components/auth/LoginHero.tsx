import { type CSSProperties, useState } from "react";
import { isTravelling } from "../../lib/motion";
import { LoginDemo } from "./LoginDemo";

/** 登录后的五个阶段：产品的真实结构，不是装饰。 */
const STAGES = [
	["萌芽", "学习首页"],
	["繁枝", "学习路径"],
	["叶茂", "课程学习"],
	["成林", "章节测验"],
	["成森", "学习成长"],
] as const;

const rise = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * 登录页左侧：品牌、一句话说清楚它做什么、一次对话之后会发生什么（示例）、登录后的五个阶段。
 * 进场是 CSS 依次升起（只动 transform 与 opacity，减少动效时直接就位）；
 * 由换页过渡带进来时（例如退出登录）过渡在编排，进场直接就位，不叠两层。
 */
export function LoginHero() {
	const [still] = useState(isTravelling);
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
				aria-label="从一句轻声的提问，到一张自然舒展的学习地图。"
			>
				<span>从一句轻声的提问，</span>
				<span>
					到一张<em>自然舒展</em>的学习地图。
				</span>
			</h1>
			<p className="login-lead login-rise" style={rise(2)}>
				说说你的目标和基础，三个智能体对照培养方案和教材，按学期为你排好课程。
			</p>

			<div className="login-rise login-demo-slot" style={rise(3)}>
				<LoginDemo />
			</div>

			<section
				className="login-stages login-rise"
				style={rise(4)}
				aria-label="登录后的五个阶段"
			>
				<p>登录后，按五个阶段学下去</p>
				<ol>
					{STAGES.map(([name, role]) => (
						<li key={name}>
							<strong>{name}</strong>
							<span>{role}</span>
						</li>
					))}
				</ol>
			</section>
		</aside>
	);
}
