/**
 * 令牌的用途说明。值从产品代码里取，这里只写“用在哪、别用在哪”。
 * 键的顺序就是设计系统页面上的顺序；产品里新增的变量若不在这里，会进 bundle.css 的“其余变量”。
 */
/** 每个文字和图形颜色都写明能放在哪些底色上；生成时按同一张表核对对比度。 */
export const PAPER = [
	"color-background",
	"color-background-warm",
	"color-surface",
	"color-surface-raised",
	"color-surface-inset",
];
export const NIGHT = [
	"dark-surface",
	"dark-surface-raised",
	"dark-surface-inset",
	"material-dark-panel",
	"material-dark-panel-raised",
];
const SOFT = [
	"color-primary-soft",
	"color-success-bg",
	"color-warning-bg",
	"color-error-bg",
	"color-info-bg",
];
/** 颜色：[底色, 最低对比度]。文字 4.5，图形和控件的边 3。 */
export const GROUNDS = {
	"color-text-primary": [[...PAPER, ...SOFT], 4.5],
	"color-text-secondary": [[...PAPER, ...SOFT], 4.5],
	"color-text-muted": [PAPER, 4.5],
	"color-primary-text": [[...PAPER, "color-primary-soft"], 4.5],
	"color-secondary": [PAPER, 4.5],
	"color-link": [PAPER, 4.5],
	"color-info": [PAPER, 4.5],
	"color-error": [[...PAPER, "color-error-bg"], 4.5],
	"color-disabled-text": [["color-disabled-bg"], 4.5],
	"color-on-primary": [["color-primary", "color-primary-hover"], 4.5],
	"stage-ink-quiet": [PAPER, 4.5],
	"stage-ink-whisper": [PAPER, 4.5],
	"stage-coral-text": [PAPER, 4.5],
	"color-text-inverse": [NIGHT, 4.5],
	"dark-text-primary": [NIGHT, 4.5],
	"dark-text-secondary": [NIGHT, 4.5],
	"dark-text-muted": [NIGHT, 4.5],
	"ink-text": [NIGHT, 4.5],
	"ink-muted": [NIGHT, 4.5],
	"ink-kicker": [NIGHT, 4.5],
	"color-primary-graphic": [[...PAPER, "color-primary-soft"], 3],
	"color-control-border": [PAPER, 3],
	"color-focus-ring": [PAPER, 3],
	"color-success": [[...PAPER, "color-success-bg"], 3],
	"color-warning": [[...PAPER, "color-warning-bg"], 3],
	"color-intent-success": [PAPER, 3],
	"color-intent-warning": [PAPER, 3],
	"color-intent-info": [PAPER, 3],
	"status-running": [NIGHT, 3],
	"status-waiting": [NIGHT, 3],
	"status-error": [NIGHT, 3],
	"status-neutral": [NIGHT, 3],
};
/** 用途后面接上“放在哪些底色上”。 */
export const withGrounds = (name, usage) => {
	const row = GROUNDS[name];
	if (!row) return usage;
	const [grounds, floor] = row;
	return `${usage}放在 ${grounds.join("、")} 上，对比度都不低于 ${floor}:1。`;
};

