import { motion, useAnimate } from "framer-motion";
import { useEffect } from "react";
import { useMotionTier } from "../../lib/motion";
import "./AgentSandtable.css";
import { BRANCHES, dot, NODES, nodeBase, SUBS, TASKS } from "./sandtableLayout";
import { useSandtableTimeline } from "./useSandtableTimeline";

interface AgentSandtableProps {
	setStageIndex: (index: number) => void;
}

/* ═══ 终端流式字符组件 ═══ */
function TermLine({
	id,
	prefix,
	text,
}: {
	id: string;
	prefix: string;
	text: string;
}) {
	const full = prefix + text;
	const characters = Array.from(full, (character, position) => ({
		id: `${id}-${position}`,
		character,
		isPrefix: position < prefix.length,
	}));
	return (
		<div
			id={id}
			className="term-line hide-on-reset"
			style={{
				opacity: 0,
				display: "flex",
				flexWrap: "wrap",
				minHeight: "16px",
				alignItems: "center",
			}}
		>
			{characters.map(({ character, id: characterId, isPrefix }) => (
				<span
					key={characterId}
					className={`term-char term-char-${id}`}
					style={{
						opacity: 0,
						display: "inline-block",
						fontFamily: "var(--font-mono, monospace)",
						fontSize: "var(--text-caption)",
						color: isPrefix
							? "var(--color-text-tertiary)"
							: "var(--color-text-secondary)",
						letterSpacing: "0.01em",
					}}
				>
					{character === " " ? "\u00A0" : character}
				</span>
			))}
		</div>
	);
}

/* ═══ 主组件 ═══ */
/** 沙盘节点按百分比定位、尺寸固定；容器窄于该宽度时整体等比缩放，避免节点互相压住。 */
const STAGE_DESIGN_WIDTH = 600;

