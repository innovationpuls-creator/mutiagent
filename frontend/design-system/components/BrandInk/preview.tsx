// @card group="品牌" page height=384 subtitle="深墨块、哑光面、舞台字号"
import { Button } from "onetree";

export default function Preview() {
	return (
		<div className="pv ink-page">
			<div className="stage-tint" data-tone="warm" aria-hidden="true" />
			<div>
				<p className="stage-eyebrow">
					第 3 章　<em>还差一次测验</em>
				</p>
				<p className="stage-head">今天学完极限与连续</p>
				<p className="stage-lead">做完 5 道题，这一章就算学完。</p>
			</div>
			<div className="ink-cols">
				<section className="brand-ink ink-block">
					<p className="stage-eyebrow">现在要做的</p>
					<p className="stage-lead">章节测验，大约 8 分钟</p>
					<Button>开始测验</Button>
				</section>
				<section className="brand-matte ink-matte">
					<p className="h5">学习画像</p>
					<p className="pv-note">
						哑光面放课程图标、画像这类品牌物件，不放正文卡片。
					</p>
				</section>
			</div>
		</div>
	);
}