export const COLOR = {
	"color-primary":
		"主按钮、核心行动、大色块；同屏主色只出现一个。浅底上只有约 2.3:1，不作文字色，也不画表示状态的小图形，改用 color-primary-text、color-primary-graphic。",
	"color-primary-hover": "主按钮悬停 / 按下。",
	"color-primary-text": "主色用作文字时的深色版。",
	"color-primary-soft": "主色浅底：提示、选中态、生长中的那一行。",
	"color-primary-graphic":
		"主色的图形用色：进度环、强调圆点。大面积仍用 color-primary。",
	"color-on-primary":
		"珊瑚主按钮上的文字，也用在 gradient-coral 上。珊瑚上不用浅色字，只有约 2:1。",
	"color-secondary": "链接、重要文字、信息状态。",
	"color-secondary-soft": "信息提示底色、次级区域。",
	"color-link": "正文链接。",
	"color-link-underline": "链接下划线。",
	"color-background": "页面全局背景（暖奶油纸面）。",
	"color-background-warm": "欢迎页、重点区域底色。",
	"color-surface": "默认卡片与浮层底色。每个视图最多一层。",
	"color-surface-raised":
		"需要抬起的主面板（对话窗、阅读区）、分段切换的选中底块。",
	"color-surface-inset":
		"输入框凹槽、分段切换的轨道、行内代码的极浅底色；不用于做卡片。",
	"color-surface-elevated": "浮在光场上的半透明面。",
	"color-border": "容器外框、分隔线。",
	"color-control-border": "输入框这类控件的边。",
	"color-border-subtle": "分区之间的细线、引用线。",
	"color-text-primary": "正文与标题。",
	"color-text-secondary": "次级正文；13px 以下的说明也用它。",
	"color-text-muted": "时间、来源这类说明，要紧的内容用 color-text-secondary。",
	"color-text-inverse": "深色面板上的文字。",
	"color-accent-sage":
		"淡绿装饰色：大色块、插画。浅底上只有约 2:1，表示“完成”的圆点改用 color-success；不作文字色。",
	"color-accent-peach":
		"蜜桃装饰色：大色块、插画。浅底上只有约 1.5:1，表示“警告”的圆点改用 color-warning；不作文字色。",
	"color-accent-lavender":
		"淡紫装饰色：规划类智能体的标记，旁边必须有名称。浅底上只有约 2:1，不单独表示状态；不作文字色。",
	"color-accent-salmon":
		"浅珊瑚红装饰色。浅底上只有约 2.3:1，表示“出错”的图形改用 color-error；不作文字色。",
	"color-success":
		"成功状态的圆点和图形。旁边必须有文字或图标，不能只靠红绿区分。",
	"color-success-bg": "成功提示底色，文字用 color-text-primary。",
	"color-warning":
		"警告状态的圆点和图形。和 color-primary-graphic 深浅一样，旁边必须有文字或图标。",
	"color-warning-bg": "警告提示底色，文字用 color-text-primary。",
	"color-error": "错误文字、图形和描边。旁边必须有文字或图标，不能只靠颜色。",
	"color-error-bg": "错误提示底色，文字用 color-text-primary。",
	"color-info": "信息状态（同 color-secondary）。",
	"color-info-bg": "信息提示底色。",
	"color-intent-success": "学完、就绪的对勾和进度段。",
	"color-intent-warning": "需要留意的图形。",
	"color-intent-info": "补充信息的图形。",
	"color-hover-wash": "悬停时铺在行、标签上的浅底。",
	"color-focus-ring":
		"键盘焦点框，2px 实线，所有能点的元素都要有。深色面板里自动换成浅色。",
	"color-overlay": "弹窗、抽屉的遮罩。",
	"color-disabled-bg": "禁用控件底色；旁边必须说明原因。",
	"color-disabled-text": "禁用控件文字。",
	"material-dark-panel":
		"对比用深色面板（今日推荐、执行详情），不做冷黑科技风。",
	"material-dark-panel-raised": "深色面板上抬起的一层。",
	"dark-surface": "深色面板底。",
	"dark-surface-raised": "深色面板内抬起层。",
	"dark-surface-inset": "深色面板里的凹槽。",
	"dark-text-primary": "深色面板主文字。",
	"dark-text-secondary": "深色面板次级文字。",
	"dark-text-muted": "深色面板说明文字。",
	"dark-border": "深色面板分隔线。",
	"dark-highlight": "深色面板上悬停、选中的浅底。",
	"status-running": "深色面板里“运行中”的圆点。",
	"status-waiting": "深色面板里“等待”的圆点。",
	"status-error": "深色面板里“出错”的圆点。",
	"status-neutral": "深色面板里“未开始”的圆点。",
	"glass-bg": "玻璃面的浅底，只给浮在内容上方的层。",
	"glass-dark-bg": "深色玻璃底。",
	"glass-border": "玻璃面的亮边。",
	"glass-pebble-bg": "卵石控件的半透明底。",
	"color-pebble-matte": "卵石控件的哑光底。",
	"matte-tint": "哑光奶白：课程字形、画像面板这类品牌物件（.brand-matte）。",
	"matte-edge": "哑光面的细边。",
	"ink-text": "深墨块上的主文字。",
	"ink-muted": "深墨块上的次要文字，不放在右下角的珊瑚光上。",
	"ink-kicker": "深墨块上的珊瑚小字，不放在右下角的珊瑚光上。",
	"ink-line": "深墨块上的分隔线。",
	"ink-raise": "深墨块上选中、悬停的行。",
	"ink-well": "深墨块上的凹槽：代码框、作答框、滑块轨道。",
	"ink-ember": "深墨块右下角透出的珊瑚光。",
	"ink-ember-0": "珊瑚光的透明端，和 ink-ember 成对使用。",
	"stage-ink-quiet": "学生端光场上的 13px 小字。",
	"stage-ink-whisper": "学生端光场上的弱化文字；只给 ≥ 16px 的字或装饰。",
	"stage-coral-text": "学生端光场上的珊瑚小字。",
	"stage-rule": "学生端舞台的分隔线。",
};

