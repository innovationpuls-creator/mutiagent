import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import {
	MINIMAL_FADE,
	useMorphRise,
	useMotionTier,
	useVerb,
} from "../../lib/motion";
import { AiGreetingInput } from "./AiGreetingInput";

const CENTER_INPUT_OFFSET =
	"min(25vh, calc(var(--space-120) + var(--space-96)))";
type ExpandedLayout = "centered" | "docked";

function getExpandedLayout(): ExpandedLayout {
	if (typeof window === "undefined") {
		return "centered";
	}
	return window.location.pathname === "/sprout" ? "docked" : "centered";
}

function getCurrentUrl(): URL | null {
	if (typeof window === "undefined") {
		return null;
	}

	return new URL(window.location.href);
}

export function GlobalAiWidget() {
	const { widgetState, setWidgetState, clearPendingMessage } = useAiWidget();
	const { token } = useAuth();
	const tier = useMotionTier();
	const reveal = useVerb("reveal");
	// 对话从 AI 角色升起：展开时从右下角 AI 角色的位置升到对话框的位置（M6）。
	const morphRef = useRef<HTMLDivElement>(null);
	useMorphRise(morphRef, widgetState, "EXPANDED");
	const expandedLayout = getExpandedLayout();
	const isDockedExpanded =
		widgetState === "EXPANDED" && expandedLayout === "docked";
	const shouldDockToBottomRight = widgetState === "WIDGET" || isDockedExpanded;

	useEffect(() => {
		if (!token) {
			clearPendingMessage();
			if (widgetState !== "HIDDEN") {
				setWidgetState("HIDDEN");
			}
			return;
		}

		if (widgetState !== "HIDDEN") {
			return;
		}

		const url = getCurrentUrl();
		if (!url) {
			return;
		}

		const sessionId = url.searchParams.get("session_id");
		if (
			url.pathname === "/sprout" &&
			typeof sessionId === "string" &&
			sessionId.trim()
		) {
			setWidgetState("EXPANDED");
			return;
		}

		setWidgetState("WIDGET");
	}, [clearPendingMessage, setWidgetState, token, widgetState]);

	return (
		<>
			<AnimatePresence>
				{widgetState === "EXPANDED" && (
					<motion.div
						data-testid="global-ai-widget-overlay"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={MINIMAL_FADE}
						// 遮罩只改透明度，不用 filter（页面层同时略缩，§7.4 wait）。
						style={{
							position: "fixed",
							inset: 0,
							zIndex: 9998,
							backgroundColor: "var(--color-overlay)",
							pointerEvents: "none",
						}}
					/>
				)}
			</AnimatePresence>

			<AnimatePresence>
				{widgetState !== "HIDDEN" && token && (
					<motion.div
						data-testid="global-ai-widget-shell"
						className="student-ai-shell"
						data-widget-state={widgetState}
						initial={reveal.pose({ opacity: 0, y: 24 })}
						animate={{ opacity: 1, y: 0 }}
						exit={{
							...reveal.pose({ opacity: 0, y: 24 }),
							transition: reveal.exit,
						}}
						transition={reveal.enter}
						style={{
							position: "fixed",
							inset: 0,
							pointerEvents: "none",
							zIndex: 99999,
							display: "flex",
							justifyContent: shouldDockToBottomRight ? "flex-end" : "center",
							alignItems: shouldDockToBottomRight ? "flex-end" : "center",
							padding:
								widgetState === "WIDGET"
									? "var(--space-40)"
									: isDockedExpanded
										? "var(--space-24)"
										: "0",
						}}
					>
						<div
							data-testid="global-ai-widget-frame"
							data-expanded-layout={isDockedExpanded ? "docked" : "centered"}
							style={{
								pointerEvents: "auto",
								transform:
									widgetState === "CENTER_INPUT"
										? `translateY(${CENTER_INPUT_OFFSET})`
										: "translateY(0)",
								transition:
									tier === "minimal"
										? "none"
										: "transform var(--duration-route) var(--ease-editorial)",
							}}
						>
							{/* 升起只动这一层：外层的 CSS transition 会盖过合成线程上的动画。 */}
							<div ref={morphRef} data-testid="global-ai-widget-morph">
								<AiGreetingInput expandedLayout={expandedLayout} />
							</div>
						</div>
					</motion.div>
				)}
			</AnimatePresence>
		</>
	);
}
