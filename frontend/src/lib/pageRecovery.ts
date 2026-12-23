/**
 * 页面代码取不到时怎么恢复。
 *
 * 浏览器会记住取失败的模块：Chromium 和 WebKit 里同一个地址再 import 多少次都直接失败，
 * 连上网也一样；网站发布新版本后旧文件也已经不在。所以只有整页刷新才可靠。
 * 刷新前先确认连得上服务器，断网时刷新只会换来浏览器自己的错误页。
 * WebKit 连整页刷新也会沿用预加载失败的结果，要先绕过缓存把这些文件重取一遍。
 */
import { presenceStore } from "./presence";
import { hasUnsentContent } from "./unsentMessage";

const RELOADED_KEY = "onetree-page-reloads";
const CHECK_TIMEOUT_MS = 5000;
/** 所有文件合计。 */
const REFETCH_TIMEOUT_MS = 8000;
const TYPED_INPUT =
	"textarea, input[type='text'], input:not([type]), [contenteditable='true']";

/** 这次打开以来没取到的脚本和样式。 */
const failedFiles = new Set<string>();

/** 重取没取到的文件；网络半通、到时间还没取完时放弃，返回 false。 */
async function refetchFailedFiles(): Promise<boolean> {
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), REFETCH_TIMEOUT_MS);
	const { signal } = controller;
	await Promise.all(
		[...failedFiles].map(async (url) => {
			try {
				const response = await fetch(url, { cache: "reload", signal });
				await response.arrayBuffer();
				failedFiles.delete(url);
			} catch {
				// 还是取不到：留着，下次再试。
			}
		}),
	);
	window.clearTimeout(timer);
	return !signal.aborted;
}

/** 记下没取到的文件（只调一次）；网络恢复时先重取，之后不管怎样刷新都能打开。 */
export function watchFailedFiles(): () => void {
	const onError = ({ target }: Event) => {
		if (target instanceof HTMLLinkElement) failedFiles.add(target.href);
	};
	const onOnline = () => void refetchFailedFiles();
	// 资源的 error 事件不冒泡，只能在捕获阶段听。
	window.addEventListener("error", onError, true);
	window.addEventListener("online", onOnline);
	return () => {
		window.removeEventListener("error", onError, true);
		window.removeEventListener("online", onOnline);
	};
}

/** 服务器现在发布的入口脚本；连不上、或返回的不是本站页面时为 null。 */
export async function fetchSiteEntry(): Promise<string | null> {
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
	try {
		const response = await fetch(import.meta.env.BASE_URL, {
			cache: "no-store",
			signal: controller.signal,
		});
		if (!response.ok) return null;
		const page = new DOMParser().parseFromString(
			await response.text(),
			"text/html",
		);
		return (
			page.querySelector("script[type='module'][src]")?.getAttribute("src") ??
			null
		);
	} catch {
		return null;
	} finally {
		window.clearTimeout(timer);
	}
}

/** 同一版本的同一页只自动刷新一次；记不下来（存储不可用）就不自动刷新。 */
function claimReload(mark: string): boolean {
	try {
		const stored: unknown = JSON.parse(
			window.sessionStorage.getItem(RELOADED_KEY) ?? "[]",
		);
		const marks = Array.isArray(stored) ? stored : [];
		if (marks.includes(mark)) return false;
		window.sessionStorage.setItem(
			RELOADED_KEY,
			JSON.stringify([...marks, mark]),
		);
		return true;
	} catch {
		return false;
	}
}

/** 刷新会丢东西：有没发出的文字或图片，或 AI 正在回复、生成。 */
function wouldLoseWork(): boolean {
	const { mood } = presenceStore.getSnapshot();
	if (mood !== "idle" && mood !== "happy") return true;
	if (hasUnsentContent()) return true;
	return [...document.querySelectorAll<HTMLElement>(TYPED_INPUT)].some((el) =>
		el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
			? el.value.trim() !== ""
			: el.textContent?.trim(),
	);
}

/**
 * 页面代码没取到时自动刷新一次，返回是否已经刷新。`signal` 中止（学生已去别的页面）后不再刷新。
 * 测验草稿不受影响：离开测验页要先存到本机，没存好时留在原页。
 */
export async function reloadOnce(signal: AbortSignal): Promise<boolean> {
	if (wouldLoseWork()) return false;
	const entry = await fetchSiteEntry();
	if (!entry) return false;
	if (!(await refetchFailedFiles())) return false;
	if (signal.aborted || wouldLoseWork()) return false;
	if (!claimReload(`${entry} ${window.location.pathname}`)) return false;
	window.location.reload();
	return true;
}

/** 点“重新加载”：连得上才刷新，返回是否连得上。文件重取超时也刷新，交给浏览器再取。 */
export async function reloadWhenReachable(): Promise<boolean> {
	if (!(await fetchSiteEntry())) return false;
	await refetchFailedFiles();
	window.location.reload();
	return true;
}
