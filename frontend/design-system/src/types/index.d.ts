// biome-ignore-all lint/suspicious/noExplicitAny: framer-motion 的参数就是任意对象
// biome-ignore-all lint/suspicious/noConfusingVoidType: 清理函数可写可不写
/**
 * OneTree 组件包的类型。运行时在 window.OneTree 上，由 components/bundle.js 提供。
 * React 和 ReactDOM 固定用 18，先于 bundle.js 引入。
 */
import type {
	ButtonHTMLAttributes,
	ComponentType,
	CSSProperties,
	ForwardRefExoticComponent,
	InputHTMLAttributes,
	ReactElement,
	ReactNode,
	RefAttributes,
	RefObject,
	SelectHTMLAttributes,
	SVGProps,
	TextareaHTMLAttributes,
} from "react";

export as namespace OneTree;

/* ---------- 共用类型 ---------- */

/** 视口坐标，和 getBoundingClientRect() 的 left、top 同一套。 */
export interface Point {
	x: number;
	y: number;
}

/** 视口里的一块矩形。 */
export interface Rect extends Point {
	width: number;
	height: number;
}

/** 九个动词，选法见 motion.md 第 3 节。 */
export type Verb =
	| "press"
	| "reveal"
	| "grow"
	| "travel"
	| "rise"
	| "arrive"
	| "turn"
	| "shake"
	| "gaze";

/** 动效档位：全部、精简、减少动效。 */
export type MotionTier = "full" | "lite" | "minimal";

/** framer-motion 的 transition。时长单位是秒。 */
export type Transition = Record<string, any>;

/* ---------- 操作 ---------- */

/** 其余属性、事件和 ref 传给原生 <button>。 */
export interface ButtonProps
	extends Omit<
		ButtonHTMLAttributes<HTMLButtonElement>,
		"onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
	> {
	/** 款式，默认 "primary"。一屏最多一个 primary 或 dark。 */
	variant?: "primary" | "secondary" | "ghost" | "danger" | "icon" | "dark";
	/** 高度：lg 56px、md 44px（默认）、sm 36px。 */
	size?: "sm" | "md" | "lg";
	/** 处理中：文字换成“处理中”，点击不触发 onClick。 */
	loading?: boolean;
	/** 图标。只给 icon 款和方向箭头；icon 款必须同时写 aria-label。 */
	icon?: ReactNode;
	/** 按钮文字，写动作。换成另一段纯文字时，宽度和底色会走过去。 */
	children?: ReactNode;
}
export declare const Button: ForwardRefExoticComponent<
	ButtonProps & RefAttributes<HTMLButtonElement>
>;

export interface TabItem<T extends string = string> {
	/** 这一项的编号。 */
	value: T;
	/** 标签文字，不超过 5 个字。 */
	label: string;
	/** 文字前的图标。 */
	icon?: ReactNode;
	/** 不能选。 */
	disabled?: boolean;
}
export interface TabsProps<T extends string = string> {
	/** 2 到 5 个选项。 */
	items: ReadonlyArray<TabItem<T>>;
	/** 当前选中项的 value。 */
	value: T;
	/** 选了另一项。 */
	onChange: (value: T) => void;
	/** 读屏名称：在切换什么。 */
	ariaLabel: string;
	/** 加在外层的类名。 */
	className?: string;
	/** 默认 "md"；触屏上用 md。 */
	size?: "sm" | "md";
	/** 切内容面板用 "tabs"（默认），只做筛选用 "segmented"。 */
	mode?: "tabs" | "segmented";
}
export declare function Tabs<T extends string>(
	props: TabsProps<T>,
): ReactElement;

