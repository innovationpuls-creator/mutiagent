// @card group="表单" height=440 subtitle="单行、多行、下拉，含出错和禁用"
import { SelectField, TextAreaField, TextField } from "onetree";
import { useState } from "react";

export default function Preview() {
	const [mail, setMail] = useState("linxi@");
	const wrong = !/^\S+@\S+\.\S+$/.test(mail);
	return (
		<div className="pv field-grid">
			<TextField label="昵称" name="nick" placeholder="怎么称呼你" />
			<TextField
				label="邮箱"
				name="mail"
				value={mail}
				onChange={(e) => setMail(e.target.value)}
				errorMessage={wrong ? "邮箱不完整，补上 @ 后面的部分" : undefined}
			/>
			<SelectField label="年级" name="grade" defaultValue="2">
				<option value="1">大一</option>
				<option value="2">大二</option>
				<option value="3">大三</option>
			</SelectField>
			<TextField
				label="学号"
				name="sid"
				disabled
				defaultValue="20250316"
				helperText="由学校提供，不能修改"
			/>
			<TextAreaField
				label="想重点学什么"
				name="focus"
				rows={2}
				placeholder="例如：多讲讲极限的几何意义"
				wrapperClassName="field-wide"
			/>
		</div>
	);
}
