import type { Locator, Page } from "@playwright/test";

/** 提交控件：滑块按钮（读屏名“提交测验”）。 */
export function submitThumb(page: Page): Locator {
	return page.getByRole("button", { name: "提交测验", exact: true });
}

/**
 * 像人一样把滑块拖到右端松手（docs/ui-design/12 §11.1）。
 * 分多步移动，确保经过 pointermove 而不是一次跳到终点。
 */
export async function slideToSubmit(page: Page): Promise<void> {
	const thumb = submitThumb(page);
	await thumb.scrollIntoViewIfNeeded();
	const track = thumb.locator("xpath=..");
	const t = await thumb.boundingBox();
	const r = await track.boundingBox();
	if (!t || !r) throw new Error("找不到提交滑块");
	const y = t.y + t.height / 2;
	await page.mouse.move(t.x + t.width / 2, y);
	await page.mouse.down();
	await page.mouse.move(r.x + r.width - t.width / 2, y, { steps: 12 });
	await page.mouse.up();
}
