import type { PendingDraft } from "../../api/studentState";
import { Button } from "../ui/Button";

interface DraftConfirmBarProps {
	status: PendingDraft["status"];
	onReply: (text: string) => void;
}

/** 当前对话里有一份等学生确认的课程草案：不用自己打字，点一下就能继续。 */
export function DraftConfirmBar({ status, onReply }: DraftConfirmBarProps) {
	if (status === "risk_pending") {
		return (
			<div className="composer-path-actions">
				<p>继续会删除上面列出的内容，删除后不能恢复。</p>
				<Button size="sm" variant="secondary" onClick={() => onReply("先不改")}>
					先不改
				</Button>
				<Button size="sm" onClick={() => onReply("确认删除并继续")}>
					确认删除并继续
				</Button>
			</div>
		);
	}
	return (
		<div className="composer-path-actions">
			<p>确认后生成学习路径。想调整课程，直接在下面说明。</p>
			<Button size="sm" onClick={() => onReply("可以，确认生成")}>
				确认并生成学习路径
			</Button>
		</div>
	);
}