export interface SlideToSubmitProps {
	/** 滑块的读屏名称，写动作，例如“提交测验”。 */
	label: string;
	/** 起点编号，必填。结果用 Surface 打开时填同一个编号。 */
	origin: string;
	/** 滑过 80% 松手、4 秒内点两次，或按 Enter、空格时调用。 */
	onSubmit: () => void;
	/** 不能提交。 */
	disabled?: boolean;
	/** 不能提交的原因，显示在轨道上。disabled 时必须写，否则轨道是空的。 */
	disabledText?: string;
	/** 正在提交：滑块停在终点，不再响应。 */
	busy?: boolean;
	/** 提交中的文字，默认“正在提交…”。 */
	busyText?: string;
	/** 提交成了：滑块留在终点，换成对勾。 */
	done?: boolean;
	/** 完成后的文字，默认“已提交”。 */
	doneText?: string;
	/** 每变一次表示失败一次：滑块回到起点并轻摇。 */
	failureKey?: number;
	/** 纸面用 "paper"（默认），深墨块上用 "ink"。 */
	tone?: "paper" | "ink";
}
export declare function SlideToSubmit(props: SlideToSubmitProps): ReactElement;

/* ---------- 表单 ---------- */

/** 三种输入框共用的属性。 */
export interface FieldProps {
	/** 标签，必填，一直显示。 */
	label: string;
	/** 填之前就要知道的事，显示在输入框下面。 */
	helperText?: string;
	/** 错误说明。有值就进入出错状态，读屏会念。 */
	errorMessage?: string;
	/** 默认 "default"。写了 errorMessage 时总是 "error"。 */
	status?: "default" | "success" | "error";
	/** 加在外层的类名；className 加在输入框上。 */
	wrapperClassName?: string;
}

/** 其余属性和 ref 传给原生 <input>。 */
export interface TextFieldProps
	extends InputHTMLAttributes<HTMLInputElement>,
		FieldProps {}
export declare const TextField: ForwardRefExoticComponent<
	TextFieldProps & RefAttributes<HTMLInputElement>
>;

/** 其余属性和 ref 传给原生 <textarea>。 */
export interface TextAreaFieldProps
	extends TextareaHTMLAttributes<HTMLTextAreaElement>,
		FieldProps {}
export declare const TextAreaField: ForwardRefExoticComponent<
	TextAreaFieldProps & RefAttributes<HTMLTextAreaElement>
>;

/** 其余属性和 ref 传给原生 <select>。 */
export interface SelectFieldProps
	extends SelectHTMLAttributes<HTMLSelectElement>,
		FieldProps {
	/** 选项，写原生 <option>。 */
	children: ReactNode;
}
export declare const SelectField: ForwardRefExoticComponent<
	SelectFieldProps & RefAttributes<HTMLSelectElement>
>;

/* ---------- 反馈 ---------- */

export interface StatusBadgeProps {
	/** 状态文字。 */
	children: ReactNode;
	/** 圆点加文字 "whisper"（默认），或胶囊 "pill"。胶囊只放在没有外框的地方。 */
	variant?: "whisper" | "pill";
	/** 默认 "neutral"。accent 只给正在学的那一项，success 只表示学完。 */
	tone?: "neutral" | "success" | "warning" | "error" | "info" | "accent";
	/** 放在什么底上：浅色（默认）或深色。 */
	surface?: "light" | "dark";
	/** 是否显示圆点。whisper 默认显示，pill 默认不显示。 */
	showDot?: boolean;
	/** 加在外层的类名。 */
	className?: string;
}
export declare function StatusBadge(props: StatusBadgeProps): ReactElement;

export interface FeedbackStateProps {
	/** 决定图标和读屏方式：error 立即念出，其余等读屏空闲时念。 */
	variant: "loading" | "empty" | "error";
	/** 一句话说清情况。 */
	title: string;
	/** 原因，或接下来做什么。 */
	description?: ReactNode;
	/** 换掉默认图标。 */
	icon?: ReactNode;
	/** 按钮：empty 给下一步，error 给重试。 */
	actions?: ReactNode;
	/** 这一块的读屏名称。 */
	ariaLabel?: string;
	/** 加在外层的类名。 */
	className?: string;
}
export declare function FeedbackState(props: FeedbackStateProps): ReactElement;

