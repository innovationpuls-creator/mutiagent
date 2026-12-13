import { defineConfig, devices } from "@playwright/test";

/**
 * 动效与性能验收（docs/ui-design/13-动效与AI动作框架验收标准.md）。
 * 用生产构建（vite preview）测量，所有 /api 由用例 mock，串行运行以减少测量噪声。
 */
export default defineConfig({
	testDir: "./e2e/motion",
	timeout: 120_000,
	workers: 1,
	fullyParallel: false,
	reporter: [["list"]],
	webServer: {
		command:
			"npm run build && npx vite preview --host 127.0.0.1 --port 4174 --strictPort",
		url: "http://127.0.0.1:4174",
		reuseExistingServer: !process.env.CI,
		timeout: 240_000,
	},
	use: {
		baseURL: "http://127.0.0.1:4174",
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "desktop",
			use: {
				...devices["Desktop Chrome"],
				viewport: { width: 1280, height: 800 },
			},
		},
	],
});
