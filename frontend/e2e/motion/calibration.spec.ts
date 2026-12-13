import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import {
	cdp,
	installPerfProbe,
	readProbe,
	recordMotion,
	resetProbe,
	trackLayers,
} from "../support/motion";
import { settleTime } from "../support/motionAnalysis";

/**
 * 工具校准（验收 CAL-1～5）。不通过时，所有运动与性能指标结果无效。
 * 用 Web Animations 驱动一段已知的线性动画：0→300px，300ms。
 */
const PAGE = `<!doctype html><html><body style="margin:0">
<div id="box" style="position:absolute;left:0;top:100px;width:100px;height:100px;background:#ccc"></div>
</body></html>`;

const URL = "http://calibration.test/";

async function open(page: Page) {
	await page.route(URL, (route) =>
		route.fulfill({ contentType: "text/html", body: PAGE }),
	);
	await page.goto(URL);
}

test.describe("CAL tool calibration", () => {
	test("CAL-1/2 position within 1px, start/end within one frame", async ({
		page,
	}) => {
		await open(page);
		let animStart = 0;
		const { samples } = await recordMotion(page, "#box", {
			durationMs: 600,
			during: async () => {
				animStart = await page.evaluate(async () => {
					const el = document.getElementById("box") as HTMLElement;
					const a = el.animate(
						[
							{ transform: "translateX(0px)" },
							{ transform: "translateX(300px)" },
						],
						{
							duration: 300,
							easing: "linear",
							fill: "forwards",
						},
					);
					await a.ready;
					return a.startTime as number;
				});
			},
		});
		const present = samples.filter((s) => s.present);
		let maxError = 0;
		for (const s of present) {
			const progress = Math.min(1, Math.max(0, (s.t - animStart) / 300));
			const expected = 50 + 300 * progress;
			if (s.t > animStart + 2 && s.t < animStart + 298) {
				maxError = Math.max(maxError, Math.abs(s.cx - expected));
			}
		}
		console.log(`CAL-1 max position error ${maxError.toFixed(3)}px`);
		expect(maxError).toBeLessThanOrEqual(1);
		const settled = settleTime(samples, animStart);
		expect(Math.abs(settled - 300)).toBeLessThanOrEqual(16.7 + 1);
	});

	test("CAL-3 long-frame probe reports exactly one injected 80ms task", async ({
		page,
	}) => {
		await installPerfProbe(page);
		await open(page);
		await page.waitForTimeout(300);
		await resetProbe(page);
		// 通过定时器排一个真正的任务（CDP 直接执行的脚本不算页面任务）
		await page.evaluate(() => {
			setTimeout(() => {
				const end = performance.now() + 80;
				while (performance.now() < end) {
					/* busy */
				}
			}, 0);
		});
		await page.waitForTimeout(300);
		const probe = await readProbe(page);
		expect(probe.longTasks.filter((d) => d > 50)).toHaveLength(1);
	});

	test("CAL-4 rAF counter: 0 when idle, 10 for a 10-frame loop", async ({
		page,
	}) => {
		await installPerfProbe(page);
		await open(page);
		await page.waitForTimeout(300);
		await resetProbe(page);
		await page.waitForTimeout(1000);
		expect((await readProbe(page)).rafCalls).toBe(0);
		await page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					let n = 0;
					const loop = () => {
						n += 1;
						if (n < 10) requestAnimationFrame(loop);
						else resolve();
					};
					requestAnimationFrame(loop);
				}),
		);
		expect((await readProbe(page)).rafCalls).toBe(10);
	});

	test("CAL-5 layer counter sees will-change promotion", async ({ page }) => {
		await open(page);
		const session = await cdp(page);
		const layers = await trackLayers(session);
		const before = await layers.count(page);
		await page.evaluate(() => {
			(document.getElementById("box") as HTMLElement).style.willChange =
				"transform";
		});
		await page.waitForTimeout(100);
		const after = await layers.count(page);
		expect(before).toBeGreaterThan(0);
		expect(after - before).toBe(1);
	});
});