export interface RingSpec {
	/** 编号，写到 data-ring 上，用来分别上色。 */
	key: string;
	/** 完成的比例，0 到 1。 */
	value: number;
}
export interface ProgressRingProps {
	/** 从外到里，最多三道。 */
	rings: RingSpec[];
	/** 环宽，按 100 宽的画布算，默认 10。 */
	stroke?: number;
	/** 出现时填充弧转到位，默认 true。所在卡片自己有进场时设为 false。 */
	sweep?: boolean;
	/** 加在外层的类名，在它上面写 --ring-size、--ring-track、--ring-fill。 */
	className?: string;
	/** 环心的内容，一般是数字。 */
	children?: ReactNode;
}
export declare function ProgressRing(props: ProgressRingProps): ReactElement;

export interface StatFigure {
	/** 编号。 */
	key: string;
	/** 说明，显示在数字上面。 */
	label: string;
	/** 数字；null 显示“—”。 */
	value: number | null;
	/** 单位，例如“分”“门”。 */
	unit?: string;
	/** 总数，显示成“12 / 32 章”。 */
	total?: number;
	/** 已经写好格式的数（千分位、百分号）。给了就直接显示，不数数。 */
	text?: string;
}
export interface StatFiguresProps {
	/** 从左到右的几个数。 */
	items: StatFigure[];
	/** 一排七八个数时用小一号，默认 false。 */
	compact?: boolean;
	/** 加在 <dl> 上的类名。 */
	className?: string;
	/** 整组的读屏名称。 */
	label?: string;
}
export declare function StatFigures(props: StatFiguresProps): ReactElement;

/* ---------- 浮层 ---------- */

export interface DialogProps {
	/** 是否打开。用它控制，不要条件渲染 Dialog，否则没有关闭动画。 */
	isOpen: boolean;
	/** 按 Esc、点遮罩或点关闭按钮时调用。 */
	onClose: () => void;
	/** 标题。 */
	title?: ReactNode;
	/** 没有 title 时必须写，读屏用它当标题。 */
	ariaLabel?: string;
	/** 最宽 480、640（默认）、1120px。 */
	size?: "compact" | "default" | "wide";
	/** 浅色（默认）或深色面板。 */
	surface?: "light" | "dark";
	/** 默认 "dialog"；不能撤销的确认用 "alertdialog"。 */
	role?: "dialog" | "alertdialog";
	/** 说明文字的 id，打开时和标题一起念。 */
	describedById?: string;
	/** 点遮罩是否关闭，默认 true。 */
	closeOnBackdrop?: boolean;
	/** 是否显示右上角的关闭按钮，默认 true。 */
	showCloseButton?: boolean;
	/** 打开后焦点放在哪里，默认是标题。 */
	initialFocusRef?: RefObject<HTMLElement>;
	/** 底部按钮，主按钮放最右。 */
	footer?: ReactNode;
	/** 加在面板上的类名。 */
	className?: string;
	/** 加在遮罩上的类名。 */
	backdropClassName?: string;
	/** 正文。 */
	children: ReactNode;
}
export declare function Dialog(props: DialogProps): ReactElement | null;

export interface ConfirmDialogProps {
	/** 是否打开。 */
	isOpen: boolean;
	/** 问句，点名对象，例如“删除‘高等数学’？”。 */
	title: string;
	/** 会失去什么、能不能恢复。 */
	description?: ReactNode;
	/** 确认按钮的文字，写动作。默认“确认”。 */
	confirmLabel?: string;
	/** 取消按钮的文字，默认“取消”。 */
	cancelLabel?: string;
	/** 确认按钮用危险款，点遮罩不关闭。 */
	destructive?: boolean;
	/** 执行中：两个按钮都不能点，也关不掉。 */
	busy?: boolean;
	/** 点了确认。它不会自己关闭对话框，也不处理失败。 */
	onConfirm: () => void | Promise<void>;
	/** 点了取消、按 Esc 或点遮罩。 */
	onClose: () => void;
}
export declare function ConfirmDialog(props: ConfirmDialogProps): ReactElement;

