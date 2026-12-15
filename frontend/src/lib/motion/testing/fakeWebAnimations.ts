/**
 * jsdom 没有 Web Animations：测试里装一个记录调用的假 `Element.prototype.animate`，
 * 动画在调用 `finishAll()` 之前一直“进行中”。
 */
export interface FakeAnimationCall {
	target: Element;
	keyframes: Keyframe[];
	options: KeyframeAnimationOptions;
}

export function installFakeWebAnimations() {
	const calls: FakeAnimationCall[] = [];
	const pending: (() => void)[] = [];
	const original = Element.prototype.animate;
	Element.prototype.animate = function animate(
		this: Element,
		keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
		options?: number | KeyframeAnimationOptions,
	) {
		calls.push({
			target: this,
			keyframes: (keyframes ?? []) as Keyframe[],
			options:
				(typeof options === "number" ? { duration: options } : options) ?? {},
		});
		let resolve: () => void = () => undefined;
		const finished = new Promise<void>((r) => {
			resolve = r;
		});
		pending.push(resolve);
		return { finished, cancel: () => undefined } as unknown as Animation;
	};
	return {
		calls,
		/** 某个元素收到的、带 transform 的动画。 */
		transformsOf: (el: Element) =>
			calls.filter(
				(c) => c.target === el && c.keyframes.some((k) => k.transform),
			),
		finishAll: () => {
			for (const r of pending.splice(0)) r();
		},
		restore: () => {
			Element.prototype.animate = original;
		},
	};
}
