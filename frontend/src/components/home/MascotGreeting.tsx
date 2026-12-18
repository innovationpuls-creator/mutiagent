import { Mascot } from "../brand/Mascot";
import type { CourseProgress } from "./courseProgress";
import { greetingFor } from "./todayStepsModel";

/**
 * 萌芽侧栏顶部：AI 角色和一句跟着学习状态变化的话（借鉴 Duolingo 角色的情绪反馈）。
 * 这句话只是陪伴，真正的下一步在左边的时间线里，所以只给视觉、不抢焦点。
 */
export function MascotGreeting({
	progress,
	username,
}: {
	progress: CourseProgress | null;
	username: string;
}) {
	const greeting = greetingFor(progress);
	return (
		<figure className="mascot-greeting">
			<Mascot mode={greeting.mood} size="md" className="mascot-greeting-body" />
			<figcaption className="mascot-greeting-bubble">
				<span className="mascot-greeting-name">{username}，</span>
				{greeting.text}
			</figcaption>
		</figure>
	);
}
