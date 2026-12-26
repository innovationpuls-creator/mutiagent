// @card group="内容" page height=256 subtitle="一层表面，行间细线"
import { Button, StatusBadge } from "onetree";

const ROWS = [
	["极限与连续", "3 小节", "学完了", "success"],
	["导数与微分", "4 小节", "正在学", "accent"],
	["中值定理", "3 小节", "未开始", "neutral"],
] as const;

export default function Preview() {
	return (
		<div className="pv">
			<div className="data-table">
				<table className="data-table-grid table-cols">
					<thead>
						<tr className="data-table-row data-table-head">
							<th scope="col">章节</th>
							<th scope="col">内容</th>
							<th scope="col">状态</th>
							<th scope="col">操作</th>
						</tr>
					</thead>
					<tbody>
						{ROWS.map(([name, parts, state, tone]) => (
							<tr className="data-table-row" key={name}>
								<td>{name}</td>
								<td>{parts}</td>
								<td>
									<StatusBadge tone={tone}>{state}</StatusBadge>
								</td>
								<td>
									<Button size="sm" variant="ghost" aria-label={`编辑${name}`}>
										编辑
									</Button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	);
}
