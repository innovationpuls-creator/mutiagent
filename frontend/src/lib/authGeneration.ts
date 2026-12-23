/**
 * 认证世代：每次登录、换账号或退出都开始新的一代，上一代的信号随即中止。
 * 异步操作在发起时取一次，回来后看它有没有中止，就知道还是不是同一次登录。
 */
let current = new AbortController();
let currentToken: string | null | undefined;
/** 凭证已经不是当前登录的：固定用同一个信号，可以安全放进 hook 依赖。 */
const STALE = AbortSignal.abort();

export function advanceAuthGeneration(token: string | null): void {
	const previous = current;
	current = new AbortController();
	currentToken = token;
	previous.abort();
}

/** 取当前世代；给了 token 而它不属于当前登录时，返回已中止的信号。 */
export function captureAuthGeneration(token?: string | null): AbortSignal {
	const isCurrent =
		token === undefined || currentToken === undefined || token === currentToken;
	return isCurrent ? current.signal : STALE;
}
