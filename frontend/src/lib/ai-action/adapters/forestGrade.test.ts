import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createFrameChannel } from "../channel";
import { createActionStore } from "../store";
import {
	type ActionFrame,
	type ActionState,
	EMPTY_ACTION_STATE,
} from "../types";
import {
	FOREST_SUBMIT_ANCHOR,
	forestGradeAdapter,
	forestGradeKey,
	forestGradeUnitId,
	reduceForestGrade,
} from "./forestGrade";

const CONTRACTS = resolve(__dirname, "../../../../../contracts/sse");
const EXPECTED_DIR = resolve(__dirname, "__fixtures__");
const UPDATE = process.env.UPDATE_EXPECTED === "1";

function readFrames(file: string): ActionFrame[] {
	return readFileSync(resolve(CONTRACTS, file), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as ActionFrame);
}

function summarize(state: ActionState) {
	return {
		outcome: state.outcome,
		notice: state.notice,
		groups: state.groups,
		units: Object.fromEntries(
			Object.values(state.units).map((unit) => [
				unit.id,
				unit.reason ? `${unit.state} · ${unit.reason}` : unit.state,
			]),
		),
	};
}

const fixtures = readdirSync(CONTRACTS).filter(
	(f) => f.startsWith("forest-grade-") && f.endsWith(".jsonl"),
);

describe("CT-2 批改适配器读完共享夹具的结果与期望文件一致", () => {
	it("夹具清单：通过与失败各一份", () => expect(fixtures.length).toBe(2));
	for (const file of fixtures) {
		it(file, () => {
			const state = readFrames(file).reduce(
				reduceForestGrade,
				EMPTY_ACTION_STATE,
			);
			const expectedPath = resolve(
				EXPECTED_DIR,
				file.replace(".jsonl", ".expected.json"),
			);
			if (UPDATE) {
				writeFileSync(
					expectedPath,
					`${JSON.stringify(summarize(state), null, "\t")}\n`,
				);
				return;
			}
			expect(summarize(state)).toEqual(
				JSON.parse(readFileSync(expectedPath, "utf8")),
			);
		});
	}
});

describe("归约语义", () => {
	it("status 逐步推进：前一步完成、当前一步生长；未变化的单元保持原引用", () => {
		const grading = reduceForestGrade(EMPTY_ACTION_STATE, {
			event: "status",
			data: { phase: "grading" },
		});
		expect(grading.units[forestGradeUnitId("grade")].state).toBe("growing");
		expect(grading.units[forestGradeUnitId("analyze")].state).toBe("seed");
		const again = reduceForestGrade(grading, {
			event: "status",
			data: { phase: "grading" },
		});
		expect(again.units[forestGradeUnitId("grade")]).toBe(
			grading.units[forestGradeUnitId("grade")],
		);
		const analyzing = reduceForestGrade(grading, {
			event: "status",
			data: { phase: "analyzing" },
		});
		expect(analyzing.units[forestGradeUnitId("grade")].state).toBe("ready");
		expect(analyzing.units[forestGradeUnitId("analyze")].state).toBe("growing");
	});

	it("未知帧与未知阶段原样返回；空错误信息用中文兜底", () => {
		expect(
			reduceForestGrade(EMPTY_ACTION_STATE, { event: "ping", data: {} }),
		).toBe(EMPTY_ACTION_STATE);
		expect(
			reduceForestGrade(EMPTY_ACTION_STATE, {
				event: "status",
				data: { phase: "x" },
			}),
		).toBe(EMPTY_ACTION_STATE);
		const failed = reduceForestGrade(EMPTY_ACTION_STATE, {
			event: "error",
			data: { message: "  " },
		});
		expect(failed.outcome).toBe("failed");
		expect(failed.notice?.message).toMatch(/批改没有完成/);
		expect(failed.units[forestGradeUnitId("grade")].state).toBe("failed");
	});

	it("不可续跑，锚点是提交控件", () => {
		expect(forestGradeAdapter.canResume(EMPTY_ACTION_STATE)).toBe(false);
		expect(
			forestGradeAdapter.anchorOf({
				id: "attempt:grade",
				group: "attempt",
				step: "grade",
				state: "seed",
				retryable: false,
			}),
		).toBe(FOREST_SUBMIT_ANCHOR);
	});
});

describe("经帧通道走运行时", () => {
	it("页面推帧 → 运行时推进阶段到成功；流结束前无终态", async () => {
		const store = createActionStore();
		const channel = createFrameChannel();
		const key = forestGradeKey("quiz1");
		expect(store.start(key, forestGradeAdapter, { channel })).toBe(true);
		for (const frame of readFrames("forest-grade-pass.jsonl"))
			channel.push(frame);
		channel.end();
		await new Promise((r) => setTimeout(r, 0));
		expect(store.getState(key)?.phase).toBe("succeeded");
	});

	it("失败帧 → failed，并带中文提示", async () => {
		const store = createActionStore();
		const channel = createFrameChannel();
		const key = forestGradeKey("quiz2");
		store.start(key, forestGradeAdapter, { channel });
		for (const frame of readFrames("forest-grade-error.jsonl"))
			channel.push(frame);
		channel.end();
		await new Promise((r) => setTimeout(r, 0));
		expect(store.getState(key)?.phase).toBe("failed");
		expect(store.getState(key)?.notice?.message).toMatch(/[一-龥]/);
	});

	it("通道：中止时立即结束；结束后推入的帧被忽略", async () => {
		const channel = createFrameChannel();
		const controller = new AbortController();
		const seen: string[] = [];
		const reading = (async () => {
			for await (const f of channel.frames(controller.signal))
				seen.push(f.event);
		})();
		channel.push({ event: "status", data: {} });
		await new Promise((r) => setTimeout(r, 0));
		controller.abort();
		await reading;
		channel.end();
		channel.push({ event: "late", data: {} });
		expect(seen).toEqual(["status"]);
	});
});
