import { motion } from "framer-motion";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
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
import { AuthPanel } from "./AuthPanel";
import { LoginHero } from "./LoginHero";
import "../home/BlankPage.css";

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
	const [mode, setMode] = useState<AuthMode>("login");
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
		<main className="home-page auth-page">
			<div className="home-ambient-sun" aria-hidden="true" />
			<div className="home-paper-canvas" aria-hidden="true" />
			<div className="auth-layout">
				<LoginHero />

				<section className="auth-right-surface">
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
				</section>
			</div>
		</main>
	);
}