export interface DrawerProps {
	/** 是否打开。用它控制，不要条件渲染 Drawer。 */
	isOpen: boolean;
	/** 按 Esc、点遮罩或点关闭按钮时调用。 */
	onClose: () => void;
	/** 标题。 */
	title: ReactNode;
	/** 标题上面的一行小字。 */
	kicker?: string;
	/** 标题右边、关闭按钮左边的按钮。 */
	headerActions?: ReactNode;
	/** 底部按钮，保存放最右。 */
	footer?: ReactNode;
	/** 打开后焦点放在哪里，默认是标题。 */
	initialFocusRef?: RefObject<HTMLElement>;
	/** 关闭按钮的读屏名称，默认“关闭面板”。 */
	closeAriaLabel?: string;
	/** 加在面板上的类名。 */
	className?: string;
	/** 正文，太长时在面板里滚动。 */
	children: ReactNode;
}
export declare function Drawer(props: DrawerProps): ReactElement;

export interface SurfaceProps {
	/** 是否打开。用它控制，不要条件渲染 Surface。 */
	open: boolean;
	/** 起点编号，和起点控件上 originProps(编号) 的相同。 */
	origin: string;
	/** 标题，也是读屏名称。 */
	title: string;
	/** 按 Esc、点遮罩或点关闭按钮时调用。 */
	onClose: () => void;
	/** 提交中设为 true：关不掉。默认 false。 */
	busy?: boolean;
	/** 最宽 480、640（默认）、1120px。 */
	size?: "compact" | "default" | "wide";
	/** 底部按钮，主按钮放最右。 */
	footer?: ReactNode;
	/** 正文。 */
	children: ReactNode;
}
export declare function Surface(props: SurfaceProps): ReactElement;

/** 写在 Surface 的起点控件上：<Button {...originProps("quiz")}>。 */
export declare function originProps(id: string): {
	"data-motion-origin": string;
	onClickCapture: (event: { currentTarget: Element }) => void;
};

export interface MenuItem<T extends string = string> {
	/** 这一项的编号。 */
	value: T;
	/** 选项文字。 */
	label: string;
	/** 不能选。 */
	disabled?: boolean;
}
export interface MenuProps<T extends string = string> {
	/** 按钮上的文字，也是菜单的读屏名称。 */
	label: string;
	/** 选项，最多七项。 */
	items: readonly MenuItem<T>[];
	/** 选中一项，菜单随后收起。 */
	onSelect: (value: T) => void;
	/** 给了就是单选菜单，当前项带勾。 */
	value?: T;
	/** 和按钮左边 "start"（默认）或右边 "end" 对齐。 */
	align?: "start" | "end";
}
export declare function Menu<T extends string>(
	props: MenuProps<T>,
): ReactElement;

export interface UnfoldProps {
	/** 面板的内容。 */
	children: ReactNode;
	/** 加在面板上的类名。 */
	className?: string;
	/** 按钮在面板的哪个角，默认 "top right"。 */
	from?: "top left" | "top right" | "bottom left" | "bottom right";
	/** 面板的 id，给按钮的 aria-controls 用。 */
	id?: string;
	/** 面板的 role。 */
	role?: string;
	/** 面板的读屏名称。 */
	"aria-label"?: string;
}
/** 自己搭小面板时用。放在 framer.AnimatePresence 里，收起时才有退场。 */
export declare function Unfold(props: UnfoldProps): ReactElement;

export interface ExitGuardProps {
	/** 浮层的最外层元素。 */
	within: RefObject<HTMLElement>;
}
/** 放在自己写的浮层里：退场一开始就不接收操作，焦点还给打开它的控件。Dialog、Drawer、Surface、Menu、Fold、Unfold 已经自带。 */
export declare function ExitGuard(props: ExitGuardProps): null;

/* ---------- 内容 ---------- */

export interface FoldProps {
	/** 是否展开。用它控制，不要条件渲染 Fold。 */
	open: boolean;
	/** 展开的内容，收起后从页面上移除。 */
	children: ReactNode;
	/** 加在内容外层的类名。 */
	className?: string;
	/** 内容的 id，给按钮的 aria-controls 用。 */
	id?: string;
	/** 展开它的按钮，收起时焦点还给它。 */
	triggerRef?: RefObject<HTMLElement>;
}
export declare function Fold(props: FoldProps): ReactElement | null;

