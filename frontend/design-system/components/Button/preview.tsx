// @card group="操作" height=172 subtitle="主、次、文字、危险、图标、深色，三档尺寸"
import { ChevronRight } from "lucide-react";
import { Button } from "onetree";

export default function Preview() {
	return (
		<div className="pv">
			<div className="pv-row">
				<Button>生成本章内容</Button>
				<Button variant="secondary">章节测验</Button>
				<Button variant="ghost">稍后再说</Button>
				<Button variant="danger">删除课程</Button>
				<Button variant="icon" aria-label="下一节" icon={<ChevronRight />} />
				<Button variant="dark">查看依据</Button>
			</div>
			<div className="pv-row">
				<Button variant="dark" size="lg">
					开始测验
				</Button>
				<Button size="sm">继续学习</Button>
				<Button size="sm" variant="secondary">
					换一个来源
				</Button>
				<Button loading>生成本章内容</Button>
				<Button disabled>提交测验</Button>
				<span className="pv-note">还有 2 题没有作答</span>
			</div>
		</div>
	);
}
