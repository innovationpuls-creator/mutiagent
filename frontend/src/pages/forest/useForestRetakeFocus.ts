import { useEffect, useRef } from "react";

export function useForestRetakeFocus(
	routeIdentity: string,
	isGenerating: boolean,
	answering: boolean,
	resultOpen: boolean,
) {
	const requestedFor = useRef<string | null>(null);
	const statusHeading = useRef<HTMLHeadingElement>(null);
	const questionHeading = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (resultOpen || requestedFor.current !== routeIdentity) return;
		const target = answering ? questionHeading.current : statusHeading.current;
		target?.focus();
		if (!isGenerating) requestedFor.current = null;
	}, [routeIdentity, isGenerating, answering, resultOpen]);

	return {
		statusHeading,
		questionHeading,
		request() {
			requestedFor.current = routeIdentity;
		},
	};
}