export interface FoldArrowProps {
	/** 展开朝下，收起朝右。 */
	open: boolean;
	/** 加在图标上的类名。 */
	className?: string;
	/** 图标边长，单位 px，默认 24。 */
	size?: number;
}
export declare function FoldArrow(props: FoldArrowProps): ReactElement;

export interface RevealProps {
	/** 换上来的内容。换内容时给 Reveal 换 key。 */
	children: ReactNode;
	/** 加在外层的类名。 */
	className?: string;
}
export declare function Reveal(props: RevealProps): ReactElement;

export interface GrowProps {
	/** 长出来的内容。 */
	children: ReactNode;
	/** 加在外层的类名。 */
	className?: string;
	/** 从多大开始，默认 0.96。 */
	from?: number;
}
export declare function Grow(props: GrowProps): ReactElement;

export interface GrowStep {
	/** 编号。 */
	id: string;
	/** 步骤名称，例如“讲解”。 */
	label: string;
	/** 排队、进行中、完成、失败、跳过。 */
	state: "seed" | "growing" | "ready" | "failed" | "skipped";
	/** 正在做什么，或者为什么没完成。不写时用默认说法。 */
	text?: string;
	/** 名称前的图标。 */
	icon?: ReactNode;
	/** 这一步的按钮，失败时放重试。 */
	action?: ReactNode;
}
export interface GrowStepsProps {
	/** 正在做什么、完成了几步。变化时读屏会念。 */
	title: string;
	/** 按先后排列的步骤。 */
	steps: readonly GrowStep[];
	/** 已暂停：排队的步骤写成“等待继续”。默认 false。 */
	paused?: boolean;
}
export declare function GrowSteps(props: GrowStepsProps): ReactElement;

export interface PageStageProps {
	/** 当前页的编号，通常是路径。变了就播放进入，并重新挂载里面的内容，组件内部状态会清空。 */
	routeKey: string;
	/** 页面内容，通常是 <main className="page">。 */
	children: ReactNode;
	/** 学生端 "student"（默认）从点的那一侧过来，管理端 "admin" 只淡入。 */
	variant?: "student" | "admin";
	/** 加在外层的类名。 */
	className?: string;
	/** 外层的样式。不要写整页底色。 */
	style?: CSSProperties;
	/** 换页那一刻调用，首屏不调用。 */
	onEnter?: () => void;
	/** 浮层打开时是否缩到 98.5%，默认 true。嵌套时外层设为 false。 */
	reactsToWait?: boolean;
}
export declare function PageStage(props: PageStageProps): ReactElement;

/* ---------- 品牌 ---------- */

export interface MascotProps {
	/** 跟着看（默认）、捂眼、完成、出错。 */
	mode?: "follow" | "cover" | "happy" | "worried";
	/** lg 136px（默认）、stage 112px、md 88px、perch 88px。窄屏上 stage 和 perch 是 64px。 */
	size?: "lg" | "md" | "stage" | "perch";
	/** 看向这个视口坐标；不写时跟着指针。 */
	lookAt?: Point | null;
	/** 固定看向一侧，写了就不再跟指针和 lookAt。 */
	look?:
		| "left"
		| "right"
		| "up"
		| "down"
		| "up-left"
		| "up-right"
		| "down-left"
		| "down-right";
	/** 关掉眨眼和浮动，默认 false。 */
	still?: boolean;
	/** 加在外层的类名。 */
	className?: string;
}
export declare function Mascot(props: MascotProps): ReactElement;

export type CoverTone = "sky" | "plum" | "sage" | "coral" | "sand" | "mist";
export interface CoverArtProps {
	/** 颜色，用 courseMarkOf(课程 id).tone。mist 只给没解锁的课。 */
	tone: CoverTone;
	/** 大封面（默认）、横条、80px 以下的小图标。 */
	size?: "hero" | "banner" | "mark";
	/** 弧线的位置，0 到 1，用 coverSeed(课程名)。 */
	seed: number;
	/** 高度和圆角写在这个类名上。 */
	className?: string;
	/** 一枚线条图标。 */
	children?: ReactNode;
}
export declare function CoverArt(props: CoverArtProps): ReactElement;

