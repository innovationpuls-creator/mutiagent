import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
} from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import {
	actionStore,
	branchPathAdapter,
	branchPathKey,
	createFrameChannel,
} from "../../lib/ai-action";
import {
	makeConfig,
	renderWithModels,
	seedAuth,
	stubFetch,
} from "../../test/modelConfigHarness";
import { PathStart } from "./PathStart";

const api = vi.hoisted(() => ({
	fetchProfileDashboard: vi.fn(),
	fetchPendingDraft: vi.fn(),
}));
vi.mock("../../api/profile", () => ({
	fetchProfileDashboard: api.fetchProfileDashboard,
}));
vi.mock("../../api/studentState", () => ({
	fetchPendingDraft: api.fetchPendingDraft,
}));

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function Probe() {
	const { pendingMessage, pendingSession, widgetState } = useAiWidget();
	const { pathname, search } = useLocation();
	return (
		<pre data-testid="probe">
			{JSON.stringify({
				pendingMessage,
				pendingSession,
				widgetState,
				at: pathname + search,
			})}
		</pre>
	);
}

const probe = () => screen.getByTestId("probe").textContent ?? "";

function setup(
	options: { configured?: boolean; profile?: boolean; draft?: object | null },
	route = "/branch",
) {
	seedAuth();
	api.fetchProfileDashboard.mockResolvedValue({
		hasCompleteProfile: options.profile ?? true,
	});
	api.fetchPendingDraft.mockResolvedValue(options.draft ?? null);
	const config = makeConfig(
		options.configured === false
			? {
					providers: [],
					preferences: {
						...makeConfig().preferences,
						default_model_ref: null,
					},
				}
			: {},
	);
	stubFetch({ "GET /api/model-config": config });
	renderWithModels(
		<>
			<PathStart title="还没有课程" />
			<Probe />
		</>,
		route,
	);
}

it("画像完成：直接发出生成学习路径的请求", async () => {
	setup({});
	fireEvent.click(await screen.findByRole("button", { name: "生成学习路径" }));
	expect(probe()).toContain("帮我生成学习路径，先给我一份课程草案");
});

it("没配置模型：先去配置，并带上返回地址", async () => {
	setup({ configured: false });
	fireEvent.click(await screen.findByRole("button", { name: "先配置模型" }));
	expect(probe()).toContain("/settings/models?return=%2Fbranch");
});

it("有未完成草案：打开原来的会话", async () => {
	setup({
		draft: {
			sessionId: "s-9",
			status: "draft",
			gradeName: "大一",
			courseTitles: ["中国古代史"],
		},
	});
	fireEvent.click(
		await screen.findByRole("button", { name: "继续确认课程草案" }),
	);
	expect(probe()).toContain("s-9");
});

it("画像没完成：先完善画像", async () => {
	setup({ profile: false });
	fireEvent.click(await screen.findByRole("button", { name: "完善学习画像" }));
	expect(probe()).toContain("EXPANDED");
});

it("测验页不显示对话，先回到学习路径页", async () => {
	setup({}, "/forest");
	fireEvent.click(await screen.findByRole("button", { name: "生成学习路径" }));
	await waitFor(() => expect(probe()).toContain('"at":"/branch"'));
});

it("对话里正在规划：显示进度，不再请学生确认；规划结束后重读草案", async () => {
	setup({
		draft: {
			sessionId: "s-9",
			status: "draft",
			gradeName: "大一",
			courseTitles: ["中国古代史"],
		},
	});
	await screen.findByRole("button", { name: "继续确认课程草案" });
	const key = branchPathKey("uid-student");
	const channel = createFrameChannel();
	act(() => {
		actionStore.start(key, branchPathAdapter, { channel }, "anchor");
	});
	expect(await screen.findByText("正在规划课程")).toBeTruthy();
	expect(screen.queryByRole("button", { name: "继续确认课程草案" })).toBeNull();
	const reads = api.fetchPendingDraft.mock.calls.length;
	act(() => channel.end());
	await screen.findByRole("button", { name: "继续确认课程草案" });
	expect(api.fetchPendingDraft.mock.calls.length).toBeGreaterThan(reads);
});
