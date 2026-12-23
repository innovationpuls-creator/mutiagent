/**
 * 正在进行的对话轮次。学生离开带助手的页面时这一轮不停（生成路径、大纲要几十秒），
 * 中途回来的新对话框先等它结束再读会话，否则会读到还没有这条消息的旧内容。
 */
const running = new Map<string, Promise<void>>();

/** 登记一轮；返回的函数在这一轮结束时调用。 */
export function trackRunningTurn(sessionId: string): () => void {
	let finish = () => {};
	const done = new Promise<void>((resolve) => {
		finish = resolve;
	});
	running.set(sessionId, done);
	return () => {
		if (running.get(sessionId) === done) running.delete(sessionId);
		finish();
	};
}

export function runningTurn(sessionId: string): Promise<void> | undefined {
	return running.get(sessionId);
}
