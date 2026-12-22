import { expect, type Page, test } from "@playwright/test";
import { installStudentMocks, leafPayload } from "./support/studentFixtures";
import { horizontalOverflow } from "./support/visual";

/** 新用户主链路：没配模型、还没有路径、只在培养方案里的课、无教材课。 */
const json = (page: Page, url: string, body: unknown, status = 200) =>
	page.route(url, (route) =>
		route.fulfill({
			status,
			contentType: "application/json",
			body: JSON.stringify(body),
		}),
	);

const modelConfig = (ready: boolean) => ({
	providers: ready
		? [
				{
					provider_id: "openai",
					display_name: "OpenAI",
					is_builtin: true,
					protocol: "",
					base_url: "",
					headers: {},
					auth_type: "api_key",
					has_secret: true,
					secret_mask: "****",
					oauth_status: null,
					oauth_expires_at: null,
					oauth_account_label: null,
					enabled: true,
					updated_at: "2026-06-06T00:00:00Z",
				},
			]
		: [],
	custom_models: [],
	preferences: {
		config_mode: "simple",
		default_model_ref: ready ? { provider_id: "openai", model_id: "m" } : null,
		default_vision_model_ref: null,
		default_thinking_level: "medium",
		runtime_options: {},
		slot_bindings: {},
		updated_at: null,
	},
});

const year = (courses: unknown[]) => ({
	updated_at: null,
	years: {
		year_1: {
			grade_id: "year_1",
			grade_name: "大一",
			has_courses: courses.length > 0,
			has_outline_content: false,
			is_clickable: true,
			current_course_id: null,
			courses,
		},
	},
});

const course = (id: string, name: string, extra: object) => ({
	course_node_id: id,
	course_or_chapter_theme: name,
	course_goal: "能说明主要概念并完成练习",
	status: "current",
	has_outline: false,
	...extra,
});

for (const width of [1440, 375]) {
	test.describe(`${width}px`, () => {
		test.use({ viewport: { width, height: width === 375 ? 812 : 900 } });

		test("没配置模型时主按钮先去配置，并带上返回地址", async ({ page }) => {
			await installStudentMocks(page);
			await json(page, "**/api/model-config", modelConfig(false));
			await page.goto("/sprout");
			await page.getByRole("button", { name: "先配置模型" }).click();
			await expect(page).toHaveURL(/\/settings\/models\?return=%2Fsprout/);
			expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
		});

		test("路径页加载失败可以重试，没有路径时给出生成入口", async ({ page }) => {
			await installStudentMocks(page);
			await json(page, "**/api/model-config", modelConfig(true));
			await json(page, "**/api/branch/overview", { detail: "服务器错误" }, 500);
			await page.goto("/branch");
			const retry = page.getByRole("button", { name: "重新加载" });
			await expect(retry).toBeVisible();
			await json(page, "**/api/branch/overview", year([]));
			await retry.click();
			await expect(
				page.getByRole("button", { name: "生成学习路径" }),
			).toBeVisible();
			expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
		});

		test("培养方案课程不能直接学，无教材课注明来源", async ({ page }) => {
			await installStudentMocks(page);
			await json(page, "**/api/model-config", modelConfig(true));
			await json(
				page,
				"**/api/branch/overview",
				year([course("a", "中国古代史", { source_mode: "general" })]),
			);
			await json(page, "**/api/student/matched-program", {
				courses: [
					course("p", "大学英语", {
						status: "locked",
						time_arrangement: { semester_scope: "1", duration: "16 周" },
					}),
				],
			});
			await page.goto("/branch");
			await expect(page.getByText("AI 编写，未引用教材")).toBeVisible();
			await page.getByRole("button", { name: /大学英语/ }).click();
			await expect(
				page.getByRole("button", { name: "加入学习路径" }),
			).toBeVisible();
			await expect(page.getByRole("button", { name: "进入学习" })).toHaveCount(
				0,
			);
		});

		test("叶茂不能生成大纲时说明原因", async ({ page }) => {
			await installStudentMocks(page);
			const base = leafPayload("p");
			await json(page, "**/api/leaf/courses/*", {
				...base,
				course: { ...base.course, has_outline: false },
				outline: null,
				sections: [],
				section_composed_markdowns: {},
				can_generate: false,
				first_generatable_chapter_id: null,
				generation_blocked_reason: "这门课还没有排进你的学习路径。",
			});
			await page.goto("/leaf/p");
			await expect(
				page.getByText("这门课还没有排进你的学习路径。"),
			).toBeVisible();
			await expect(
				page.getByRole("button", { name: "生成课程大纲" }),
			).toHaveCount(0);
		});
	});
}
