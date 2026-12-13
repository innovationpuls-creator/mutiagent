/**
 * 结构共享：把新数据里与旧数据深相等的部分换回旧对象引用。
 *
 * 后台刷新拿到的是一份全新的 JSON，哪怕只有一个小节变了，所有对象引用也都变了，
 * memo 的组件全部失效。共享之后，只有真正变化的分支是新引用，未变化的子树原样复用。
 * 全部相等时返回 prev 本身，调用方的 setState 自然变成空操作。
 */
export function shareEqual<T>(prev: T, next: T): T {
	if (Object.is(prev, next)) return prev;
	if (Array.isArray(prev) && Array.isArray(next)) {
		const out = next.map((item, i) => shareEqual(prev[i], item));
		const same =
			prev.length === next.length && out.every((item, i) => item === prev[i]);
		return (same ? prev : out) as T;
	}
	if (isPlainObject(prev) && isPlainObject(next)) {
		const keys = Object.keys(next);
		const out: Record<string, unknown> = {};
		let same = keys.length === Object.keys(prev).length;
		for (const key of keys) {
			out[key] = shareEqual(prev[key], next[key]);
			if (out[key] !== prev[key] || !(key in prev)) same = false;
		}
		return (same ? prev : out) as T;
	}
	return next;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (value === null || typeof value !== "object") return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}
