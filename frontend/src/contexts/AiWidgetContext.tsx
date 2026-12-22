import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useRef,
	useState,
} from "react";
import type { CollapseAnimator } from "../lib/motion/useMorphRise";

export type WidgetState =
	| "HIDDEN"
	| "CENTER_INPUT"
	| "PROCESSING"
	| "EXPANDED"
	| "WIDGET";

export interface PendingWidgetMessage {
	id: number;
	text: string;
	mode: "auto_send" | "draft";
}

/** 要在对话框里打开的已有会话（例如继续确认课程草案）。 */
export interface PendingWidgetSession {
	id: number;
	sessionId: string;
}

interface AiWidgetContextType {
	widgetState: WidgetState;
	setWidgetState: (state: WidgetState) => void;
	pendingMessage: PendingWidgetMessage | null;
	openWithMessage: (text: string) => void;
	openWithDraft: (text: string) => void;
	clearPendingMessage: () => void;
	pendingSession: PendingWidgetSession | null;
	openSession: (sessionId: string) => void;
	clearPendingSession: () => void;
	/**
	 * 登记收起动画：对话框要先缩回 AI 角色，再真正切换状态（否则面板当场消失）。
	 * 动画结束时调用 commit（收起途中又要打开时它返回 false）；返回注销函数。
	 */
	registerCollapse: (animate: CollapseAnimator) => () => void;
}

const AiWidgetContext = createContext<AiWidgetContextType | undefined>(
	undefined,
);
const WIDGET_STATE_STORAGE_KEY = "mutiagent-ai-widget-state";

function loadInitialWidgetState(): WidgetState {
	if (typeof window === "undefined") {
		return "HIDDEN";
	}

	try {
		return window.sessionStorage.getItem(WIDGET_STATE_STORAGE_KEY) === "WIDGET"
			? "WIDGET"
			: "HIDDEN";
	} catch {
		return "HIDDEN";
	}
}

function persistWidgetState(state: WidgetState): void {
	if (typeof window === "undefined") {
		return;
	}

	try {
		if (state === "WIDGET") {
			window.sessionStorage.setItem(WIDGET_STATE_STORAGE_KEY, "WIDGET");
			return;
		}

		if (state === "HIDDEN") {
			window.sessionStorage.removeItem(WIDGET_STATE_STORAGE_KEY);
		}
	} catch {
		/* sessionStorage can be unavailable in restricted browser contexts */
	}
}

export function AiWidgetProvider({ children }: { children: ReactNode }) {
	const [widgetState, setWidgetStateValue] = useState<WidgetState>(
		loadInitialWidgetState,
	);
	const [pendingMessage, setPendingMessage] =
		useState<PendingWidgetMessage | null>(null);
	const [pendingSession, setPendingSession] =
		useState<PendingWidgetSession | null>(null);
	const pendingMessageIdRef = useRef(0);
	const currentRef = useRef(widgetState);
	currentRef.current = widgetState;
	const collapseRef = useRef<CollapseAnimator | null>(null);
	/** 正在收起时又要切到别的状态：以最后一次为准，动画播完一起生效。 */
	const collapsingTo = useRef<WidgetState | null>(null);

	const applyState = useCallback((state: WidgetState) => {
		persistWidgetState(state);
		currentRef.current = state;
		setWidgetStateValue(state);
	}, []);

	const setWidgetState = useCallback(
		(state: WidgetState) => {
			const animateCollapse = collapseRef.current;
			if (collapsingTo.current !== null) {
				// 收起途中又来了新的状态：记下最后一次，动画播完后一起生效。
				collapsingTo.current = state;
				return;
			}
			if (
				currentRef.current !== "EXPANDED" ||
				state === "EXPANDED" ||
				!animateCollapse
			) {
				applyState(state);
				return;
			}
			collapsingTo.current = state;
			animateCollapse(() => {
				const next = collapsingTo.current ?? state;
				collapsingTo.current = null;
				applyState(next);
				return next !== "EXPANDED";
			});
		},
		[applyState],
	);

	const registerCollapse = useCallback((animate: CollapseAnimator) => {
		collapseRef.current = animate;
		return () => {
			if (collapseRef.current === animate) collapseRef.current = null;
		};
	}, []);

	const openWithMessage = useCallback(
		(text: string) => {
			pendingMessageIdRef.current += 1;
			setPendingMessage({
				id: pendingMessageIdRef.current,
				text,
				mode: "auto_send",
			});
			setWidgetState("EXPANDED");
		},
		[setWidgetState],
	);

	const openWithDraft = useCallback(
		(text: string) => {
			pendingMessageIdRef.current += 1;
			setPendingMessage({
				id: pendingMessageIdRef.current,
				text,
				mode: "draft",
			});
			setWidgetState("EXPANDED");
		},
		[setWidgetState],
	);

	const openSession = useCallback(
		(sessionId: string) => {
			pendingMessageIdRef.current += 1;
			setPendingSession({ id: pendingMessageIdRef.current, sessionId });
			setWidgetState("EXPANDED");
		},
		[setWidgetState],
	);

	const clearPendingSession = useCallback(() => {
		setPendingSession(null);
	}, []);

	const clearPendingMessage = useCallback(() => {
		setPendingMessage(null);
	}, []);

	return (
		<AiWidgetContext.Provider
			value={{
				widgetState,
				setWidgetState,
				pendingMessage,
				openWithMessage,
				openWithDraft,
				clearPendingMessage,
				pendingSession,
				openSession,
				clearPendingSession,
				registerCollapse,
			}}
		>
			{children}
		</AiWidgetContext.Provider>
	);
}

export function useAiWidget() {
	const context = useContext(AiWidgetContext);
	if (context === undefined) {
		throw new Error("useAiWidget must be used within an AiWidgetProvider");
	}
	return context;
}
