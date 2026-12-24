import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import type { FormEvent } from "react";
import { useCallback, useState } from "react";
import { useVerb } from "../../lib/motion";
import type {
	AuthEntry,
	AuthMode,
	AuthResponse,
	RegisterPayload,
} from "../../types/auth";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_RE = /^1[3-9]\d[\s]?\d{4}[\s]?\d{4}$/;
const IDENTIFIER_HINT = "请输入有效的邮箱或手机号（11 位中国大陆手机号）";

function validateIdentifier(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed) return null;
	if (EMAIL_RE.test(trimmed) || PHONE_RE.test(trimmed)) return null;
	return IDENTIFIER_HINT;
}

interface AuthPanelProps {
	busy: boolean;
	entry: AuthEntry;
	mode: AuthMode;
	result: AuthResponse | null;
	error: string | null;
	onEntryChange(entry: AuthEntry): void;
	onModeChange(mode: AuthMode): void;
	onLogin(account: string, password: string): Promise<void>;
	onRegister(payload: RegisterPayload): Promise<void>;
}

const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

const initialFields = {
	account: IS_DEMO_MODE ? "demo@onetree.local" : "",
	password: IS_DEMO_MODE ? "demo123456" : "",
	username: "",
	identifier: "",
	confirmPassword: "",
	school: "",
	major: "",
	className: "",
};

const tabs: { value: AuthMode; label: string }[] = [
	{ value: "login", label: "登录" },
	{ value: "register", label: "注册" },
];

const entries: { value: AuthEntry; label: string }[] = [
	{ value: "student", label: "学生" },
	{ value: "admin", label: "管理员" },
];

export function AuthPanel(props: AuthPanelProps) {
	// 共享滑块在选项之间滑动：travel 动词（减少动效时只换位不过渡）。
	const pillTransition = useVerb("travel").enter;

	if (props.result) {
		return <SuccessPanel result={props.result} />;
	}

	const isLogin = props.mode === "login";

	return (
		<section className="auth-glass-panel" aria-label="登录注册">
			<div className="auth-pill-tabs" role="tablist" aria-label="账号入口">
				{tabs.map((tab) => (
					<button
						key={tab.value}
						className="auth-pill-tab"
						type="button"
						role="tab"
						aria-selected={props.mode === tab.value}
						onClick={() => props.onModeChange(tab.value)}
					>
						<span className="auth-pill-label">{tab.label}</span>
						{props.mode === tab.value ? (
							<motion.span
								className="auth-pill-active"
								layoutId="auth-pill-active"
								transition={pillTransition}
							/>
						) : null}
					</button>
				))}
			</div>

			<div className="auth-card-head">
				<h2>{isLogin ? "欢迎回来" : "创建账号"}</h2>
				<p>
					{isLogin
						? "登录后继续你的学习路径。"
						: "注册后先和画像智能体聊几句，再生成你的学习路径。"}
				</p>
			</div>

			<div className="auth-entry-row">
				<span id="auth-entry-label">身份</span>
				<div
					className="auth-entry-tabs"
					role="tablist"
					aria-label="登录身份"
					aria-describedby="auth-entry-label"
				>
					{entries.map((entry) => (
						<button
							key={entry.value}
							className="auth-entry-tab"
							type="button"
							role="tab"
							aria-selected={props.entry === entry.value}
							onClick={() => props.onEntryChange(entry.value)}
						>
							{props.entry === entry.value ? (
								<motion.span
									className="auth-entry-active"
									layoutId="auth-entry-active"
									transition={pillTransition}
								/>
							) : null}
							<span className="auth-entry-label">{entry.label}</span>
						</button>
					))}
				</div>
			</div>

			<AuthForm {...props} />
		</section>
	);
}

