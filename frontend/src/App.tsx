import { MotionConfig } from "framer-motion";
import { Suspense, useEffect } from "react";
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
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { PageError, WidgetError } from "./components/ui/PageError";
import { AiWidgetProvider } from "./contexts/AiWidgetContext";
import { useAuth } from "./contexts/AuthContext";
import { lazyPage, type Preloadable } from "./lib/lazyPage";
import {
	installFold,
	installViewTravel,
	PageStage,
	targetPathname,
} from "./lib/motion";
import { watchFailedFiles } from "./lib/pageRecovery";
import type { AuthRole } from "./types/auth";

const LandingPage = lazyPage(() =>
	import("./pages/landing/LandingPage").then((m) => m.LandingPage),
);
const AuthPage = lazyPage(() =>
	import("./components/auth/AuthPage").then((m) => m.AuthPage),
);
const StudentCoursesPage = lazyPage(() =>
	import("./pages/StudentCoursesPage").then((m) => m.StudentCoursesPage),
);
const AdminLayout = lazyPage(() =>
	import("./components/layout/AdminLayout").then((m) => m.AdminLayout),
);
const APP_BASE = import.meta.env.BASE_URL.replace(/\/+$/, "");

function stripBase(path: string): string {
	if (APP_BASE && path.startsWith(APP_BASE)) {
		return path.slice(APP_BASE.length) || "/";
	}
	return path;
}

/** 首屏：外框和当前页的代码一起到，再一次显示，不分两段闪。 */
const MainLayout = lazyPage(async () => {
	const [layout] = await Promise.all([
		import("./components/layout/MainLayout"),
		travelRoutes
			.preload(stripBase(window.location.pathname))
			.catch(() => undefined),
	]);
	return layout.MainLayout;
});
const AdminAccountsPage = lazyPage(() =>
	import("./pages/admin/AdminAccountsPage").then((m) => m.AdminAccountsPage),
);
const AdminDataPage = lazyPage(() =>
	import("./pages/admin/AdminDataPage").then((m) => m.AdminDataPage),
);
const AdminKnowledgeBasePage = lazyPage(() =>
	import("./pages/admin/AdminKnowledgeBasePage").then(
		(m) => m.AdminKnowledgeBasePage,
	),
);
const AdminProgramsPage = lazyPage(() =>
	import("./pages/admin/AdminProgramsPage").then((m) => m.AdminProgramsPage),
);
const ModelConfigPage = lazyPage(() =>
	import("./pages/settings/ModelConfigPage").then((m) => m.ModelConfigPage),
);
const BranchPage = lazyPage(() =>
	import("./pages/branch/BranchPage").then((m) => m.BranchPage),
);
const CanopyPage = lazyPage(() =>
	import("./pages/canopy/CanopyPage").then((m) => m.CanopyPage),
);
const ForestQuizPage = lazyPage(() =>
	import("./pages/forest/ForestQuizPage").then((m) => m.ForestQuizPage),
);
const LeafPage = lazyPage(() =>
	import("./pages/leaf/LeafPage").then((m) => m.LeafPage),
);
const SproutPage = lazyPage(() =>
	import("./pages/SproutPage").then((m) => m.SproutPage),
);
const GlobalAiWidget = lazyPage(() =>
	import("./components/onboarding/GlobalAiWidget").then(
		(m) => m.GlobalAiWidget,
	),
);

/** 学生端各页的代码：换页要知道目标页要不要等，也在指到链接时先取。 */
const STUDENT_PAGES: [RegExp, Preloadable][] = [
	[/^\/sprout\/?$/, SproutPage],
	[/^\/branch\/?$/, BranchPage],
	[/^\/(leaf|forest)\/?$/, StudentCoursesPage],
	[/^\/leaf\/[^/]+\/?$/, LeafPage],
	[/^\/forest\/[^/]+\/?$/, ForestQuizPage],
	[/^\/canopy\/?$/, CanopyPage],
	[/^\/settings\/models\/?$/, ModelConfigPage],
];
const studentPage = (path: string) =>
	STUDENT_PAGES.find(([pattern]) => pattern.test(path))?.[1] ?? null;

const travelRoutes = {
	covers: (path: string) => studentPage(stripBase(path)) !== null,
	loaded: (path: string) => studentPage(stripBase(path))?.loaded() ?? true,
	preload: async (path: string) => studentPage(stripBase(path))?.preload(),
};