/** 课程名换成 0 到 1 的数，同一个名字结果不变。 */
export declare function coverSeed(name: string | null | undefined): number;
/** 课程 id 换成图标和颜色，同一门课结果不变。 */
export declare function courseMarkOf(courseId: string): {
	icon: Icon;
	tone: CoverTone;
};

/* ---------- 图标和 framer-motion ---------- */

export interface IconProps extends SVGProps<SVGSVGElement> {
	/** 边长，默认 24。 */
	size?: string | number;
	/** 线宽不随边长缩放。 */
	absoluteStrokeWidth?: boolean;
}
export type Icon = ComponentType<IconProps>;

/** lucide 线条图标里常用的几个。 */
export declare const icons: Record<
	| "ArrowLeft"
	| "ArrowRight"
	| "Check"
	| "ChevronDown"
	| "ChevronLeft"
	| "ChevronRight"
	| "Plus"
	| "Search"
	| "X",
	Icon
>;

/** 组件包里的 framer-motion 12。类型见 framer-motion 自己的声明。 */
export declare const framer: {
	AnimatePresence: ComponentType<any>;
	LayoutGroup: ComponentType<any>;
	motion: any;
	animate: (...args: any[]) => any;
	cubicBezier: (
		x1: number,
		y1: number,
		x2: number,
		y2: number,
	) => (t: number) => number;
	useMotionValue: (initial: any) => any;
	useTransform: (...args: any[]) => any;
};

/* ---------- 播放动词 ---------- */

export interface PlayOptions {
	/** 进场 "enter"（默认）或退场 "exit"。退场播完停在看不见的样子，由调用方移除元素。 */
	phase?: "enter" | "exit";
	/** 从哪里来，退场时回哪里去。写元素或矩形；只有 x、y 的点不行。 */
	from?: Element | Rect;
	/** 晚多久开始，单位是秒。 */
	delay?: number;
}
/** 播放一个动词，播完兑现。 */
export declare function play(
	el: HTMLElement,
	verb: Verb,
	options?: PlayOptions,
): Promise<void>;
/** 一组元素依次进场，每个晚 45ms，最多晚 240ms。动词默认 "reveal"。 */
export declare function stagger(
	els: Iterable<HTMLElement>,
	verb?: Verb,
): Promise<unknown>;
/** 一组元素一起退场，播完由调用方移除。 */
export declare function leaveAll(els: Iterable<HTMLElement>): Promise<void[]>;
/** 首屏外的块滚到才显现，只播一次。返回停止函数，停止时没显现的直接就位。 */
export declare function revealOnView(els: Iterable<HTMLElement>): () => void;

/* ---------- 换内容 ---------- */

/** 列表增、删、换位。change 里同步改好 DOM，React 用 flushSync。 */
export declare function flipList(list: HTMLElement, change: () => void): void;
/** 换掉元素里的纯文字。 */
export declare function swapText(el: HTMLElement, next: string): void;
/** 同一处换内容，高度走过去。find 返回那块地方，change 里同步换好；写了 page 就同时回到页面顶上。 */
export declare function easeHeight(
	find: () => HTMLElement | null | undefined,
	change: () => void,
	options?: { page?: HTMLElement | null },
): void;
/** 旧页绕左边翻过去，只给幻灯片换章。swap 里同步换好内容。 */
export declare function turnPage(
	stage: HTMLElement,
	swap: () => void,
): Promise<void>;

export interface WaveOptions {
	/** 浪从哪里涌出，默认是刚才按下的那一点。 */
	from?: Element | Point;
	/** 同步换好下一页，React 用 flushSync。 */
	swap: () => void;
	/** 浪涌出前朝起点陷下去的元素，默认是 from 所在的 Surface 和 <main>。 */
	stage?: HTMLElement[];
	/** 浪涌出前可以撤回：页面恢复原样，不调用 swap。 */
	signal?: AbortSignal;
}
/** 整页换成下一页，只给登录进入萌芽、学完一章。浪走完才兑现。 */
export declare function wavePage(options: WaveOptions): Promise<void>;

