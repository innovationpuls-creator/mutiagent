/**
 * RW-2：真实走查录下的帧与契约夹具“只比形状”。
 * 真实章节的小节数、编号与夹具不同，所以不逐条对齐，而是检查：
 *  1. 每一帧的形状（事件、kind、phase、status 与字段集合）都在夹具里出现过；
 *  2. 每个小节的阶段顺序合法（文案先完成，拼装最后）；
 *  3. 恰好一个终止帧，并且在最后。
 */
export interface Frame {
	event: string;
	data: Record<string, unknown>;
}

const TERMINAL = new Set(["generation_completed", "generation_error"]);
const FREE_TEXT = new Set(["message", "reason", "label", "summary", "error"]);

export function signature(frame: Frame): string {
	const keys = Object.keys(frame.data)
		.filter((key) => !FREE_TEXT.has(key))
		.sort();
	const { kind, phase, status, outcome } = frame.data as Record<string, unknown>;
	return [frame.event, kind ?? "", phase ?? "", status ?? "", outcome ?? "", keys.join(",")].join("|");
}

function phaseOrderProblems(frames: Frame[]): string[] {
	const problems: string[] = [];
	const done = new Map<string, Set<string>>();
	for (const frame of frames) {
		const { kind, section_id: id, phase, status } = frame.data as Record<string, string | undefined>;
		if (kind !== "course_resource_section" || !id || !phase) continue;
		const finished = done.get(id) ?? new Set<string>();
		done.set(id, finished);
		const markdownFirst = phase === "markdown" || finished.has("markdown");
		if (status === "running" && !markdownFirst) problems.push(`${id}: ${phase} 在文案完成前开始`);
		if (phase === "compose" && status === "completed" && !finished.has("markdown")) problems.push(`${id}: 文案未完成就拼装`);
		if (status === "completed") finished.add(phase);
	}
	return problems;
}

export function checkAgainstFixtures(recorded: Frame[], fixtures: Frame[]): string[] {
	const known = new Set(fixtures.map(signature));
	const problems = recorded
		.map((frame, index) => ({ index, sig: signature(frame) }))
		.filter(({ sig }) => !known.has(sig))
		.map(({ index, sig }) => `第 ${index + 1} 帧的形状不在夹具里：${sig}`);
	problems.push(...phaseOrderProblems(recorded));
	const terminals = recorded.map((f, i) => (TERMINAL.has(f.event) ? i : -1)).filter((i) => i >= 0);
	if (terminals.length !== 1 || terminals[0] !== recorded.length - 1) {
		problems.push(`终止帧应恰好 1 个且在最后，实际位置：${terminals.join("、") || "无"}`);
	}
	return problems;
}
