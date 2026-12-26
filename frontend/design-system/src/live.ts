/**
 * 同一个元素同一时刻只有一个动作在管。谁要接手，先在这里取走它此刻的样子：
 * 上一个动作当场停下、交还预算，下一个从这个样子接着走。`play`、`deliver`、`takeBack` 共用。
 */
const live = new WeakMap<HTMLElement, () => void>();

export interface Held {
	opacity: number;
	/** 以元素左上角为原点的变换；换了 transform-origin 也还是同一个样子。 */
	matrix: DOMMatrix;
}

const originOf = (el: HTMLElement) =>
	getComputedStyle(el).transformOrigin.split(" ").map(Number.parseFloat);

/** 登记现在管着这个元素的动作；`stop` 要当场停下并交还占用的预算。 */
export const hold = (el: HTMLElement, stop: () => void) => {
	live.set(el, stop);
};
/** 自己播完了：还是自己在管才算数。 */
export function letGo(el: HTMLElement, stop: () => void) {
	if (live.get(el) !== stop) return false;
	return live.delete(el);
}

/** 停下正在管它的动作，返回此刻的样子；没有就返回 null。 */
export function takeOver(el: HTMLElement): Held | null {
	const stop = live.get(el);
	if (!stop) return null;
	const { opacity, transform } = getComputedStyle(el);
	const [x, y] = originOf(el);
	const matrix = new DOMMatrix()
		.translate(x, y)
		.multiply(new DOMMatrix(transform === "none" ? "" : transform))
		.translate(-x, -y);
	live.delete(el);
	stop();
	return { opacity: Number(opacity), matrix };
}

/** 正在朝 AI 倾的页面。浪要动同一个页面时，先让它回平、还原 transform-origin。 */
export const leaning = new WeakMap<Element, { stop: () => void }>();

/** 把取走的样子写成元素现在的 transform-origin 下的 transform。 */
export function transformOf(el: HTMLElement, held: Held) {
	const [x, y] = originOf(el);
	return new DOMMatrix()
		.translate(-x, -y)
		.multiply(held.matrix)
		.translate(x, y)
		.toString();
}
