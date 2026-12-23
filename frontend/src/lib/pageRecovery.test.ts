import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	reloadOnce,
	reloadWhenReachable,
	watchFailedFiles,
} from "./pageRecovery";
import { presenceStore } from "./presence";
import { holdUnsentContent } from "./unsentMessage";

const reload = vi.fn();
const live = () => new AbortController().signal;
/** 服务器当前发布的版本。 */
const publish = (version: string) =>
	vi.stubGlobal(
		"fetch",
		vi.fn(
			async () =>
				new Response(
					`<script type="module" src="/assets/index-${version}.js"></script>`,
				),
		),
	);

beforeEach(() => {
	reload.mockReset();
	window.sessionStorage.clear();
	publish("a");
	vi.stubGlobal("location", { pathname: "/branch", reload });
});
afterEach(() => {
	document.body.replaceChildren();
	presenceStore.reset();
	vi.unstubAllGlobals();
});

describe("reloadOnce", () => {
	it("同一版本的同一页只刷新一次；发布新版本后可以再刷新一次", async () => {
		expect(await reloadOnce(live())).toBe(true);
		expect(await reloadOnce(live())).toBe(false);
		publish("b");
		expect(await reloadOnce(live())).toBe(true);
		// 两台服务器版本不一致时来回切换，也不会没完没了。
		publish("a");
		expect(await reloadOnce(live())).toBe(false);
		expect(reload).toHaveBeenCalledTimes(2);
	});

	it.each([
		["连不上", () => Promise.reject(new TypeError("Failed to fetch"))],
		["服务器报错", async () => new Response("", { status: 502 })],
		["返回的不是本站页面", async () => new Response("<p>请先登录网络</p>")],
	])("%s：不刷新", async (_name, answer) => {
		vi.stubGlobal("fetch", vi.fn(answer));
		expect(await reloadOnce(live())).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});

	it("存储不可用、记不下刷新过没有：不自动刷新", async () => {
		vi.stubGlobal("sessionStorage", {
			getItem: () => {
				throw new Error("denied");
			},
		});
		expect(await reloadOnce(live())).toBe(false);
	});

	it("没取到的文件在网络恢复时、刷新前绕过缓存重取", async () => {
		const stop = watchFailedFiles();
		const link = document.createElement("link");
		link.href = "/assets/CanopyPage.js";
		document.body.append(link);
		const refetched = () =>
			vi
				.mocked(fetch)
				.mock.calls.filter(([, init]) => init?.cache === "reload")
				.map(([url]) => url);
		link.dispatchEvent(new Event("error"));
		vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
		window.dispatchEvent(new Event("online"));
		await vi.waitFor(() => expect(refetched()).toEqual([link.href]));
		// 上次没成功，刷新前再取一次；取到以后不再重复。
		expect(await reloadOnce(live())).toBe(true);
		expect(refetched()).toEqual([link.href, link.href]);
		window.dispatchEvent(new Event("online"));
		expect(refetched()).toHaveLength(2);
		stop();
	});

	it("有没发出的文字、AI 正在工作、或已去别的页面：不刷新", async () => {
		const input = document.createElement("textarea");
		input.value = "写到一半";
		document.body.append(input);
		expect(await reloadOnce(live())).toBe(false);
		input.value = "";
		presenceStore.setMood("chat", "working");
		expect(await reloadOnce(live())).toBe(false);
		presenceStore.setMood("chat", null);
		expect(await reloadOnce(AbortSignal.abort())).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});

	it("页面上看不到、但对话框登记了未发内容：不刷新；取消登记后可以刷新", async () => {
		const release = holdUnsentContent();
		expect(await reloadOnce(live())).toBe(false);
		expect(reload).not.toHaveBeenCalled();
		release();
		expect(await reloadOnce(live())).toBe(true);
	});

	it("重取文件一直没有响应：到时间就放弃，自动刷新停下，点按钮照常刷新", async () => {
		const stop = watchFailedFiles();
		const link = document.createElement("link");
		link.href = "/assets/HangingPage.js";
		document.body.append(link);
		link.dispatchEvent(new Event("error"));
		const page = vi.mocked(fetch).getMockImplementation();
		vi.mocked(fetch).mockImplementation((url, init) =>
			init?.cache === "reload"
				? new Promise((_, reject) => {
						init.signal?.addEventListener("abort", () =>
							reject(new DOMException("aborted", "AbortError")),
						);
					})
				: (page?.(url, init) ?? Promise.reject()),
		);
		vi.useFakeTimers();
		try {
			const automatic = vi.fn();
			void reloadOnce(live()).then(automatic);
			await vi.advanceTimersByTimeAsync(20_000);
			expect(automatic).toHaveBeenCalledWith(false);
			expect(reload).not.toHaveBeenCalled();

			const clicked = vi.fn();
			void reloadWhenReachable().then(clicked);
			await vi.advanceTimersByTimeAsync(20_000);
			expect(clicked).toHaveBeenCalledWith(true);
			expect(reload).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
			stop();
		}
	});
});
