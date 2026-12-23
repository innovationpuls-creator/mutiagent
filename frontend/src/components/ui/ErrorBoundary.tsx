import { Component, type ReactNode } from "react";
import { PageLoadError } from "../../lib/lazyPage";

interface ErrorBoundaryProps {
	children: ReactNode;
	fallback: (error: unknown) => ReactNode;
	/** 变化时（通常是又一次跳转）清掉错误，重新渲染内容。 */
	resetKey?: string;
}

interface ErrorBoundaryState {
	failure: { error: unknown } | null;
	resetKey?: string;
}

/** 接住里面抛出的错误，只替换这一块；React 目前只能用类组件写。 */
export class ErrorBoundary extends Component<
	ErrorBoundaryProps,
	ErrorBoundaryState
> {
	state: ErrorBoundaryState = {
		failure: null,
		resetKey: this.props.resetKey,
	};

	static getDerivedStateFromError(
		error: unknown,
	): Pick<ErrorBoundaryState, "failure"> {
		return { failure: { error } };
	}

	static getDerivedStateFromProps(
		{ resetKey }: ErrorBoundaryProps,
		state: ErrorBoundaryState,
	): ErrorBoundaryState | null {
		return resetKey === state.resetKey ? null : { failure: null, resetKey };
	}

	componentDidCatch(error: unknown) {
		if (error instanceof PageLoadError) error.forget();
	}

	render() {
		const { failure } = this.state;
		return failure ? this.props.fallback(failure.error) : this.props.children;
	}
}
