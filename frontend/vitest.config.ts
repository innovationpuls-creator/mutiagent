import { defineConfig } from "vitest/config";

/** 框架四层（docs/ui-design/13 AR-4）：按目录各自达到行 ≥ 90%、分支 ≥ 85%。 */
const FRAMEWORK = ["sse", "ai-action", "presence", "motion"];

export default defineConfig({
	test: {
		environment: "jsdom",
		setupFiles: ["./src/test/setup.ts"],
		include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
		coverage: {
			include: FRAMEWORK.map((dir) => `src/lib/${dir}/**`),
			exclude: ["**/*.test.*", "**/index.ts", "**/__arch__/**"],
			reporter: ["text-summary", "text"],
			thresholds: Object.fromEntries(
				FRAMEWORK.map((dir) => [
					`src/lib/${dir}/**`,
					{ lines: 90, branches: 85 },
				]),
			),
		},
	},
});