/* ---------- AI 动作 ---------- */

export interface SendOptions {
	/** 从哪里出发，默认是刚才按下的那一点。 */
	from?: Element | Point;
	/** 接住时朝 AI 倾一下的页面。自己不要带整页底色。 */
	stage?: HTMLElement;
	/** 中途撤回，光飞回出发的地方。 */
	signal?: AbortSignal;
}
/** 请求从按钮飞进 AI。接住了返回 true，撤回返回 false。 */
export declare function sendTo(
	ai: Element,
	options?: SendOptions,
): Promise<boolean>;
/** 在原处一行行写出段落里已有的文字。delay 的单位是毫秒，和 play 不同；signal 撤回时直接写完。 */
export declare function writeText(
	el: HTMLElement,
	options?: { delay?: number; signal?: AbortSignal },
): Promise<void>;
/** 结果从 AI 身上长到它自己的位置。写了 stage，页面朝 AI 倾一下。 */
export declare function deliver(
	el: HTMLElement,
	from: Element,
	stage?: HTMLElement,
): Promise<void>;
/** 结果缩回 AI 身上。播完元素不可见并带 inert，由调用方移除。 */
export declare function takeBack(el: HTMLElement, to: Element): Promise<void>;
/** AI 角色动一下，表示完成。sendTo、deliver、takeBack 已经自带。 */
export declare function nudge(ai: Element): void;
/** 页面朝一个点倾一下再回平。strength 默认 0.5。sendTo 和 deliver 写了 stage 就不用再调用。 */
export declare function leanTo(
	stage: HTMLElement,
	to: Element | Point,
	strength?: number,
): void;
/** `.field-walker` 沿弧线走到第 at 站，0 到 20。快到时调用 onNear。 */
export declare function moveAlong(
	el: HTMLElement,
	at: number,
	options?: { onNear?: () => void },
): Promise<void>;

export type AiPhase =
	| "idle"
	| "submitting"
	| "running"
	| "succeeded"
	| "partial"
	| "failed"
	| "paused"
	| "settled";
export type AiEvent =
	| "start"
	| "firstEvent"
	| "requeue"
	| "succeed"
	| "partial"
	| "fail"
	| "decline"
	| "sendFailed"
	| "pause"
	| "disconnect"
	| "resume"
	| "retry"
	| "settle"
	| "reset";
/** 下一个阶段；null 表示这时不响应这个事件。 */
export declare function aiNextPhase(
	phase: AiPhase,
	event: AiEvent,
): AiPhase | null;
/** 正在提交或正在做时为 true。 */
export declare function aiIsActive(phase: AiPhase): boolean;

/* ---------- 不用 React 的页面 ---------- */

export interface OpenDialogOptions {
	/** 标题。 */
	title: string;
	/** 纯文字，或页面上的一个元素；关闭后元素放回原处。 */
	content?: string | HTMLElement;
	/** 写了就是确认框。返回 Promise 时做完才关；失败时不关，可以再点一次。 */
	onConfirm?: () => void | Promise<void>;
	/** 确认按钮的文字，写动作。有 onConfirm 时必须写。 */
	confirmLabel?: string;
	/** 确认按钮用危险款。只在有 onConfirm 时有效。 */
	destructive?: boolean;
	/** 尺寸，只在没有 onConfirm 时有效。 */
	size?: DialogProps["size"];
	/** 浅色或深色，只在没有 onConfirm 时有效。 */
	surface?: DialogProps["surface"];
	/** 关闭时调用。 */
	onClose?: () => void;
}
/** 从被点的按钮打开对话框。在点击事件里调用。 */
export declare function openDialog(options: OpenDialogOptions): {
	close: () => void;
};
/** 让页面上所有 <details> 用统一的展开收起，只调用一次。返回取消函数。 */
export declare function installFold(): () => void;
/** 放映幻灯片：root 的每个直接子元素 <section> 是一页。 */
export declare function deck(root: HTMLElement): {
	/** 出下一块；这一页都出完了就到下一页。 */
	next: () => void;
	/** 回到上一页。 */
	back: () => void;
	/** 去第 i 页，从 0 开始。back 为 true 时直接显示完整的一页。 */
	go: (i: number, back?: boolean) => void;
	/** 不再响应按键和点击。 */
	stop: () => void;
};

