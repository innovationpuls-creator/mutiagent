import { KeyRound, Settings2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { ApiErrorCode } from "../../api/http";
import { useAuth } from "../../contexts/AuthContext";
import { useModelConfig } from "../../contexts/ModelConfigContext";
import { currentReturnPath } from "../../lib/unsentMessage";
import { modelSettingsPath } from "./modelPaths";
import "./model-config-shared.css";

export interface ModelErrorInfo {
	errorCode?: ApiErrorCode | string | null;
	provider?: string | null;
}

export function isModelGuidanceError(
	info: ModelErrorInfo | null | undefined,
): info is ModelErrorInfo {
	return (
		info?.errorCode === "MODEL_NOT_CONFIGURED" ||
		info?.errorCode === "MODEL_OAUTH_EXPIRED" ||
		info?.errorCode === "MODEL_CAPABILITY_MISMATCH"
	);
}

/** Pulls guidance-relevant fields from SessionStreamError / ApiRequestError-like objects. */
export function modelErrorInfo(error: unknown): ModelErrorInfo | null {
	if (!error || typeof error !== "object") return null;
	const candidate = error as { errorCode?: unknown; provider?: unknown };
	const info: ModelErrorInfo = {
		errorCode:
			typeof candidate.errorCode === "string" ? candidate.errorCode : null,
		provider:
			typeof candidate.provider === "string" ? candidate.provider : null,
	};
	return isModelGuidanceError(info) ? info : null;
}

export function ModelGuidanceCard({
	info,
	returnTo,
}: {
	info: ModelErrorInfo;
	/** 配置好以后回到哪里；默认是当前页面。 */
	returnTo?: string;
}) {
	const { user } = useAuth();
	const { config, catalog } = useModelConfig();
	const path = modelSettingsPath(user?.role);
	const returnParam = `return=${encodeURIComponent(returnTo ?? currentReturnPath())}`;

	if (info.errorCode === "MODEL_OAUTH_EXPIRED") {
		const providerId = info.provider ?? "";
		const providerName =
			config?.providers.find((p) => p.provider_id === providerId)
				?.display_name ||
			catalog.find((p) => p.id === providerId)?.name ||
			providerId ||
			"模型厂商";
		const target = providerId
			? `${path}?reauth=${encodeURIComponent(providerId)}&${returnParam}`
			: `${path}?${returnParam}`;
		return (
			<div className="mgc" role="alert" data-code="MODEL_OAUTH_EXPIRED">
				<KeyRound aria-hidden="true" size={18} />
				<div className="mgc-body">
					<strong>「{providerName}」的授权已失效</strong>
					<p>请重新登录该厂商，授权完成后即可继续使用。</p>
				</div>
				<Link className="mgc-action" to={target}>
					重新登录 {providerName}
				</Link>
			</div>
		);
	}

	const mismatch = info.errorCode === "MODEL_CAPABILITY_MISMATCH";
	return (
		<div className="mgc" role="alert" data-code={info.errorCode}>
			<Settings2 aria-hidden="true" size={18} />
			<div className="mgc-body">
				<strong>
					{mismatch ? "当前模型缺少所需能力" : "先配置模型，才能使用 AI"}
				</strong>
				<p>
					{mismatch
						? "请在模型配置中为当前功能绑定支持所需能力的模型。"
						: "AI 功能使用你自己的模型账号。添加 API Key 或登录授权后，可以返回这里继续。"}
				</p>
			</div>
			<Link className="mgc-action" to={`${path}?${returnParam}`}>
				去配置模型
			</Link>
		</div>
	);
}