export const SPACING = {
	"space-4": "图标与文字间隙。",
	"space-8": "紧凑元素间隙。",
	"space-12": "分区内行间。",
	"space-16": "卡片内边距、移动端侧边距下限。",
	"space-20": "标签的左右内边距。",
	"space-24": "分区之间；手机端页面左右留白。",
	"space-28": "换标签时页面进来的位移。",
	"space-32": "大分区。",
	"space-40": "页面级间隔；桌面端页面左右留白。",
	"space-44": "触控最小高度。",
	"space-48": "区块上下。",
	"space-64": "大区块上下。",
	"space-80": "右下角 AI 角色的边长。",
	"space-96": "平板以上的大区块上下。",
	"space-120": "桌面端首屏的大区块上下。",
};

export const RADIUS = {
	"radius-sm": "输入框、小标签、内层控件（不得小于此值）。",
	"radius-pill-inner": "套在胶囊里的内层，和 radius-sm 同值。",
	"radius-md": "常规卡片、列表项。",
	"radius-lg": "大卡片、模态框、Hero 面板、对话阶段卡片。",
	"radius-xl": "深墨块、特殊沉浸式容器。",
	"radius-full":
		"按钮和主要操作入口（必须）、Badge、头像、状态 pill。胶囊可以用，但不得放进另一个带边框/底色/阴影的容器里。",
};

export const SHADOW = {
	"shadow-sm": "默认卡片、选中底块。列表项、分区不用阴影。",
	"shadow-md": "抬起的主面板、下拉菜单。",
	"shadow-lg": "弹窗、深墨块。",
	"shadow-inset": "输入框、滑块轨道、深色凹槽。",
	"shadow-groove-shallow": "浅凹槽：输入框、分段切换轨道。",
	"shadow-groove-deep": "深凹槽。",
	"shadow-pebble-float": "卵石控件浮起。",
	"shadow-glow": "AI 角色的光晕；每屏最多一处。",
};

export const GRADIENT = {
	"gradient-coral": "主按钮、珊瑚旋钮。",
	"gradient-paper": "纸面渐变底。",
	"gradient-night": "深墨块的底（.brand-ink 已包含）。",
	"gradient-action-send": "对话里的发送按钮。",
	"effect-sun-glow": "页首的暖光。只作静态背景。",
	"effect-peach-glow": "页首的蜜桃光。只作静态背景。",
	"effect-sage-glow": "页首的淡绿光。只作静态背景。",
};

export const BLUR = {
	"glass-blur": "玻璃面（.glass-surface）。只用于小面积浮层。",
	"glass-pebble-blur": "卵石控件。",
	"glass-pebble-blur-matte": "哑光卵石控件。",
	"overlay-blur": "弹窗、抽屉遮罩：不模糊，只压暗。",
	"transition-blur": "初始化转场，把背后页面抹掉；日常页面不用。",
	"effect-blur-soft": "静态彩雾。不得做动画。",
	"effect-blur-sun": "静态大光斑。不得做动画。",
};

export const LAYOUT = {
	"container-narrow": "单栏表单、确认页的最大宽度。",
	"container-default": "阅读页的最大宽度。",
	"container-wide": "两栏页面的最大宽度。",
	"container-full": "图谱、管理端的最大宽度。",
	"height-groove-track": "分段切换轨道的高度，也是触控最小高度。",
};

export const DURATION = {
	"duration-instant": "按压、退场、减少动效时的淡入淡出。",
	"duration-route-admin": "管理端切页。",
	"duration-fast": "悬停、选中、遮罩、折叠收起。",
	"duration-route-student": "学生端换标签、折叠展开、浮层出现。",
	"duration-reveal": "进度条长到位、进度环转入、首屏入场。",
	"duration-route": "里程碑转场。日常操作不用。",
	"duration-flip": "长序列的节奏。日常操作不用。",
	"duration-breathe": "种子、骨架屏和光晕的一次呼吸。",
};

export const EASING = {
	"ease-editorial": "默认进场：快出慢停。",
	"ease-lazy": "悬停、选中、颜色变化。",
	"ease-flip": "里程碑转场。",
	"ease-breathe": "循环呼吸。",
};

/** 弹簧令牌：键与 springTokens 一致。 */
export const SPRING = {
	settle: "默认：位置、选中态、局部展开（reveal）。不过冲。",
	land: "表面落地、结果送达（rise、arrive）。唯一会轻轻过头一次的。",
	press: "按压（press）。",
	gaze: "AI 视线、导航底块（gaze、travel）。",
	leave: "退场，比进入快。",
	grow: "内容原地生长、新叶（grow）。",
};