function AuthForm({
	busy,
	entry,
	error,
	mode,
	onLogin,
	onRegister,
}: Omit<AuthPanelProps, "result" | "onModeChange" | "onEntryChange">) {
	const [fields, setFields] = useState(initialFields);
	const [identifierError, setIdentifierError] = useState<string | null>(null);
	const reveal = useVerb("reveal");

	const fieldKey = mode === "login" ? "account" : ("identifier" as const);
	const fieldValue = fields[fieldKey];

	const setField = (key: keyof typeof initialFields, value: string) => {
		setFields((current) => ({ ...current, [key]: value }));
	};

	const validateAndSetError = useCallback((value: string) => {
		const err = validateIdentifier(value);
		setIdentifierError(err);
		return err;
	}, []);

	const handleBlur = useCallback(() => {
		validateAndSetError(fieldValue);
	}, [validateAndSetError, fieldValue]);

	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		// 请求进行中不再重复提交（连点或回车重复触发会发出多次注册/登录请求）
		if (busy) return;
		const err = validateAndSetError(fieldValue);
		if (err) return;

		if (mode === "login") {
			void onLogin(fields.account, fields.password);
			return;
		}
		void onRegister({
			username: fields.username,
			identifier: fields.identifier,
			password: fields.password,
			confirmPassword: fields.confirmPassword,
			role: entry,
			school: fields.school,
			major: fields.major,
			className: fields.className,
		});
	};

	const fieldReveal = {
		initial: reveal.pose({ opacity: 0, y: 12 }),
		animate: { opacity: 1, y: 0 },
		exit: { ...reveal.pose({ opacity: 0, y: -8 }), transition: reveal.exit },
		transition: reveal.enter,
	};

	return (
		<form className="auth-form-glass" onSubmit={submit}>
			<AnimatePresence mode="popLayout" initial={false}>
				{mode === "register" ? (
					<motion.div key="username" layout {...fieldReveal}>
						<TextField
							label="用户名"
							name="username"
							autoComplete="name"
							value={fields.username}
							onChange={(event) => setField("username", event.target.value)}
							minLength={1}
							required
						/>
					</motion.div>
				) : null}

				<motion.div key="identifier" layout {...fieldReveal}>
					<TextField
						label={mode === "login" ? "账号" : "账号（邮箱或手机号）"}
						name={mode === "login" ? "account" : "identifier"}
						autoComplete={mode === "login" ? "username" : "email"}
						value={fieldValue}
						onChange={(event) => setField(fieldKey, event.target.value)}
						onBlur={handleBlur}
						minLength={3}
						required
						aria-invalid={identifierError ? "true" : undefined}
					/>
					{identifierError ? (
						<p className="auth-field-error">{identifierError}</p>
					) : null}
				</motion.div>

				<motion.div
					key="password"
					layout
					className={mode === "register" ? "auth-field-half" : undefined}
					{...fieldReveal}
				>
					<TextField
						label={mode === "login" ? "密码" : "设置密码"}
						name="password"
						type="password"
						autoComplete={
							mode === "login" ? "current-password" : "new-password"
						}
						value={fields.password}
						onChange={(event) => setField("password", event.target.value)}
						minLength={6}
						required
					/>
				</motion.div>

				{mode === "register" ? (
					<>
						<motion.div
							key="confirmPassword"
							layout
							className="auth-field-half"
							{...fieldReveal}
						>
							<TextField
								label="确认密码"
								name="confirmPassword"
								type="password"
								autoComplete="new-password"
								value={fields.confirmPassword}
								onChange={(event) =>
									setField("confirmPassword", event.target.value)
								}
								minLength={6}
								required
							/>
						</motion.div>
						<motion.div key="school" layout {...fieldReveal}>
							<TextField
								label="学校"
								name="school"
								autoComplete="organization"
								value={fields.school}
								onChange={(event) => setField("school", event.target.value)}
								minLength={1}
								required
							/>
						</motion.div>
						<motion.div
							key="major"
							layout
							className="auth-field-half"
							{...fieldReveal}
						>
							<TextField
								label="专业"
								name="major"
								autoComplete="organization-title"
								value={fields.major}
								onChange={(event) => setField("major", event.target.value)}
								minLength={1}
								required
							/>
						</motion.div>
						<motion.div
							key="className"
							layout
							className="auth-field-half"
							{...fieldReveal}
						>
							<TextField
								label="班级"
								name="className"
								value={fields.className}
								onChange={(event) => setField("className", event.target.value)}
								minLength={1}
								required
							/>
						</motion.div>
					</>
				) : null}
			</AnimatePresence>

			{error ? <p className="auth-error">{error}</p> : null}

			<Button
				type="submit"
				loading={busy}
				icon={<ArrowRight aria-hidden="true" />}
			>
				{mode === "login" ? "进入系统" : "完成注册"}
			</Button>
		</form>
	);
}

function SuccessPanel({ result }: { result: AuthResponse }) {
	const reveal = useVerb("reveal");
	return (
		<motion.div
			className="auth-glass-panel auth-success"
			aria-label="登录成功"
			initial={reveal.pose({ opacity: 0, scale: 0.96 })}
			animate={{ opacity: 1, scale: 1 }}
			transition={reveal.enter}
		>
			<CheckCircle2 aria-hidden="true" className="success-icon" />
			<h2>登录成功</h2>
			<p>{result.user.username}，正在进入学习首页…</p>
		</motion.div>
	);
}
