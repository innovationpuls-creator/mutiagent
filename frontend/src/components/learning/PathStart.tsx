import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { fetchProfileDashboard } from "../../api/profile";
import { fetchPendingDraft, type PendingDraft } from "../../api/studentState";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { useModelConfig } from "../../contexts/ModelConfigContext";
import { buildLearningPathGenerationDraft } from "../../onboarding/learningPathFlow";
import { modelSettingsPath } from "../models/modelPaths";
import { Button } from "../ui/Button";
import { FeedbackState } from "../ui/FeedbackState";
import { usePlanningRunning } from "./usePlanningRunning";
import "./path-start.css";

interface Readiness {
	/** null：没读到，按已有画像处理，由对话里的智能体再判断。 */
	hasProfile: boolean | null;
	draft: PendingDraft | null;
}

/** 测验页不显示对话框，先回到学习路径页再打开。 */
function useOpenChat() {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	return (open: () => void) => {
		if (pathname.startsWith("/forest")) navigate("/branch");
		open();
	};
}

/** 把班级培养方案里的一门课排进学习路径：文字填进输入框，由学生自己发送。 */
export function useAddToPath() {
	const { openWithDraft } = useAiWidget();
	const openChat = useOpenChat();
	return (courseName: string) =>
		openChat(() =>
			openWithDraft(`把班级培养方案里的《${courseName}》排进我的学习路径`),
		);
}

function useReadiness(planning: boolean): Readiness | null {
	const { token } = useAuth();
	const { widgetState } = useAiWidget();
	const chatOpen = widgetState === "EXPANDED";
	const [readiness, setReadiness] = useState<Readiness | null>(null);
	// 对话收起、规划结束后重读：画像或草案可能刚在对话里完成。
	useEffect(() => {
		if (!token || chatOpen || planning) return;
		let cancelled = false;
		void Promise.all([
			fetchProfileDashboard(token)
				.then((data) => data.hasCompleteProfile === true)
				.catch(() => null),
			fetchPendingDraft(token).catch(() => null),
		]).then(([hasProfile, draft]) => {
			if (!cancelled) setReadiness({ hasProfile, draft });
		});
		return () => {
			cancelled = true;
		};
	}, [token, chatOpen, planning]);
	return readiness;
}

function useNextStep({ hasProfile, draft }: Readiness) {
	const { user } = useAuth();
	const navigate = useNavigate();
	const { pathname, search } = useLocation();
	const { needsSetup } = useModelConfig();
	const { openWithMessage, openSession, setWidgetState } = useAiWidget();
	const openChat = useOpenChat();
	if (needsSetup)
		return {
			label: "先配置模型",
			hint: "生成学习路径要用到 AI。先配置你自己的模型，再回来继续。",
			run: () =>
				navigate(
					`${modelSettingsPath(user?.role)}?return=${encodeURIComponent(pathname + search)}`,
				),
		};
	if (draft)
		return {
			label: "继续确认课程草案",
			hint: `${draft.gradeName}的课程草案有 ${draft.courseTitles.length} 门课，确认后生成学习路径。`,
			run: () => openChat(() => openSession(draft.sessionId)),
		};
	if (hasProfile === false)
		return {
			label: "完善学习画像",
			hint: "先回答几个问题完成学习画像，再生成学习路径。",
			run: () => openChat(() => setWidgetState("EXPANDED")),
		};
	return {
		label: "生成学习路径",
		hint: "先出一份课程草案，你确认后才会生成学习路径。",
		run: () =>
			openChat(() => openWithMessage(buildLearningPathGenerationDraft())),
	};
}

function ReadyPathStart({
	title,
	readiness,
}: {
	title: string;
	readiness: Readiness;
}) {
	const step = useNextStep(readiness);
	return (
		<FeedbackState
			className="path-start"
			variant="empty"
			title={title}
			description={step.hint}
			actions={<Button onClick={step.run}>{step.label}</Button>}
		/>
	);
}

/** 还没有课程时的空状态：直接给出当前该做的那一步。 */
export function PathStart({ title }: { title: string }) {
	const planning = usePlanningRunning();
	const readiness = useReadiness(planning);
	const openChat = useOpenChat();
	const { setWidgetState } = useAiWidget();
	if (planning)
		return (
			<FeedbackState
				className="path-start"
				variant="loading"
				title="正在规划课程"
				description="可以去别的页面，完成后这里会自动更新。"
				actions={
					<Button
						variant="secondary"
						onClick={() => openChat(() => setWidgetState("EXPANDED"))}
					>
						查看进度
					</Button>
				}
			/>
		);
	if (!readiness)
		return (
			<FeedbackState className="path-start" variant="loading" title={title} />
		);
	return <ReadyPathStart title={title} readiness={readiness} />;
}
