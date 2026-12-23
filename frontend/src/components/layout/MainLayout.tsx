import "../../pages/student-workspace.css";
import { Suspense, useRef } from "react";
import { useLocation, useOutlet } from "react-router-dom";
import { PageStage } from "../../lib/motion";
import { WarmField } from "../brand/WarmField";
import { FeedbackState } from "../ui/FeedbackState";
import { Navbar } from "../ui/Navbar";
import { IcpFilingLink } from "./IcpFilingLink";

import { useStudentViewport } from "./useStudentViewport";

function PageLoading() {
	return <FeedbackState variant="loading" title="正在加载页面…" />;
}

export function MainLayout() {
	useStudentViewport();
	const location = useLocation();
	const outlet = useOutlet();
	// 窄屏下滚动发生在 main 内部，window 级的 ScrollRestoration 管不到；
	// 换页后把内容区滚回顶部，新页面从标题开始显示。
	const viewportRef = useRef<HTMLElement>(null);

	return (
		<div
			className="student-app-layout"
			style={{ display: "flex", flexDirection: "column" }}
		>
			{/* 全站唯一的背景：固定铺满视口的暖色渐变（文档 15） */}
			<WarmField variant="app" />
			<Navbar />
			<main
				ref={viewportRef}
				className="student-content-viewport"
				style={{
					flex: 1,
					display: "flex",
					flexDirection: "column",
					position: "relative",
				}}
			>
				{outlet && (
					<PageStage
						routeKey={location.pathname}
						onEnter={() => viewportRef.current?.scrollTo?.({ top: 0 })}
						style={{ display: "flex", flex: 1, flexDirection: "column" }}
					>
						{/* 目标页的代码迟迟没到：先进页面、显示占位，不停在旧页面上 */}
						<Suspense fallback={<PageLoading />}>{outlet}</Suspense>
					</PageStage>
				)}
				<IcpFilingLink />
			</main>
		</div>
	);
}
