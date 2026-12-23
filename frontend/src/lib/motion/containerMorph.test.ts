import { describe, expect, it } from "vitest";
import {
	closeDuration,
	morphDuration,
	posesBetween,
	shellPose,
} from "./containerMorph";

const eyes = { x: 1160, y: 680, width: 80, height: 80 };
const chat = { x: 216, y: 24, width: 1040, height: 752 };

describe("容器变形的几何", () => {
	it("起点姿态就是起点控件：中心对齐，宽高各自缩放", () => {
		const p = shellPose(eyes, chat);
		expect(p.sx).toBeCloseTo(80 / 1040);
		expect(p.sy).toBeCloseTo(80 / 752);
		expect(p.x).toBeCloseTo(1200 - 736);
		expect(p.y).toBeCloseTo(720 - 400);
	});

	it("尺寸按对数匀速变化，中心随尺寸同比移动，两端分毫不差", () => {
		const poses = posesBetween(shellPose(eyes, chat), {
			x: 0,
			y: 0,
			sx: 1,
			sy: 1,
		});
		expect(poses[0]).toEqual(shellPose(eyes, chat));
		expect(poses.at(-1)).toEqual({ x: 0, y: 0, sx: 1, sy: 1 });
		const ratios = poses.slice(1).map((p, i) => p.sx / poses[i].sx);
		for (const r of ratios) expect(r).toBeCloseTo(ratios[0], 6);
		// 中心走过的比例 = 宽度走过的比例：边是被“推”过去的，不会先滑后长。
		const mid = poses[6];
		const sizeDone = (mid.sx - poses[0].sx) / (1 - poses[0].sx);
		const moveDone = 1 - mid.x / poses[0].x;
		expect(moveDone).toBeCloseTo(sizeDone, 6);
	});

	it("时长随距离和尺寸比增长，限制在 220～300ms；关闭不超过 180ms", () => {
		const near = { x: 0, y: 0, width: 300, height: 200 };
		expect(morphDuration(near, { ...near, x: 4 })).toBe(220);
		expect(morphDuration(eyes, chat)).toBe(300);
		expect(closeDuration(eyes, chat)).toBeLessThanOrEqual(180);
		const mid = morphDuration(
			{ x: 900, y: 600, width: 200, height: 120 },
			{
				x: 300,
				y: 150,
				width: 700,
				height: 520,
			},
		);
		expect(mid).toBeGreaterThanOrEqual(220);
		expect(mid).toBeLessThanOrEqual(300);
	});
});
