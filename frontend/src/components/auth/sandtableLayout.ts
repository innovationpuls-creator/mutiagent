import type React from "react";

/* ═══ 坐标系统 ═══
 * CSS: 百分比定位 (left/top %)
 * SVG: viewBox 0 0 1000 1000, preserveAspectRatio="none"
 * 映射: svgX = percentage × 10, svgY = percentage × 10
 * 这样 SVG 坐标严格对齐 CSS 百分比
 */
export const NODES = {
	user: { left: "8%", top: "27%", sx: 80, sy: 270 },
	planner: { left: "27%", top: "27%", sx: 270, sy: 270 },
	research: { left: "56%", top: "27%", sx: 560, sy: 270 },
	path: { left: "80%", top: "27%", sx: 800, sy: 270 },
} as const;

// Sub-agent 弹射 (从 Researcher 中心出发的像素偏移)
export const SUBS = [
	{
		id: "sub-0",
		label: "培养方案",
		dx: -48,
		dy: -60,
		floatClass: "sub-float-1",
	},
	{ id: "sub-1", label: "教材", dx: 0, dy: -75, floatClass: "sub-float-2" },
	{ id: "sub-2", label: "知识点", dx: 48, dy: -60, floatClass: "sub-float-3" },
] as const;

// Tree topology 分支 (从 Path Engine 中心出发的像素偏移)
export const BRANCHES = [
	{ id: "leaf-0", label: "大一上", dx: 55, dy: -50 },
	{ id: "leaf-1", label: "大一下", dx: 70, dy: 0 },
	{ id: "leaf-2", label: "大二上", dx: 55, dy: 50 },
] as const;

// 画像智能体整理的三项
export const TASKS = ["整理学习目标", "标出薄弱环节", "确定学习节奏"];

/* ═══ 共享样式 ═══ */
export const nodeBase: React.CSSProperties = {
	position: "relative",
	display: "flex",
	flexDirection: "column",
	padding: "var(--space-8) var(--space-12)",
	backgroundColor: "var(--color-surface-elevated)",
	border: "1px solid var(--color-border-subtle)",
	borderRadius: "var(--radius-lg)",
	backdropFilter: "var(--glass-pebble-blur)",
	WebkitBackdropFilter: "var(--glass-pebble-blur)",
	boxShadow: "var(--shadow-sm)",
};

export const dot = (color: string): React.CSSProperties => ({
	width: 5,
	height: 5,
	borderRadius: "50%",
	backgroundColor: color,
	boxShadow: `0 0 8px ${color}`,
	flexShrink: 0,
});
