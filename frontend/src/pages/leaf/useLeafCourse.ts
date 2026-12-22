import {
	startTransition,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { fetchLeafCourse } from "../../api/leaf";
import { shareEqual } from "../../lib/data/shareEqual";
import type { LeafCourseResponse } from "../../types/leaf";
import { onLeafDataChanged } from "./leafDataEvents";

type LeafPageStatus = "idle" | "loading" | "ready" | "error";

export type LeafReload = (options?: {
	background?: boolean;
}) => Promise<LeafCourseResponse | null>;

/**
 * 同一时刻只读一次。读到一半又要求读，就等这次回来后再读一遍，所有等待的人都拿最后一次的
 * 结果：先发出的旧快照不会盖住新内容。
 */
function latestReader<T>(read: () => Promise<T>): () => Promise<T> {
	let requested = 0;
	let running: Promise<T> | null = null;
	const settle = async (): Promise<T> => {
		for (;;) {
			const seen = requested;
			try {
				const value = await read();
				if (seen !== requested) continue;
				running = null;
				return value;
			} catch (error) {
				if (seen !== requested) continue;
				running = null;
				throw error;
			}
		}
	};
	return () => {
		requested += 1;
		running ??= settle();
		return running;
	};
}

/** 读一门课，并在对话里生成了它的大纲时自动重读。换课或换账号要换 key 重建。 */
export function useLeafCourse(token: string, courseNodeId: string) {
	const [status, setStatus] = useState<LeafPageStatus>("idle");
	const [response, setResponse] = useState<LeafCourseResponse | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const mounted = useRef(false);
	const ready = useRef(false);
	const read = useMemo(
		() => latestReader(() => fetchLeafCourse(token, courseNodeId)),
		[courseNodeId, token],
	);
	const load = useCallback<LeafReload>(
		async (options) => {
			if (!options?.background || !ready.current) {
				ready.current = false;
				setStatus("loading");
				setErrorMessage(null);
			}
			try {
				const next = await read();
				if (!mounted.current) return null;
				ready.current = true;
				// 刷新不紧急：结构共享让没变的小节保持引用（memo 生效），
				// transition 让渲染可中断，不挤占动画帧（PF-3）。
				const show = () => {
					setResponse((prev) => (prev ? shareEqual(prev, next) : next));
					setStatus("ready");
				};
				if (options?.background) startTransition(show);
				else show();
				return next;
			} catch (error) {
				// 已经有内容时刷新失败，留着现有的。
				if (!mounted.current || ready.current) return null;
				setErrorMessage(
					error instanceof Error ? error.message : "课程加载失败",
				);
				setStatus("error");
				return null;
			}
		},
		[read],
	);
	useEffect(() => {
		mounted.current = true;
		// 首次读取前就开始听：加载途中生成的大纲也不会漏掉。
		const unsubscribe = onLeafDataChanged(
			courseNodeId,
			() => void load({ background: true }),
		);
		void load();
		return () => {
			unsubscribe();
			mounted.current = false;
		};
	}, [courseNodeId, load]);
	return { status, response, errorMessage, load };
}
