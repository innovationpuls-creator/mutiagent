import "../../pages/student-workspace.css";
import { useRef } from "react";
import { useLocation, useOutlet } from "react-router-dom";
import { PageStage } from "../../lib/motion";
import { WarmField } from "../brand/WarmField";
import { Navbar } from "../ui/Navbar";
import { IcpFilingLink } from "./IcpFilingLink";

import { useStudentViewport } from "./useStudentViewport";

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
						{outlet}
					</PageStage>
				)}
				<IcpFilingLink />
			</main>
		</div>
	);
}
