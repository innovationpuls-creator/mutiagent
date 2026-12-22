import { type ComponentType, type ElementType, lazy, useState } from "react";

/** 代码是否在手、怎样先取：换页只关心这两件事。 */
export interface Preloadable {
	preload: () => Promise<void>;
	loaded: () => boolean;
}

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
				// 失败不记住：网络恢复后再点可以重取。
				pending = null;
				throw error;
			},
		);
		return pending;
	};
	const Deferred = lazy(async () => ({ default: await fetchOnce() }));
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
