// @card group="品牌" height=344 subtitle="课程封面：每门课一种颜色的弧线，加一枚线条图标"
import { Atom, Code, Dna, Landmark, Lock, Sigma } from "lucide-react";
import { CoverArt, coverSeed } from "onetree";

const TONES = [
	["coral", "高等数学", Sigma],
	["sky", "程序设计", Code],
	["sage", "生物统计", Dna],
	["plum", "大学物理", Atom],
	["sand", "中国近代史", Landmark],
	["mist", "还没解锁", Lock],
] as const;

export default function Preview() {
	return (
		<div className="pv cover-grid">
			{TONES.map(([tone, name, Icon]) => (
				<figure key={tone}>
					<CoverArt tone={tone} seed={coverSeed(name)} className="cover-box">
						<Icon />
					</CoverArt>
					<figcaption className="cover-name">
						<CoverArt tone={tone} size="mark" seed={0} className="cover-dot">
							<Icon />
						</CoverArt>
						{name}
					</figcaption>
				</figure>
			))}
		</div>
	);
}
