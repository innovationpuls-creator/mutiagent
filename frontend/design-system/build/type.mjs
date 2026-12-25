/** 字体栈与字号档位。字号从 tokens.css 的 --text-* 换算；行高、字重按 docs/ui-design/02 与 16。 */
export const TYPE_FAMILIES = {
	brand: '"Caveat", "LXGW WenKai", cursive',
	heading: '"LXGW WenKai", serif',
	body: '"LXGW WenKai", serif',
	mono: '"LXGW WenKai Mono", "LXGW WenKai", ui-monospace, monospace',
};

export const TYPE_GROUPS = [
	{
		name: "标题",
		family: "heading",
		styles: [
			{
				name: "display",
				from: "text-display",
				lineHeight: "1.1",
				fontWeight: 500,
				usage: "Hero 大标题；移动端 48px。",
			},
			{
				name: "h1",
				from: "text-h1",
				lineHeight: "1.2",
				fontWeight: 500,
				usage: "页面标题；移动端 32px。",
			},
			{
				name: "h2",
				from: "text-h2",
				lineHeight: "1.3",
				fontWeight: 500,
				usage: "区块标题；移动端 26px。",
			},
			{
				name: "h3",
				from: "text-h3",
				lineHeight: "1.35",
				fontWeight: 500,
				usage: "卡片标题；移动端 20px。",
			},
			{
				name: "h4",
				from: "text-h4",
				lineHeight: "1.4",
				fontWeight: 400,
				usage: "子章节标题。",
			},
			{
				name: "h5",
				from: "text-h5",
				lineHeight: "1.4",
				fontWeight: 400,
				usage: "列表标题。",
			},
			{
				name: "h6",
				from: "text-h6",
				lineHeight: "1.4",
				fontWeight: 400,
				usage: "最小标题。",
			},
		],
	},
	{
		name: "学生端舞台",
		family: "heading",
		styles: [
			{
				name: "stage-display",
				from: "text-stage-display",
				lineHeight: "1.12",
				fontWeight: 500,
				usage: "舞台大句；窄屏 44px。",
			},
			{
				name: "stage-head",
				from: "text-stage-head",
				lineHeight: "1.3",
				fontWeight: 500,
				usage: "次级标题、大数字；窄屏 28px。",
			},
			{
				name: "stage-lead",
				from: "text-stage-lead",
				lineHeight: "1.6",
				fontWeight: 400,
				usage: "导语、原因行；窄屏 18px。",
			},
			{
				name: "stage-body",
				from: "text-stage-body",
				lineHeight: "2",
				fontWeight: 400,
				usage: "正文、按钮。",
			},
			{
				name: "stage-note",
				from: "text-stage-note",
				lineHeight: "1.7",
				fontWeight: 400,
				usage: "旁注、眉题、导航。",
			},
		],
	},
	{
		name: "正文",
		family: "body",
		styles: [
			{
				name: "body",
				from: "text-body",
				lineHeight: "2",
				fontWeight: 400,
				usage: "默认正文，中文行高 2。",
			},
			{
				name: "body-relaxed",
				from: "text-body-relaxed",
				lineHeight: "2.15",
				fontWeight: 400,
				usage: "长文阅读。",
			},
			{
				name: "body-compact",
				from: "text-body-compact",
				lineHeight: "1.6",
				fontWeight: 400,
				usage: "表格、密集信息。",
			},
			{
				name: "body-sm",
				from: "text-body-sm",
				lineHeight: "1.8",
				fontWeight: 400,
				usage: "辅助说明。",
			},
			{
				name: "caption",
				from: "text-caption",
				lineHeight: "1.6",
				fontWeight: 400,
				usage: "时间、来源、表头。",
			},
			{
				name: "overline",
				from: "text-overline",
				lineHeight: "1.4",
				fontWeight: 500,
				usage: "分类标签，仅限中文标签使用，不写英文眉标。",
			},
			{
				name: "button-label",
				from: "text-button",
				lineHeight: "1",
				fontWeight: 500,
				usage: "按钮，高度由 padding 控制，触控高度 ≥ 44px。",
			},
		],
	},
	{
		name: "代码",
		family: "mono",
		styles: [
			{
				name: "code",
				fontSize: "14px",
				lineHeight: "1.7",
				fontWeight: 400,
				usage: "行内代码不加边框、不做胶囊。",
			},
		],
	},
];