/* ---------- 起因和档位 ---------- */

export interface Cause extends Point {
	/** 按下的元素。 */
	el: Element | null;
	/** 按下的时间，和 performance.now() 同一个时钟。 */
	time: number;
}
/** 刚才那一下的位置和元素。超过 within 毫秒（默认 1000）返回 null。 */
export declare function lastCause(within?: number): Cause | null;
/** 当前档位。 */
export declare function getMotionTier(): MotionTier;
/** 档位变化时调用，返回取消函数。 */
export declare function subscribeMotionTier(listener: () => void): () => void;
/** 组件里读当前档位，变化时重新渲染。 */
export declare function useMotionTier(): MotionTier;

/* ---------- 在 React 里自己写动画 ---------- */

export type MotionPose = Record<string, number | string>;
export interface VerbHandle {
	/** 进场的 transition。 */
	enter: Transition;
	/** 退场的 transition。 */
	exit: Transition;
	/** false 时只能动透明度。 */
	allowTransform: boolean;
	/** 按档位裁剪起始姿态，只用于 initial 和 exit。 */
	pose: (pose: MotionPose) => MotionPose;
}
/** 组件里取一个动词的弹簧和允许的属性。 */
export declare function useVerb(verb: Verb): VerbHandle;
/** 数字从旧值数到新值，返回这一刻要显示的整数。 */
export declare function useCountUp(value: number): number;
/** 组件外取一个动词的弹簧、幅度和允许的属性。 */
export declare function verbMotion(
	verb: Verb,
	tier: MotionTier,
	phase?: "enter" | "exit",
): {
	transition: Transition;
	allowTransform: boolean;
	level: 1 | 2 | 3 | 4 | 5;
};
/** 弹簧换成等价的时长和缓动，给字符串形式的 transform 用。 */
export declare function compositorTransition(
	transition: Transition,
): Transition;
/** 第 index 个元素晚多少秒，默认每个 0.045 秒，最多 0.24 秒。 */
export declare function getStaggerDelay(
	index: number,
	step?: number,
	cap?: number,
): number;

/** 弹簧令牌，用在 framer-motion 的 transition 上。 */
export declare const springTokens: Record<
	"settle" | "land" | "press" | "gaze" | "leave" | "grow" | "turn" | "return",
	Transition
>;
/** 透明度和颜色用的时长、缓动。 */
export declare const motionTokens: Record<
	| "instant"
	| "fast"
	| "routeAdmin"
	| "routeStudent"
	| "lazy"
	| "editorial"
	| "route"
	| "flip",
	Transition
>;
/** 现成的 framer-motion variants。 */
export declare const motionPresets: Record<
	| "fadeBackdrop"
	| "overlayPanel"
	| "drawerSlide"
	| "pageStudent"
	| "pageAdmin"
	| "editorialContainer"
	| "editorialItem"
	| "fieldErrorShake",
	Record<string, any>
>;
/** 每个动词的幅度、弹簧、用途。 */
export declare const VERBS: Record<
	Verb,
	{
		level: 1 | 2 | 3 | 4 | 5;
		enter: string;
		exit: string;
		usedFor: string;
		notFor: string;
	}
>;
/** 轻摇的横向位移，单位 px。 */
export declare const SHAKE_KEYFRAMES: number[];
/** 轻摇的时长和缓动。 */
export declare const SHAKE_TRANSITION: Transition;

declare global {
	interface Window {
		/** components/bundle.js 提供的组件和函数。 */
		OneTree: typeof import("./index");
	}
}
