import type { Page } from "@playwright/test";

/**
 * 让用例不碰真实后端：没有单独 mock 的 /api 请求一律返回 404。
 *
 * 必须在其它 page.route 之前调用。Playwright 后注册的路由优先，
 * 所以用例自己的 mock 会盖过这里的兜底。若不兜底，像 /api/model-config
 * 这类全局加载的接口会带着假 token 打到真实后端，拿到 401 后触发登出，
 * 页面被重定向到登录页。
 */
export async function isolateApi(page: Page) {
	await page.route("**/api/**", (route) => {
		const { pathname } = new URL(route.request().url());
		if (!pathname.startsWith("/api/")) return route.continue();
		return route.fulfill({
			status: 404,
			contentType: "application/json",
			body: JSON.stringify({ detail: `e2e 未 mock 的接口：${pathname}` }),
		});
	});
}
