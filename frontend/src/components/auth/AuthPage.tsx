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
	OAuthProvider,
	RegisterPayload,
} from "../../types/auth";
import { AuthPanel } from "./AuthPanel";
import { MultiAgentHero } from "./MultiAgentHero";
import { OAuthStatusDialog } from "./OAuthStatusDialog";
import { QQIcon, XuexitongIcon } from "./ProviderIcons";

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
	const [oauthProvider, setOAuthProvider] = useState<OAuthProvider | null>(
		null,
	);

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
			setOAuthProvider(null);
		}
	};

	const handleOAuth = (provider: OAuthProvider) => {
		setOAuthProvider(provider);
	};

	return (
		<main className="auth-page">
			<MultiAgentHero />

			<section className="auth-right-surface">
				<motion.div
					className="auth-panel-wrapper"
					// 首屏进入：减少动效时直接就位（连淡入也不做）。
					initial={reveal.allowTransform ? { opacity: 0, y: 20 } : false}
					animate={reveal.pose({ opacity: 1, y: 0 })}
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

					{!result && (
						<div className="auth-pills-row">
							<button
								type="button"
								className="provider-pill qq"
								aria-label="QQ 登录"
								onClick={() => handleOAuth("qq")}
							>
								<span className="pill-icon" aria-hidden="true">
									<QQIcon className="pill-icon-svg" />
								</span>
								<span className="pill-text">QQ 登录</span>
							</button>
							<button
								type="button"
								className="provider-pill xuexitong"
								aria-label="学习通登录"
								onClick={() => handleOAuth("xuexitong")}
							>
								<span className="pill-icon" aria-hidden="true">
									<XuexitongIcon className="pill-icon-svg" />
								</span>
								<span className="pill-text">学习通登录</span>
							</button>
						</div>
					)}
				</motion.div>
			</section>

			<OAuthStatusDialog
				open={Boolean(oauthProvider)}
				provider={oauthProvider}
				onClose={() => setOAuthProvider(null)}
			/>
		</main>
	);
}
