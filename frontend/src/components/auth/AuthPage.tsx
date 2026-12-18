import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { authApi as defaultAuthApi } from "../../api/auth";
import { useAuth } from "../../contexts/AuthContext";
import { requestTurn, useVerb } from "../../lib/motion";
import { Backdrop } from "../../pages/landing/Backdrop";
import type {
	AuthApi,
	AuthEntry,
	AuthMode,
	AuthResponse,
	RegisterPayload,
} from "../../types/auth";
import { AuthPanel } from "./AuthPanel";
import "../../pages/landing/landing.css";

export interface AuthPageProps {
	authApi?: AuthApi;
}

function routeForAuthResult(authResult: AuthResponse): string {
	if (authResult.user.role === "admin") return "/admin/programs";
	return "/sprout";
}

export function AuthPage({ authApi = defaultAuthApi }: AuthPageProps) {
	const navigate = useNavigate();
	const auth = useAuth();
	const reveal = useVerb("reveal");
	const [params] = useSearchParams();
	// 首页“开始学习”带 ?mode=register 进来，直接是注册
	const [mode, setMode] = useState<AuthMode>(
		params.get("mode") === "register" ? "register" : "login",
	);
	const [entry, setEntry] = useState<AuthEntry>("student");
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<AuthResponse | null>(null);
	const [error, setError] = useState<string | null>(null);

	const runAuth = async (action: () => Promise<AuthResponse>) => {
		setBusy(true);
		setError(null);
		try {
			const authResult = await action();
			setResult(authResult);
			auth.login(authResult);
			if (authResult.user.role === "admin") {
				setTimeout(() => navigate(routeForAuthResult(authResult)), 1500);
			} else {
				// 登录成功进入萌芽：里程碑翻页（预算允许的两处之一）。
				requestTurn("login-to-sprout");
				navigate(routeForAuthResult(authResult), { replace: true });
			}
		} catch (authError) {
			setError(authError instanceof Error ? authError.message : "登录失败");
		} finally {
			setBusy(false);
		}
	};

	return (
		<main className="lp-root auth-page">
			<Backdrop variant="quiet" />
			<header className="auth-top">
				<Link className="lp-brand-mark" to="/" aria-label="one-tree 首页">
					<img src="/logo.png" alt="" />
					one-tree
				</Link>
				<Link className="auth-back" to="/">
					<ArrowLeft size={16} aria-hidden="true" />
					返回首页
				</Link>
			</header>

			<div className="auth-center">
				<div className="auth-intro">
					<h1>
						{mode === "register" ? "开始你的学习路径" : "继续你的学习路径"}
					</h1>
					<p>
						{mode === "register"
							? "注册后先聊几句，画像和这一学年的路径就会排出来。"
							: "登录后回到你上次学到的地方。"}
					</p>
				</div>
				<div className="auth-right-surface">
					<motion.div
						className="auth-panel-wrapper"
						// 首屏进入：减少动效时直接就位（连淡入也不做）；换页过渡中挂载时也直接就位。
						initial={
							reveal.allowTransform ? reveal.pose({ opacity: 0, y: 20 }) : false
						}
						animate={{ opacity: 1, y: 0 }}
						transition={reveal.enter}
					>
						<span className="auth-card-beam" aria-hidden="true" />
						<AuthPanel
							busy={busy}
							entry={entry}
							error={error}
							mode={mode}
							result={result}
							onEntryChange={setEntry}
							onModeChange={setMode}
							onLogin={(account, password) =>
								runAuth(() => authApi.login({ account, password }))
							}
							onRegister={(payload: RegisterPayload) =>
								runAuth(() => authApi.register(payload))
							}
						/>
					</motion.div>
				</div>
			</div>
			<footer className="auth-foot">one-tree · 多智能体协同学习系统</footer>
		</main>
	);
}
