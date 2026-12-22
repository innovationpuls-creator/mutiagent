import { useAuth } from "../../contexts/AuthContext";
import { branchPathKey, isActive, useActionState } from "../../lib/ai-action";

/** 对话里正在整理课程草案或生成学习路径：页面显示进度，不再请学生确认一次。 */
export function usePlanningRunning(): boolean {
	const { user } = useAuth();
	const phase = useActionState(branchPathKey(user?.uid ?? "anonymous"))?.phase;
	return phase !== undefined && isActive(phase);
}
