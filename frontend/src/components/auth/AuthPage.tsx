import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { authApi as defaultAuthApi } from "../../api/auth";
import { useAuth } from "../../contexts/AuthContext";
import { requestTurn, useVerb } from "../../lib/motion";
import type {
	AuthApi,
	AuthEntry,
	AuthMode,
	AuthResponse,
	RegisterPayload,
} from "../../types/auth";
import { Mascot } from "../brand/Mascot";
import { WarmField } from "../brand/WarmField";
import { AuthPanel } from "./AuthPanel";
import { useMascotWatch } from "./useMascotWatch";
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
	const mascot = useMascotWatch({ error, done: result !== null });

	const runAuth = async (action: () => Promise<AuthResponse>) => {
		setBusy(true);
		setError(null);
		mascot.resetTouched();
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
			<WarmField variant="quiet" />
			<header className="auth-top">
				<Link className="lp-brand-mark" to="/" aria-label="one-tree 首页">
					<img src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
					one-tree
				</Link>
				<Link className="auth-back" to="/">
					<ArrowLeft size={16} aria-hidden="true" />
					返回首页
				</Link>
			</header>

			<div className="auth-center">
				<h1 className="sr-only">
					one-tree {mode === "register" ? "注册" : "登录"}
				</h1>
				<div className="auth-right-surface" ref={mascot.ref}>
					<Mascot
						className="auth-mascot"
						size="md"
						mode={mascot.mode}
						lookAt={mascot.lookAt}
					/>
					<motion.div
						className="auth-panel-wrapper"
						// 首屏进入：减少动效时直接就位（连淡入也不做）；换页过渡中挂载时也直接就位。
						initial={
							reveal.allowTransform ? reveal.pose({ opacity: 0, y: 20 }) : false
						}
						animate={{ opacity: 1, y: 0 }}
						transition={reveal.enter}
					>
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
		</main>
	);
}
