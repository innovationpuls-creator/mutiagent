// @card group="版式" page height=590 subtitle="幻灯片：封面、大数字、弧线上的几件事、深墨讲图、结尾"
import { Mascot } from "onetree";

const WRONG = 68;

/** 左右极限不相等的函数：两段曲线在同一处断开。 */
function Jump() {
	return (
		<svg viewBox="0 0 900 640" role="img" aria-label="左右极限不相等的函数图像">
			<g fill="none" strokeLinecap="round">
				<path
					d="M20 560H880M450 620V20"
					stroke="var(--color-text-muted)"
					strokeWidth={3}
				/>
				<path
					d="M40 500C180 500 320 470 450 390"
					stroke="var(--color-primary)"
					strokeWidth={12}
				/>
				<path
					d="M450 190C560 120 700 96 860 92"
					stroke="var(--color-text-primary)"
					strokeWidth={12}
				/>
			</g>
			<circle cx={450} cy={390} r={16} fill="var(--color-primary)" />
			<circle
				cx={450}
				cy={190}
				r={15}
				fill="var(--ink-panel, oklch(24% 0.03 240))"
				stroke="var(--color-text-primary)"
				strokeWidth={7}
			/>
			<g fontSize={40} fill="var(--color-text-primary)">
				<text x={90} y={450}>
					左极限
				</text>
				<text x={640} y={180}>
					右极限
				</text>
			</g>
		</svg>
	);
}

/** 并列的三件事各配一张小图：点靠近一条线、两段靠近同一个空点、一笔画过去。 */
const SKETCH = {
	sequence: (
		<>
			<path d="M10 40H290" strokeDasharray="4 14" />
			{[128, 92, 72, 60, 52, 47, 44].map((y, i) => (
				<circle key={y} cx={30 + i * 40} cy={y} r={8} fill="currentColor" />
			))}
		</>
	),
	limit: (
		<>
			<path d="M10 130C70 124 108 104 138 78M162 62C196 40 240 26 290 24" />
			<circle cx={150} cy={70} r={13} />
		</>
	),
	continuous: (
		<>
			<path d="M10 130C90 124 170 40 290 24" />
			<circle cx={156} cy={70} r={10} fill="currentColor" />
		</>
	),
};
const Sketch = ({ of }: { of: keyof typeof SKETCH }) => (
	<svg
		viewBox="0 0 300 150"
		fill="none"
		stroke="currentColor"
		strokeWidth={6}
		strokeLinecap="round"
		aria-hidden="true"
	>
		{SKETCH[of]}
	</svg>
);

export default function Preview() {
	return (
		<div className="slides">
			<section className="slide field">
				<div className="slide-cover">
					<h1 className="field-title">极限与连续</h1>
					<p className="slide-lead">高等数学第 3 章，40 分钟</p>
				</div>
				<div className="field-walker" data-at="10">
					<Mascot size="lg" look="left" still />
				</div>
			</section>
			<section className="slide">
				<div className="slide-split" data-wide="start">
					<div>
						<p className="slide-number">{WRONG}</p>
						<h2>
							<span className="phrase">100 道错题里，</span>
							<span className="phrase">68 道错在左右极限</span>
						</h2>
					</div>
					<div className="slide-dots" aria-hidden="true">
						{Array.from({ length: 100 }, (_, i) => (
							<i key={String(i)} data-on={i < WRONG ? "" : undefined} />
						))}
					</div>
				</div>
				<p className="slide-note">示例数据</p>
			</section>
			<section className="slide field" data-shape="arch">
				<h2>学完这一章要会三件事</h2>
				<ol className="field-path">
					<li data-at="5">
						<b>求数列极限</b>
						<small>用定义和夹逼准则</small>
						<Sketch of="sequence" />
					</li>
					<li data-at="10">
						<b>判断函数极限</b>
						<small>比较左极限和右极限</small>
						<Sketch of="limit" />
					</li>
					<li data-at="15">
						<b>判断连续</b>
						<small>极限值等于函数值</small>
						<Sketch of="continuous" />
					</li>
				</ol>
			</section>
			<section className="slide brand-ink">
				<div className="slide-split">
					<div className="slide-main">
						<h2>
							<span className="phrase">左右极限不相等，</span>
							<span className="phrase">极限就不存在</span>
						</h2>
						<p>从左边靠近，停在下面的点。</p>
						<p>从右边靠近，停在上面的点。</p>
					</div>
					<Jump />
				</div>
			</section>
			<section className="slide field" data-mood="gold">
				<div className="slide-cover">
					<h2 className="field-title">做 5 道练习</h2>
					<p className="slide-lead">先画图，再计算</p>
				</div>
				<div className="field-walker" data-at="8">
					<Mascot size="lg" mode="happy" still />
				</div>
			</section>
		</div>
	);
}
