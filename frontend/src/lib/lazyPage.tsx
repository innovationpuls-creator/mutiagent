import { type ComponentType, type ElementType, lazy, useState } from "react";

/** 代码是否在手、怎样先取：换页只关心这两件事。 */
export interface Preloadable {
	preload: () => Promise<void>;
	loaded: () => boolean;
}

/** 页面代码没取到（断网，或网站更新后旧文件已不在），和页面自己出错区分开。 */
export class PageLoadError extends Error {
	constructor(
		readonly reason: unknown,
		/** 错误页显示后调用：下次打开这一页会重新取，而不是重放这次失败。 */
		readonly forget: () => void,
	) {
		super(reason instanceof Error ? reason.message : String(reason));
		this.name = "PageLoadError";
	}
}

/** 样式没取到：Vite 不会再取第二次，重试会得到没有样式的页面，只能整页刷新。 */
const isStyleFailure = (error: unknown) =>
	error instanceof Error && error.message.startsWith("Unable to preload CSS");

/**
 * 按需加载的页面。和 React.lazy 的区别：代码已经在手上时直接同步渲染，不再挂起一次——
 * 换页能知道目标页要不要等，也能在按下之前先取。
 */
export function lazyPage<P extends object = object>(
	load: () => Promise<ComponentType<P>>,
): ComponentType<P> & Preloadable {
	let Loaded: ComponentType<P> | null = null;
	let pending: Promise<ComponentType<P>> | null = null;
	const fetchOnce = () => {
		pending ??= load().then(
			(component) => {
				Loaded = component;
				return component;
			},
			(error: unknown) => {
				// 失败不记住，再点会重取；浏览器自己记住了失败时由 pageRecovery 刷新整页。
				if (!isStyleFailure(error)) pending = null;
				throw error;
			},
		);
		return pending;
	};
	const defer = () =>
		lazy(() =>
			fetchOnce().then(
				(component) => ({ default: component }),
				(error: unknown) => {
					throw new PageLoadError(error, () => {
						Deferred = defer();
					});
				},
			),
		);
	// React.lazy 会一直记住失败；只在错误页显示后换新的，渲染途中换会反复重取。
	let Deferred = defer();
	const Page = (props: P) => {
		const [Component] = useState<ElementType>(() => Loaded ?? Deferred);
		return <Component {...props} />;
	};
	return Object.assign(Page, {
		preload: async () => {
			await fetchOnce();
		},
		loaded: () => Loaded !== null,
	});
}
