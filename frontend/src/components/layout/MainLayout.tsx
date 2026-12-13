import "../../pages/student-workspace.css";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import React, { useRef } from "react";
import { useLocation, useOutlet } from "react-router-dom";
import { motionPresets, motionTokens } from "../../styles/motion-tokens";
import { Navbar } from "../ui/Navbar";
import { IcpFilingLink } from "./IcpFilingLink";

import { useStudentViewport } from "./useStudentViewport";

export function MainLayout() {
	useStudentViewport();
	const location = useLocation();
	const outlet = useOutlet();
	const reduceMotion = useReducedMotion();
	// 窄屏下滚动发生在 main 内部，window 级的 ScrollRestoration 管不到；
	// 旧页面退场后把内容区滚回顶部，新页面从标题开始显示。
	const viewportRef = useRef<HTMLElement>(null);

	return (
		<div
			className="student-app-layout"
			style={{ display: "flex", flexDirection: "column" }}
		>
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
				<AnimatePresence
					mode="wait"
					initial={false}
					onExitComplete={() => viewportRef.current?.scrollTo?.({ top: 0 })}
				>
					{outlet && (
						<motion.div
							key={location.pathname}
							variants={reduceMotion ? undefined : motionPresets.pageStudent}
							initial={reduceMotion ? { opacity: 0 } : "initial"}
							animate={reduceMotion ? { opacity: 1 } : "animate"}
							exit={reduceMotion ? { opacity: 0 } : "exit"}
							transition={reduceMotion ? motionTokens.instant : undefined}
							style={{ display: "flex", flex: 1, flexDirection: "column" }}
						>
							{React.cloneElement(outlet as React.ReactElement)}
						</motion.div>
					)}
				</AnimatePresence>
				<IcpFilingLink />
			</main>
		</div>
	);
}
