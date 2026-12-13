import {
	AnimatePresence,
	MotionConfig,
	motion,
	useReducedMotion,
} from "framer-motion";
import { lazy, Suspense } from "react";
import {
	createBrowserRouter,
	Navigate,
	Outlet,
	Route,
	RouterProvider,
	Routes,
	ScrollRestoration,
	useLocation,
} from "react-router-dom";
import { IcpFilingLink } from "./components/layout/IcpFilingLink";
import { AiWidgetProvider } from "./contexts/AiWidgetContext";
import { useAuth } from "./contexts/AuthContext";
import { motionPresets, motionTokens } from "./styles/motion-tokens";
import type { AuthRole } from "./types/auth";

const AuthPage = lazy(() =>
	import("./components/auth/AuthPage").then(({ AuthPage: Component }) => ({
		default: Component,
	})),
);
const StudentCoursesPage = lazy(() =>
	import("./pages/StudentCoursesPage").then(
		({ StudentCoursesPage: Component }) => ({ default: Component }),
	),
);
const AdminLayout = lazy(() =>
	import("./components/layout/AdminLayout").then(
		({ AdminLayout: Component }) => ({
			default: Component,
		}),
	),
);
const MainLayout = lazy(() =>
	import("./components/layout/MainLayout").then(
		({ MainLayout: Component }) => ({
			default: Component,
		}),
	),
);
const AdminAccountsPage = lazy(() =>
	import("./pages/admin/AdminAccountsPage").then(
		({ AdminAccountsPage: Component }) => ({ default: Component }),
	),
);
const AdminDataPage = lazy(() =>
	import("./pages/admin/AdminDataPage").then(
		({ AdminDataPage: Component }) => ({
			default: Component,
		}),
	),
);
const AdminKnowledgeBasePage = lazy(() =>
	import("./pages/admin/AdminKnowledgeBasePage").then(
		({ AdminKnowledgeBasePage: Component }) => ({ default: Component }),
	),
);
const AdminProgramsPage = lazy(() =>
	import("./pages/admin/AdminProgramsPage").then(
		({ AdminProgramsPage: Component }) => ({ default: Component }),
	),
);
const ModelConfigPage = lazy(() =>
	import("./pages/settings/ModelConfigPage").then(
		({ ModelConfigPage: Component }) => ({ default: Component }),
	),
);
const BranchPage = lazy(() =>
	import("./pages/branch/BranchPage").then(({ BranchPage: Component }) => ({
		default: Component,
	})),
);
const CanopyPage = lazy(() =>
	import("./pages/canopy/CanopyPage").then(({ CanopyPage: Component }) => ({
		default: Component,
	})),
);
const ForestQuizPage = lazy(() =>
	import("./pages/forest/ForestQuizPage").then(
		({ ForestQuizPage: Component }) => ({ default: Component }),
	),
);
const LeafPage = lazy(() =>
	import("./pages/leaf/LeafPage").then(({ LeafPage: Component }) => ({
		default: Component,
	})),
);
const SproutPage = lazy(() =>
	import("./pages/SproutPage").then(({ SproutPage: Component }) => ({
		default: Component,
	})),
);
const GlobalAiWidget = lazy(() =>
	import("./components/onboarding/GlobalAiWidget").then(
		({ GlobalAiWidget: Component }) => ({ default: Component }),
	),
);

function RouteLoadingFallback() {
	return (
		<div aria-live="polite" className="app-route-loading" role="status">
			正在加载学习空间…
		</div>
	);
}

function homeForRole(role: AuthRole): string {
	if (role === "admin") return "/admin/programs";
	return "/sprout";
}

function ProtectedRoute() {
	const { user, isAuthReady } = useAuth();

	if (!isAuthReady) {
		return <RouteLoadingFallback />;
	}

	if (!user) {
		return <Navigate replace to="/login" />;
	}

	return <Outlet />;
}

function RoleRoute({ allowedRoles }: { allowedRoles: AuthRole[] }) {
	const { user, isAuthReady } = useAuth();

	if (!isAuthReady) {
		return <RouteLoadingFallback />;
	}

	if (!user) {
		return <Navigate replace to="/login" />;
	}

	if (!allowedRoles.includes(user.role)) {
		return <Navigate replace to={homeForRole(user.role)} />;
	}

	return <Outlet />;
}

