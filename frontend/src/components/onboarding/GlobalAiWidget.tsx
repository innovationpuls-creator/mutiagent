import { AnimatePresence, motion } from "framer-motion";
import {
	type MutableRefObject,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { useAiWidget, type WidgetState } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import {
	INSTANT,
	useMorphRise,
	useMotionTier,
	useVerb,
} from "../../lib/motion";
import {
	pageMascotVisibility,
	useVisiblePageMascot,
	visiblePageMascot,
} from "../../lib/pageMascot";
import { AiGreetingInput } from "./AiGreetingInput";

const CENTER_INPUT_OFFSET =
	"min(25vh, calc(var(--space-120) + var(--space-96)))";
const SHELL = '[data-testid="global-ai-widget-shell"]';
const OVERLAY = '[data-testid="global-ai-widget-overlay"]';
type ExpandedLayout = "centered" | "docked";

function getExpandedLayout(): ExpandedLayout {
	if (typeof window === "undefined") {
		return "centered";
	}
	return window.location.pathname === "/sprout" ? "docked" : "centered";
}

function focusEntry(entry: HTMLElement | null | undefined): boolean {
	if (!entry?.isConnected || entry.closest("[inert]")) return false;
	entry.focus({ preventScroll: true });
	return entry.ownerDocument.activeElement === entry;
}

function isVisibleTrigger(trigger: HTMLElement): boolean {
	if (pageMascotVisibility(trigger) === false) return false;
	if (trigger.checkVisibility?.({ opacityProperty: true }) === false)
		return false;
	if (getComputedStyle(trigger).visibility !== "visible") return false;
	const { width, height, top, bottom, left, right } =
		trigger.getBoundingClientRect();
	return (
		width > 0 &&
		height > 0 &&
		top < window.innerHeight &&
		bottom > 0 &&
		left < window.innerWidth &&
		right > 0
	);
}

/**
 * 页面角色在视口里时，右下角的角色让位（每屏一个角色，文档 16）。只在收起态让位；
 * 隐藏让位后的右下角角色，释放它的玻璃和动画合成层。
 */
function useYieldToPage(
	widgetState: WidgetState,
	trigger: MutableRefObject<HTMLElement | null>,
) {
	const frameRef = useRef<HTMLDivElement>(null);
	const pageMascot = useVisiblePageMascot();
	const previous = useRef(widgetState);
	const stayed = previous.current === widgetState;
	const yielded = widgetState === "WIDGET" && pageMascot !== null;
	const opening = !stayed && widgetState === "EXPANDED";
	// 提交更新前保留焦点：对话挂载会聚焦输入框，让位也可能使原按钮失焦。
	const active =
		(opening || yielded) && typeof document !== "undefined"
			? document.activeElement
			: null;
	useLayoutEffect(() => {
		const wasExpanded = previous.current === "EXPANDED";
		previous.current = widgetState;
		if (opening) {
			trigger.current =
				active instanceof HTMLElement && active !== document.body
					? active
					: null;
		}
		if (wasExpanded && widgetState !== "EXPANDED") {
			const source = trigger.current;
			trigger.current = null;
			// 收起动画途中学生已经移到页面里别的控件上：不把焦点抢回来。
			const now = document.activeElement;
			if (
				now !== null &&
				now !== document.body &&
				now !== source &&
				!frameRef.current?.contains(now)
			)
				return;
			if (source?.isConnected && isVisibleTrigger(source) && focusEntry(source))
				return;
			if (!focusEntry(pageMascot) && !yielded && widgetState !== "HIDDEN") {
				focusEntry(
					frameRef.current?.querySelector<HTMLElement>(".widget-shell"),
				);
			}
		} else if (yielded && frameRef.current?.contains(active)) {
			focusEntry(pageMascot);
		}
	}, [active, opening, pageMascot, trigger, widgetState, yielded]);
	return { yielded, frameRef };
}

function getCurrentUrl(): URL | null {
	if (typeof window === "undefined") {
		return null;
	}

	return new URL(window.location.href);
}

export function GlobalAiWidget() {
	const { widgetState, setWidgetState, clearPendingMessage, registerCollapse } =
		useAiWidget();
	const { token, user } = useAuth();
	const tier = useMotionTier();
	const reveal = useVerb("reveal");
	// 对话由 AI 角色长成、收起时缩回 AI 角色（容器变形，M6）。
	const morphRef = useRef<HTMLDivElement>(null);
	/** 打开对话的控件：收起时焦点还给它。 */
	const trigger = useRef<HTMLElement | null>(null);
	useMorphRise(morphRef, widgetState, "EXPANDED", {
		contentSelector: ".session-panel",
		// 两层都是 AnimatePresence 的直接子元素，不能挂 ref（framer 会读 props.ref 报警告），按标识找。
		ghostHost: () => document.querySelector(SHELL),
		backdrop: () => document.querySelector(OVERLAY),
		registerCollapse,
		origin: visiblePageMascot,
		returnFocus: () => trigger.current,
	});
	const { yielded, frameRef } = useYieldToPage(widgetState, trigger);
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
						// 明暗由 useMorphRise 跟着变形进度控制（收起时已经暗到 0），这里不再自己淡入淡出，
						// 否则两套动画抢同一个不透明度，开头会闪一下、收起后又亮回来再淡掉。
						initial={false}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0, transition: INSTANT }}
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
							ref={frameRef}
							data-testid="global-ai-widget-frame"
							data-expanded-layout={isDockedExpanded ? "docked" : "centered"}
							data-yield={yielded ? "page-mascot" : undefined}
							hidden={yielded}
							style={{
								pointerEvents: yielded ? "none" : "auto",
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
							<div
								ref={morphRef}
								data-testid="global-ai-widget-morph"
								data-travel-chrome="ai"
							>
								{/* 换账号时整个对话重建，不带上一个人的内容 */}
								<AiGreetingInput key={user?.uid} />
							</div>
						</div>
					</motion.div>
				)}
			</AnimatePresence>
		</>
	);
}