function useStageScale(root: { current: HTMLElement | null }) {
	useEffect(() => {
		const element = root.current;
		if (!element || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(([entry]) => {
			const scale = Math.min(1, entry.contentRect.width / STAGE_DESIGN_WIDTH);
			element.style.setProperty("--sandtable-scale", scale.toFixed(3));
			element.toggleAttribute("data-compact", scale < 1);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [root]);
}

export function AgentSandtable({ setStageIndex }: AgentSandtableProps) {
	const [scope, animate] = useAnimate();
	useStageScale(scope);
	// 装饰性循环只在 full 档播放；减少动效或设备吃力时直接摆出终态。
	const ambient = useMotionTier() === "full";

	useSandtableTimeline({ animate, scope, ambient, setStageIndex });

	/* ── SVG 路径计算 ── */
	const { user: u, planner: p, research: r, path: pe } = NODES;
	const line0 = `M ${u.sx} ${u.sy} L ${p.sx} ${p.sy}`;
	const line1 = `M ${p.sx} ${p.sy} C ${p.sx + 100} ${p.sy}, ${r.sx - 100} ${r.sy}, ${r.sx} ${r.sy}`;
	const line2 = `M ${r.sx} ${r.sy} C ${r.sx + 80} ${r.sy}, ${pe.sx - 80} ${pe.sy}, ${pe.sx} ${pe.sy}`;
	const fullPath = [
		`M ${u.sx} ${u.sy} L ${p.sx} ${p.sy}`,
		`C ${p.sx + 100} ${p.sy}, ${r.sx - 100} ${r.sy}, ${r.sx} ${r.sy}`,
		`C ${r.sx + 80} ${r.sy}, ${pe.sx - 80} ${pe.sy}, ${pe.sx} ${pe.sy}`,
	].join(" ");

	// Tree 主干像素长度 (分支从主干末端扇出)
	const TRUNK_DX = 28;

	return (
		<div ref={scope} className="agent-sandtable">
			<div className="agent-sandtable__stage">
				{/* ═══════════ SVG 底层 ═══════════ */}
				<svg
					aria-hidden="true"
					viewBox="0 0 1000 1000"
					preserveAspectRatio="none"
					style={{
						position: "absolute",
						inset: 0,
						width: "100%",
						height: "100%",
						zIndex: 0,
						pointerEvents: "none",
					}}
				>
					<defs>
						<filter id="glow-soft">
							<feGaussianBlur stdDeviation="4" result="b" />
							<feMerge>
								<feMergeNode in="b" />
								<feMergeNode in="SourceGraphic" />
							</feMerge>
						</filter>
					</defs>

					{/* 主干连线 */}
					<motion.path
						id="line-0"
						className="sandtable-line hide-on-reset"
						d={line0}
						fill="none"
						stroke="var(--color-border-subtle)"
						strokeWidth={2}
					/>
					<motion.path
						id="line-1"
						className="sandtable-line hide-on-reset"
						d={line1}
						fill="none"
						stroke="var(--color-border-subtle)"
						strokeWidth={2}
					/>
					<motion.path
						id="line-2"
						className="sandtable-line hide-on-reset"
						d={line2}
						fill="none"
						stroke="var(--color-border-subtle)"
						strokeWidth={2}
					/>

					{/* 认知流光脉冲 */}
					<motion.path
						id="pulse-line"
						d={fullPath}
						fill="none"
						stroke="var(--color-intent-active)"
						strokeWidth={4}
						filter="url(#glow-soft)"
						opacity={0}
					/>
				</svg>

				{/* ═══════════ NODE 0: User Input ═══════════ */}
				<div
					style={{
						position: "absolute",
						left: u.left,
						top: u.top,
						transform: "translate(-50%, -50%)",
						zIndex: 10,
					}}
				>
					<motion.div
						id="user-input"
						className="node-el hide-on-reset"
						initial={{ opacity: 0, filter: "blur(10px)", scale: 0.88 }}
						style={{
							padding: "var(--space-4) var(--space-12)",
							borderRadius: "var(--radius-full)",
							backgroundColor: "var(--color-surface-elevated)",
							color: "var(--color-text-primary)",
							fontSize: "var(--text-caption)",
							display: "flex",
							alignItems: "center",
							gap: 6,
							border: "1px solid var(--color-border-subtle)",
							boxShadow: "var(--shadow-sm)",
							whiteSpace: "nowrap",
						}}
					>
						<div style={dot("var(--color-intent-info)")} />
						你的目标
					</motion.div>
				</div>

				{/* ═══════════ NODE 1: Planner + 任务拆解 ═══════════ */}
				<div
					style={{
						position: "absolute",
						left: p.left,
						top: p.top,
						transform: "translate(-50%, -50%)",
						zIndex: 10,
					}}
				>
					<motion.div
						id="planner-node"
						className="node-el hide-on-reset"
						initial={{ opacity: 0, filter: "blur(10px)", scale: 0.88 }}
						style={{ ...nodeBase, minWidth: "115px" }}
					>
						<div
							style={{
								display: "flex",
								alignItems: "center",
								gap: 7,
								marginBottom: 8,
							}}
						>
							<div style={dot("var(--color-intent-info)")} />
							<span
								style={{
									fontSize: "11px",
									fontWeight: 500,
									color: "var(--color-text-primary)",
									letterSpacing: "0.3px",
								}}
							>
								〇 画像
							</span>
						</div>
						{/* 任务拆解清单 */}
						{TASKS.map((t, i) => (
							<motion.div
								key={t}
								className="task-item hide-on-reset"
								style={{
									opacity: 0,
									x: -10,
									display: "flex",
									alignItems: "center",
									gap: 5,
									marginTop: i === 0 ? 0 : 4,
								}}
							>
								<motion.div
									className="check-icon"
									style={{
										opacity: 0,
										scale: 0,
										width: 11,
										height: 11,
										borderRadius: "50%",
										border: "1.5px solid var(--color-border-subtle)",
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										fontSize: "7px",
										color: "var(--color-intent-success)",
										lineHeight: 1,
										flexShrink: 0,
									}}
								>
									✓
								</motion.div>
								<span
									style={{
										fontSize: "9px",
										color: "var(--color-text-secondary)",
										letterSpacing: "0.2px",
									}}
								>
									{t}
								</span>
							</motion.div>
						))}
					</motion.div>
				</div>

				{/* ═══════════ NODE 2: Researcher ═══════════ */}
				<div
					style={{
						position: "absolute",
						left: r.left,
						top: r.top,
						transform: "translate(-50%, -50%)",
						zIndex: 10,
					}}
				>
					<motion.div
						id="researcher-node"
						className="node-el hide-on-reset"
						initial={{ opacity: 0, filter: "blur(10px)", scale: 0.88 }}
						style={{ ...nodeBase, minWidth: "105px" }}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 7 }}>
							<div style={dot("var(--color-intent-success)")} />
							<span
								style={{
									fontSize: "11px",
									fontWeight: 500,
									color: "var(--color-text-primary)",
									letterSpacing: "0.3px",
								}}
							>
								✦ 检索
							</span>
						</div>
						{/* 活动指示条 */}
						<div style={{ display: "flex", gap: 3, marginTop: 6 }}>
							<div
								style={{
									height: 3,
									flex: 1,
									background: "var(--color-border-subtle)",
									borderRadius: 1.5,
								}}
							/>
							<div
								style={{
									height: 3,
									flex: 1,
									background: "var(--color-border-subtle)",
									borderRadius: 1.5,
								}}
							/>
							<div
								style={{
									height: 3,
									flex: 0.6,
									background: "var(--color-intent-success)",
									opacity: 0.5,
									borderRadius: 1.5,
								}}
							/>
						</div>
					</motion.div>
				</div>

				{/* ═══════════ SUB-AGENT 连线 (像素空间, 锚定 Researcher 中心 — 与圆点同源同偏移, 任意视口都贴合) ═══════════ */}
				<svg
					aria-hidden="true"
					className="sub-connectors"
					style={{
						position: "absolute",
						left: r.left,
						top: r.top,
						width: 0,
						height: 0,
						overflow: "visible",
						zIndex: 8,
						pointerEvents: "none",
					}}
				>
					{SUBS.map((s) => (
						<line
							key={`sl-${s.id}`}
							className="sub-line-path hide-on-reset"
							x1={0}
							y1={0}
							x2={s.dx}
							y2={s.dy}
							stroke="var(--color-intent-success)"
							strokeWidth={1}
							strokeDasharray="5 4"
							opacity={0}
						/>
					))}
				</svg>

				{/* ═══════════ SUB-AGENTS (从 Researcher 弹射) ═══════════ */}
				{SUBS.map((s) => (
					<motion.div
						key={s.id}
						id={s.id}
						className="sub-dot hide-on-reset"
						style={{
							position: "absolute",
							left: r.left,
							top: r.top,
							transform: "translate(-50%, -50%)",
							opacity: 0,
							scale: 0,
							zIndex: 9,
						}}
					>
						<div
							className={s.floatClass}
							style={{
								padding: "3px 8px",
								borderRadius: "12px",
								backgroundColor: "var(--color-surface-elevated)",
								border: "1px solid var(--color-intent-success)",
								fontSize: "8px",
								color: "var(--color-text-secondary)",
								whiteSpace: "nowrap",
								boxShadow: "0 0 8px oklch(72% 0.09 145 / 0.25)",
								backdropFilter: "var(--glass-pebble-blur-matte)",
								WebkitBackdropFilter: "var(--glass-pebble-blur-matte)",
								display: "flex",
								alignItems: "center",
								gap: 4,
							}}
						>
							<div
								style={{
									width: 4,
									height: 4,
									borderRadius: "50%",
									background: "var(--color-intent-success)",
									boxShadow: "0 0 6px var(--color-intent-success)",
								}}
							/>
							{s.label}
						</div>
					</motion.div>
				))}

				{/* ═══════════ NODE 3: Path Engine ═══════════ */}
				<div
					style={{
						position: "absolute",
						left: pe.left,
						top: pe.top,
						transform: "translate(-50%, -50%)",
						zIndex: 10,
					}}
				>
					<motion.div
						id="path-node"
						className="node-el hide-on-reset"
						initial={{ opacity: 0, filter: "blur(10px)", scale: 0.88 }}
						style={{ ...nodeBase, minWidth: "80px" }}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 7 }}>
							<div style={dot("var(--color-intent-warning)")} />
							<span
								style={{
									fontSize: "11px",
									fontWeight: 500,
									color: "var(--color-text-primary)",
									letterSpacing: "0.3px",
								}}
							>
								⎔ 路径
							</span>
						</div>
					</motion.div>
				</div>

				{/* ═══════════ TREE 连线 (像素空间, 锚定 Path 中心 — 主干 + 分支与叶子同源同偏移) ═══════════ */}
				<svg
					aria-hidden="true"
					className="tree-connectors"
					style={{
						position: "absolute",
						left: pe.left,
						top: pe.top,
						width: 0,
						height: 0,
						overflow: "visible",
						zIndex: 8,
						pointerEvents: "none",
					}}
				>
					<motion.path
						id="tree-trunk"
						className="tree-line hide-on-reset"
						d={`M 0 0 L ${TRUNK_DX} 0`}
						fill="none"
						stroke="var(--color-intent-warning)"
						strokeWidth={2}
					/>
					{BRANCHES.map((b) => (
						<motion.path
							key={`tb-${b.id}`}
							className="tree-line tree-branch hide-on-reset"
							d={`M ${TRUNK_DX} 0 L ${b.dx} ${b.dy}`}
							fill="none"
							stroke="var(--color-intent-warning)"
							strokeWidth={1.5}
						/>
					))}
				</svg>

				{/* ═══════════ TREE LEAVES (从 Path Engine 弹射) ═══════════ */}
				{BRANCHES.map((b) => (
					<motion.div
						key={b.id}
						id={b.id}
						className="tree-leaf hide-on-reset"
						style={{
							position: "absolute",
							left: pe.left,
							top: pe.top,
							transform: "translate(-50%, -50%)",
							opacity: 0,
							scale: 0,
							zIndex: 9,
						}}
					>
						<div
							className="leaf-float"
							style={{
								padding: "3px 8px",
								borderRadius: "10px",
								backgroundColor: "var(--color-surface-elevated)",
								border: "1px solid var(--color-intent-warning)",
								fontSize: "8px",
								color: "var(--color-text-secondary)",
								whiteSpace: "nowrap",
								boxShadow: "0 0 5px oklch(76% 0.10 70 / 0.22)",
								backdropFilter: "var(--glass-pebble-blur-matte)",
								WebkitBackdropFilter: "var(--glass-pebble-blur-matte)",
							}}
						>
							{b.label}
						</div>
					</motion.div>
				))}
			</div>

			{/* ═══════════ 协作过程（极简步骤预览） ═══════════ */}
			<div className="agent-sandtable__terminal">
				<p className="agent-sandtable__terminal-title">协作过程</p>
				{/* Terminal 输出区 */}
				<div className="agent-sandtable__terminal-body">
					<div className="agent-sandtable__terminal-logs">
						<TermLine
							id="term-1"
							prefix="画像 · "
							text="读到目标：以后做后端开发"
						/>
						<TermLine
							id="term-2"
							prefix="画像 · "
							text="整理出目标、基础和节奏 ✓"
						/>
						<TermLine
							id="term-3"
							prefix="检索 · "
							text="对照培养方案的课程要求"
						/>
						<TermLine
							id="term-4"
							prefix="检索 · "
							text="在教材里找到对应章节"
						/>
						<TermLine
							id="term-5"
							prefix="路径 · "
							text="按学期排好课程顺序 ✓"
						/>
					</div>
					<div
						className="terminal-cursor hide-on-reset"
						style={{ opacity: 0 }}
					/>
				</div>
			</div>
		</div>
	);
}