function AnimatedRoutes() {
	const location = useLocation();
	const reduceMotion = useReducedMotion();
	const isAppRoute = [
		"/sprout",
		"/branch",
		"/leaf",
		"/forest",
		"/canopy",
		"/settings",
		"/admin",
	].some(
		(path) =>
			location.pathname === path || location.pathname.startsWith(`${path}/`),
	);
	const routeKey = isAppRoute ? "app" : location.pathname;

	return (
		<AnimatePresence mode="wait" initial={false}>
			<motion.div
				key={routeKey}
				variants={reduceMotion ? undefined : motionPresets.pageStudent}
				initial={reduceMotion ? { opacity: 0 } : "initial"}
				animate={reduceMotion ? { opacity: 1 } : "animate"}
				exit={reduceMotion ? { opacity: 0 } : "exit"}
				transition={reduceMotion ? motionTokens.instant : undefined}
				style={{ minHeight: "100%" }}
			>
				<Suspense fallback={<RouteLoadingFallback />}>
					<Routes location={location}>
						<Route path="/login" element={<AuthPage />} />

						<Route element={<ProtectedRoute />}>
							<Route element={<RoleRoute allowedRoles={["admin"]} />}>
								<Route element={<AdminLayout />}>
									<Route
										path="/admin/programs"
										element={<AdminProgramsPage />}
									/>
									<Route
										path="/admin/accounts"
										element={<AdminAccountsPage />}
									/>
									<Route path="/admin/data" element={<AdminDataPage />} />
									<Route
										path="/admin/knowledge-base"
										element={<AdminKnowledgeBasePage />}
									/>
									<Route path="/admin/models" element={<ModelConfigPage />} />
								</Route>
							</Route>

							<Route element={<RoleRoute allowedRoles={["student"]} />}>
								<Route element={<MainLayout />}>
									<Route path="/sprout" element={<SproutPage />} />
									<Route path="/branch" element={<BranchPage />} />
									<Route
										path="/leaf"
										element={<StudentCoursesPage mode="learn" />}
									/>
									<Route path="/leaf/:courseNodeId" element={<LeafPage />} />
									<Route
										path="/forest"
										element={<StudentCoursesPage mode="quiz" />}
									/>
									<Route
										path="/forest/:courseNodeId"
										element={<ForestQuizPage />}
									/>
									<Route path="/canopy" element={<CanopyPage />} />
									<Route
										path="/settings/models"
										element={<ModelConfigPage />}
									/>
								</Route>
							</Route>
						</Route>

						<Route path="*" element={<Navigate replace to="/login" />} />
					</Routes>
				</Suspense>
			</motion.div>
		</AnimatePresence>
	);
}

function AppGlobalAiWidget() {
	const location = useLocation();
	const isHiddenPath =
		location.pathname === "/login" ||
		location.pathname === "/forest" ||
		location.pathname.startsWith("/forest/") ||
		location.pathname.startsWith("/settings") ||
		location.pathname.startsWith("/admin");
	if (isHiddenPath) {
		return null;
	}
	return (
		<Suspense fallback={null}>
			<GlobalAiWidget />
		</Suspense>
	);
}

function AppFilingLink() {
	const { pathname } = useLocation();
	if (/^\/(sprout|branch|leaf|forest|canopy|settings)(\/|$)/.test(pathname))
		return null;
	return <IcpFilingLink />;
}

function AppContent() {
	return (
		<MotionConfig reducedMotion="user">
			<AiWidgetProvider>
				{/* 新导航回到页面顶部，后退时恢复原位置；否则从长页面跳转会带着旧滚动位置进入新页面 */}
				<ScrollRestoration />
				<AnimatedRoutes />
				<AppGlobalAiWidget />
				<AppFilingLink />
			</AiWidgetProvider>
		</MotionConfig>
	);
}
export function createAppRouter() {
	return createBrowserRouter([{ path: "*", element: <AppContent /> }], {
		future: { v7_relativeSplatPath: true },
	});
}
let browserRouter: ReturnType<typeof createAppRouter> | null = null;
export function App({
	router,
}: {
	router?: ReturnType<typeof createAppRouter>;
} = {}) {
	let activeRouter = router;
	if (!activeRouter) {
		browserRouter ??= createAppRouter();
		activeRouter = browserRouter;
	}
	return (
		<RouterProvider
			router={activeRouter}
			future={{ v7_startTransition: true }}
		/>
	);
}
