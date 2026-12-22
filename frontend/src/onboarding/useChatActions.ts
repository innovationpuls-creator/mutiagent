import { useCallback, useEffect, useRef } from "react";
import type { SessionAgentEvent } from "../api/orchestration";
import {
	type ActionAdapter,
	type ActionFrame,
	actionStore,
	BRANCH_PATH_ANCHOR,
	branchPathAdapter,
	branchPathKey,
	type ChatActionParams,
	createFrameChannel,
	type FrameChannel,
	SPROUT_PROFILE_ANCHOR,
	sproutProfileAdapter,
	sproutProfileKey,
} from "../lib/ai-action";
import { CHAT_AGENTS } from "../lib/chatAgents";

/** 对话里会启动 AI 动作的智能体 → 动作。动作在它的智能体第一次被调用时才发起。 */
interface ChatAction {
	agents: readonly string[];
	key: (uid: string) => string;
	adapter: ActionAdapter<ChatActionParams>;
	anchor: string;
}

const CHAT_ACTIONS: readonly ChatAction[] = [
	{
		agents: [CHAT_AGENTS.profile],
		key: sproutProfileKey,
		adapter: sproutProfileAdapter,
		anchor: SPROUT_PROFILE_ANCHOR,
	},
	{
		agents: [CHAT_AGENTS.intake, CHAT_AGENTS.path],
		key: branchPathKey,
		adapter: branchPathAdapter,
		anchor: BRANCH_PATH_ANCHOR,
	},
];

export interface ChatActionRun {
	/** 对话流的每个事件都交进来；与动作无关的帧被各自的适配器忽略。 */
	push(event: SessionAgentEvent): void;
	/** 请求失败（含断线）：给已发起的动作一个中文失败原因。 */
	fail(message: string): void;
	end(): void;
}

function closeRun(channels: Map<ChatAction, FrameChannel> | null) {
	if (!channels) return;
	for (const channel of channels.values()) channel.end();
	channels.clear();
}

function toFrame(event: SessionAgentEvent): ActionFrame {
	const { event: name, ...data } = event;
	return { event: name, data };
}

/**
 * 画像与学习路径接入 AI 动作运行时（docs/ui-design/12 §5.2）。
 * 对话请求仍由对话框发起，这里把每一轮的事件按智能体分给对应的动作，运行时据此推进单元、
 * 驱动在场层，并在动作成功时通知页面刷新（取代 window 自定义事件桥）。
 */
export function useChatActions(uid: string | null) {
	// 当前一轮的通道。每轮各自持有：上一轮迟到的 end() 不会关掉新一轮的通道。
	const current = useRef<Map<ChatAction, FrameChannel> | null>(null);
	useEffect(() => () => closeRun(current.current), []);

	const begin = useCallback((): ChatActionRun => {
		closeRun(current.current);
		const channels = new Map<ChatAction, FrameChannel>();
		current.current = channels;
		const ensure = (event: SessionAgentEvent) => {
			if (!uid || event.event !== "agent_calling") return;
			for (const action of CHAT_ACTIONS) {
				if (channels.has(action) || !action.agents.includes(event.agent ?? ""))
					continue;
				const channel = createFrameChannel();
				channels.set(action, channel);
				actionStore.start(
					action.key(uid),
					action.adapter,
					{ channel },
					action.anchor,
				);
			}
		};
		return {
			push(event) {
				ensure(event);
				const frame = toFrame(event);
				for (const channel of channels.values()) channel.push(frame);
			},
			fail(message) {
				for (const channel of channels.values())
					channel.push({ event: "error", data: { message } });
			},
			end() {
				closeRun(channels);
				if (current.current === channels) current.current = null;
			},
		};
	}, [uid]);

	return { begin };
}