/** 先取代码：进来以后空闲时取各主页面，指到或按下链接时取它指向的那一页。 */
function useStudentPreload(enabled: boolean) {
	useEffect(() => {
		if (!enabled) return;
		const quiet = (page: Preloadable | null) =>
			void page?.preload().catch(() => undefined);
		const onIntent = (event: Event) => {
			const link =
				event.target instanceof Element
					? event.target.closest("a[href]")
					: null;
			const path = targetPathname(link?.getAttribute("href") ?? null);
			if (path) quiet(studentPage(stripBase(path)));
		};
		const idle = window.setTimeout(() => {
			for (const [, page] of STUDENT_PAGES) quiet(page);
		}, PRELOAD_DELAY_MS);
		for (const type of INTENT_EVENTS)
			document.addEventListener(type, onIntent, { passive: true });
		return () => {
			window.clearTimeout(idle);
			for (const type of INTENT_EVENTS)
				document.removeEventListener(type, onIntent);
		};
	}, [enabled]);
}
const INTENT_EVENTS = ["pointerover", "pointerdown", "focusin"] as const;
/** 首屏稳定之后再取，不和首屏抢带宽。 */
const PRELOAD_DELAY_MS = 1500;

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

/** 某一页打不开或出错：只换掉这一页，导航还在；再跳转一次就重新打开。 */
function PageBoundary() {
	const { key } = useLocation();
	return (
		<ErrorBoundary
			resetKey={key}
			fallback={(error) => <PageError error={error} />}
		>
			<Outlet />
		</ErrorBoundary>
	);
}

/** 不存在的地址：登录了回到自己的首页，没登录回产品首页。 */
function FallbackRedirect() {
	const { user, isAuthReady } = useAuth();
	if (!isAuthReady) return <RouteLoadingFallback />;
	return <Navigate replace to={user ? homeForRole(user.role) : "/"} />;
}

function AnimatedRoutes() {
	const location = useLocation();
	useStudentPreload(travelRoutes.covers(location.pathname));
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
		<PageStage
			routeKey={routeKey}
			reactsToWait={false}
			style={{ minHeight: "100%" }}
		>
			<Suspense fallback={<RouteLoadingFallback />}>
				<Routes location={location}>
					<Route path="/" element={<LandingPage />} />
					<Route path="/login" element={<AuthPage />} />

					<Route element={<ProtectedRoute />}>
						<Route element={<RoleRoute allowedRoles={["admin"]} />}>
							<Route element={<AdminLayout />}>
								<Route element={<PageBoundary />}>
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
						</Route>

						<Route element={<RoleRoute allowedRoles={["student"]} />}>
							<Route element={<MainLayout />}>
								<Route element={<PageBoundary />}>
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
					</Route>

					<Route path="*" element={<FallbackRedirect />} />
				</Routes>
			</Suspense>
		</PageStage>
	);
}

function AppGlobalAiWidget() {
	const location = useLocation();
	const isHiddenPath =
		location.pathname === "/" ||
		location.pathname === "/login" ||
		location.pathname === "/forest" ||
		location.pathname.startsWith("/forest/") ||
		location.pathname.startsWith("/settings") ||
		location.pathname.startsWith("/admin");
	if (isHiddenPath) {
		return null;
	}
	return (
		<ErrorBoundary
			resetKey={location.pathname}
			fallback={() => <WidgetError />}
		>
			<Suspense fallback={null}>
				<GlobalAiWidget />
			</Suspense>
		</ErrorBoundary>
	);
}

function AppFilingLink() {
	const { pathname } = useLocation();
	if (/^\/(sprout|branch|leaf|forest|canopy|settings)(\/|$)/.test(pathname))
		return null;
	return <IcpFilingLink />;
}

function AppContent() {
	const { key } = useLocation();
	return (
		<MotionConfig reducedMotion="user">
			{/* 外框、登录页、首页自己打不开时由这里接住 */}
			<ErrorBoundary
				resetKey={key}
				fallback={(error) => <PageError error={error} standalone />}
			>
				<AiWidgetProvider>
					{/* 新导航回到页面顶部，后退时恢复原位置；否则从长页面跳转会带着旧滚动位置进入新页面 */}
					<ScrollRestoration />
					<AnimatedRoutes />
					<AppGlobalAiWidget />
					<AppFilingLink />
				</AiWidgetProvider>
			</ErrorBoundary>
		</MotionConfig>
	);
}
export function createAppRouter() {
	const router = createBrowserRouter([{ path: "*", element: <AppContent /> }], {
		basename: APP_BASE || undefined,
		future: { v7_relativeSplatPath: true },
	});
	// 换页编排：新页面从按下的控件长出、原路缩回；标签之间沿方向进入；全程可点。
	installViewTravel(router, travelRoutes);
	installFold();
	watchFailedFiles();
	return router;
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
