import { useEffect, useState } from "react";
import { PageLoadError } from "../../lib/lazyPage";
import { reloadOnce, reloadWhenReachable } from "../../lib/pageRecovery";
import { Button } from "./Button";
import { FeedbackState } from "./FeedbackState";

const UNREACHABLE = "现在连不上服务器。请检查网络，连上后再点“重新加载”。";
const LOAD_FAILED =
	"可能是网络中断过，或网站刚更新。点“重新加载”再试一次；也可以先去别的页面。";
const RENDER_FAILED =
	"这个页面显示时出了错。点“重新加载”再试一次；仍然不行时，请先使用别的页面，并告诉管理员。";

/** “重新加载”按钮的状态：先确认连得上服务器，连不上就留在原页并说明。 */
function useReload() {
	const [busy, setBusy] = useState(false);
	const [unreachable, setUnreachable] = useState(false);
	const reload = async () => {
		setBusy(true);
		setUnreachable(!(await reloadWhenReachable()));
		setBusy(false);
	};
	return { busy, unreachable, reload: () => void reload() };
}

interface PageErrorProps {
	error: unknown;
	/** 导航没有显示出来时，另给一个回首页的链接。 */
	standalone?: boolean;
}

/** 全站唯一的错误页：页面代码没取到、或页面渲染出错时，代替那一页显示。 */
export function PageError({ error, standalone = false }: PageErrorProps) {
	const isLoadFailure = error instanceof PageLoadError;
	const [recovering, setRecovering] = useState(isLoadFailure);
	const { busy, unreachable, reload } = useReload();

	useEffect(() => {
		if (!isLoadFailure) return;
		const leaving = new AbortController();
		void reloadOnce(leaving.signal).then((reloading) => {
			if (!reloading && !leaving.signal.aborted) setRecovering(false);
		});
		return () => leaving.abort();
	}, [isLoadFailure]);

	const description = isLoadFailure ? LOAD_FAILED : RENDER_FAILED;
	return (
		<div className="page-error">
			{recovering ? (
				<FeedbackState variant="loading" title="正在重新加载页面…" />
			) : (
				<FeedbackState
					variant="error"
					title={isLoadFailure ? "页面没有加载成功" : "页面显示出错"}
					description={unreachable ? UNREACHABLE : description}
					actions={
						<>
							<Button onClick={reload} loading={busy}>
								重新加载
							</Button>
							{standalone && (
								<a
									className="button button-secondary"
									href={import.meta.env.BASE_URL}
								>
									回到首页
								</a>
							)}
						</>
					}
				/>
			)}
		</div>
	);
}

/** AI 对话自己没加载出来：页面照常用，右下角说明并给出重新加载。 */
export function WidgetError() {
	const { busy, unreachable, reload } = useReload();
	return (
		<div className="widget-error" role="alert">
			<p>{unreachable ? UNREACHABLE : "AI 对话没有加载成功。"}</p>
			<Button size="sm" variant="secondary" onClick={reload} loading={busy}>
				重新加载
			</Button>
		</div>
	);
}
