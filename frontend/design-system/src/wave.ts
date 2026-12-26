/**
 * 浪潮翻页：从提交的位置涌出一圈珊瑚色的浪，浪过之处就是新的一页。
 * 旧页由浏览器截成一张画面盖在上面（View Transitions），从起点挖开一个越来越大的洞；
 * 洞的边缘压在浪底下，浪、飞沫和洞用同一个时钟，不会错位。
 * 新页在下面是活的：浪还没走完就能点。蓄力的半秒里旧页不接收操作，也可以撤回。
 */
import { getMotionTier, motionBudget } from "../../src/lib/motion";
import { expectLongFrames } from "../../src/lib/motion/environment";
import { withEnterDelay } from "../../src/lib/motion/stage";
import { centerOf, lastCause, type Point } from "./cause";
import { leaning } from "./live";

export interface WaveOptions {
	/** 浪从哪里涌出来；默认是刚才按下的那一点。 */
	from?: Element | Point;
	/** 同步换好内容（React 用 flushSync）。打开着的浮层也在这里关掉。 */
	swap: () => void;
	/** 蓄力时朝起点陷下去的部分；默认是 `from` 所在的浮层和页面内容。自己不要带整页的背景。 */
	stage?: HTMLElement[];
	/** 浪涌出来之前还能撤回：页面恢复原样，不换页。 */
	signal?: AbortSignal;
}

/** 蓄力：整页朝起点陷下去。 */
const GATHER_MS = 460;
/** 浪从起点走到最远的角。 */
const RUN_MS = 1500;
/** 新页的内容等浪过去再进场。 */
const ENTER_DELAY_MS = 420;
/** 蓄力结束时起点上那一团的半径，浪从它开始往外走。 */
const SEED_PX = 34;
/** 洞的边缘藏在浪身里，离浪尖这么远。 */
const LIP_PX = 26;
const STEPS = 40;
const SPOKES = 72;
const DROPS = 54;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => {
	const t = clamp(v);
	return t * t * (3 - 2 * t);
};

/** 起步那一小段（占全程的比例），和起步时的速度（占全速的比例）：接上蓄力的势头再冲出去。 */
const RISE = 0.06;
const RISE_FROM = 0.13;
const RISE_END = 1 + RISE * (1 - RISE_FROM) * (Math.exp(-1 / RISE) - 1);
const risen = (p: number) =>
	(p + RISE * (1 - RISE_FROM) * (Math.exp(-p / RISE) - 1)) / RISE_END;

/** 浪尖离起点多远：接着蓄力加速冲出去，越远越缓。 */
const reachAt = (p: number, far: number) =>
	SEED_PX + (far - SEED_PX) * (1 - (1 - risen(p)) ** 1.55);

/** 浪不是正圆：几道慢慢转的起伏。和着色器里是同一条公式。 */
const swell = (angle: number, p: number, r: number) =>
	Math.min(r * 0.08, 58) *
	(0.5 * Math.sin(3 * angle + 1.1 + 2.2 * p) +
		0.34 * Math.sin(2 * angle - 0.7 - 2.6 * p) +
		0.16 * Math.sin(5 * angle + 2.3 + 3 * p));

const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FRAGMENT = `
precision highp float;
uniform vec2 uSize; uniform float uDpr; uniform vec2 uAt;
uniform float uR; uniform float uP; uniform float uK; uniform float uAlpha;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 q=vec2(gl_FragCoord.x,uSize.y*uDpr-gl_FragCoord.y)/uDpr;
  vec2 v=q-uAt; float r=length(v); float an=atan(v.y,v.x);
  float sw=min(uR*.08,58.)*(.5*sin(3.*an+1.1+2.2*uP)+.34*sin(2.*an-.7-2.6*uP)+.16*sin(5.*an+2.3+3.*uP));
  float d=(r-uR-sw)/uK;                       // 正的在浪外（旧页），负的在浪里（新页）
  vec3 deep=vec3(.855,.400,.235), coral=vec3(.945,.545,.360), amber=vec3(.972,.705,.480),
       peach=vec3(.985,.835,.675), light=vec3(1.,.968,.910);
  vec2 nrm=r>0.?v/r:vec2(0.,-1.);
  float lit=.5+.5*dot(nrm,normalize(vec2(-.45,-.9)));     // 光从左上来，浪的那一侧更亮
  float n=mix(.5,noise(vec2(nrm*3.2+uP*1.4)+r*.004),smoothstep(30.,220.,r));
  lit=mix(.5,lit,smoothstep(10.,160.,r));
  // 浪前：贴着浪的暖影，越远越淡，没有硬边。刚起的一小团影子淡，像光，不像污渍。
  float e=max(d,0.), glow=(.75+.25*n)*mix(.4,1.,smoothstep(24.,170.,uR));
  vec4 ahead=vec4(mix(deep,coral,smoothstep(0.,70.,e)),(.80*exp(-e/20.)+.20*exp(-e/85.))*glow);
  float s=max(-d,0.);
  vec3 c=mix(deep,coral,smoothstep(0.,34.,s));
  c=mix(c,amber,smoothstep(26.,96.,s));
  c=mix(c,peach,smoothstep(80.,190.,s));
  c=mix(c,light,exp(-pow((s-46.-22.*n)/26.,2.))*(.10+.42*lit));   // 浪脊：宽而软的一道亮
  c=mix(c,deep,exp(-pow((s-112.-30.*n)/34.,2.))*.13*(1.-lit));    // 浪背暗的一侧
  float tail=1.-smoothstep(60.+50.*n,300.+120.*n,s);              // 退下去的水，慢慢变薄
  vec4 body=vec4(c,mix(glow,1.,smoothstep(0.,14.,s))*tail);
  vec4 o=mix(body,ahead,smoothstep(-3.,3.,d));                    // 里外在浪尖上颜色和深浅都接得上
  o.rgb+=(hash(q+uP)-.5)*.035;
  float a=clamp(o.a,0.,1.)*uAlpha;
  gl_FragColor=vec4(o.rgb*a,a);
}`;
/** 飞沫：每一滴在浪经过时被甩出去，飞一小段再落回浪里。位置全由时间算出，不逐帧存状态。 */
const DROP_VERTEX = `
attribute vec4 s; uniform vec2 uSize; uniform float uDpr; uniform vec2 uAt; uniform float uP; uniform float uFar; uniform float uK;
varying float vA; varying float vC;
void main(){
  float born=s.y*.52; float t=(uP-born)/(.16+.16*s.w);
  float up=(born+${(RISE * (1 - RISE_FROM)).toFixed(4)}*(exp(-born/${RISE.toFixed(3)})-1.))/${RISE_END.toFixed(4)};
  float r0=${SEED_PX.toFixed(1)}+(uFar-${SEED_PX.toFixed(1)})*(1.-pow(1.-up,1.55));
  float live=step(0.,t)*step(t,1.);
  float r=r0+(90.+210.*s.z)*uK*(1.-pow(1.-clamp(t,0.,1.),2.2));
  vec2 p=uAt+vec2(cos(s.x),sin(s.x))*r+vec2(0.,70.*uK*t*t);
  vA=live*(1.-smoothstep(.45,1.,t)); vC=s.w;
  gl_Position=vec4(p/uSize*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  gl_PointSize=(2.+6.*s.z*s.z)*uK*uDpr*(1.-.45*clamp(t,0.,1.));
}`;
const DROP_FRAGMENT = `
precision mediump float; varying float vA; varying float vC;
void main(){vec2 p=gl_PointCoord-.5; float d=length(p);
  float a=(1.-smoothstep(.36,.5,d))*vA;
  vec3 c=mix(vec3(.929,.451,.322),vec3(.969,.757,.463),vC);
  c=mix(c,vec3(1.,.97,.92),1.-smoothstep(.0,.2,length(p+vec2(.12,.14))));
  gl_FragColor=vec4(c*a,a);}`;

interface Painter {
	canvas: HTMLCanvasElement;
	/** `p` 是浪走了多少（0 到 1）；`r` 是浪尖离起点多远。 */
	paint(at: Point, r: number, p: number, far: number, alpha: number): void;
	free(): void;
}

function painter(): Painter | null {
	const canvas = document.createElement("canvas");
	const gl = canvas.getContext("webgl", {
		alpha: true,
		premultipliedAlpha: true,
		antialias: false,
	});
	if (!gl) return null;
	const program = (vs: string, fs: string) => {
		const p = gl.createProgram();
		for (const [type, src] of [
			[gl.VERTEX_SHADER, vs],
			[gl.FRAGMENT_SHADER, fs],
		] as const) {
			const s = gl.createShader(type);
			if (!s || !p) return null;
			gl.shaderSource(s, src);
			gl.compileShader(s);
			gl.attachShader(p, s);
		}
		if (!p) return null;
		gl.linkProgram(p);
		return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
	};
	const wave = program(VERTEX, FRAGMENT);
	const drops = program(DROP_VERTEX, DROP_FRAGMENT);
	if (!wave || !drops) return null;
	const buffer = (data: number[]) => {
		const b = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
		return b;
	};
	const quad = buffer([-1, -1, 3, -1, -1, 3]);
	// 每滴四个数：角度、什么时候甩出、多快多大、偏珊瑚还是偏金。
	const seeds = buffer(
		Array.from({ length: DROPS }, (_, i) => [
			(i * 2.399963) % (Math.PI * 2),
			(i * 0.618034) % 1,
			(i * 0.754878) % 1,
			(i * 0.569841) % 1,
		]).flat(),
	);
	const w = window.innerWidth;
	const h = window.innerHeight;
	// 浪本身是柔的：高分屏上按 1.5 倍画就够，省一半多的像素。
	const dpr = Math.min(1.5, window.devicePixelRatio || 1);
	const k = clamp(Math.min(w, h) / 800, 0.62, 1.6);
	canvas.width = Math.round(w * dpr);
	canvas.height = Math.round(h * dpr);
	gl.viewport(0, 0, canvas.width, canvas.height);
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	const set = (p: WebGLProgram, name: string, ...v: number[]) => {
		const at = gl.getUniformLocation(p, name);
		if (v.length === 2) gl.uniform2f(at, v[0], v[1]);
		else gl.uniform1f(at, v[0]);
	};
	// 换个名字：检查工具会把 use 开头的方法当成 React 的钩子。
	const select = gl.useProgram.bind(gl);
	const load = (
		p: WebGLProgram,
		b: WebGLBuffer | null,
		attribute: string,
		size: number,
	) => {
		select(p);
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		const at = gl.getAttribLocation(p, attribute);
		gl.enableVertexAttribArray(at);
		gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
		set(p, "uSize", w, h);
		set(p, "uDpr", dpr);
		set(p, "uK", k);
	};
	return {
		canvas,
		paint(at, r, p, far, alpha) {
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			load(wave, quad, "a", 2);
			set(wave, "uAt", at.x, at.y);
			set(wave, "uR", r);
			set(wave, "uP", p);
			set(wave, "uAlpha", alpha);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			if (p <= 0) return;
			load(drops, seeds, "s", 4);
			set(drops, "uAt", at.x, at.y);
			set(drops, "uP", p);
			set(drops, "uFar", far);
			gl.drawArrays(gl.POINTS, 0, DROPS);
		},
		free: () => {
			if (!gl.isContextLost())
				gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

/** 一整块视口，挖掉浪已经走过的部分。 */
function hole(at: Point, p: number, far: number, k: number, zoom: number) {
	const r = reachAt(p, far);
	const { innerWidth: w, innerHeight: h } = window;
	const pts = [`-9px -9px`, `${w + 9}px -9px`, `${w + 9}px ${h + 9}px`];
	pts.push(`-9px ${h + 9}px`, `-9px -9px`);
	for (let i = 0; i <= SPOKES; i++) {
		const a = (i / SPOKES) * Math.PI * 2;
		const d = Math.max(0, r + swell(a, p, r) - LIP_PX * k) / zoom;
		pts.push(
			`${(at.x + Math.cos(a) * d).toFixed(1)}px ${(at.y + Math.sin(a) * d).toFixed(1)}px`,
		);
	}
	return `polygon(evenodd, ${pts.join(", ")})`;
}

/** 朝一个点陷下去：这个点沉到纸面以下，离它越远的一侧翘得越高。 */
export function dip(el: HTMLElement, to: Point, strength = 1) {
	const r = el.getBoundingClientRect();
	const side = (v: number, size: number) => clamp((v / size) * 2 - 1, -1, 1);
	const y = side(to.x, window.innerWidth) * 3.2 * strength;
	const x = side(to.y, window.innerHeight) * -2.6 * strength;
	return {
		origin: `${to.x - r.left}px ${to.y - r.top}px`,
		flat: "perspective(1100px) translateZ(0) rotateX(0deg) rotateY(0deg)",
		down: `perspective(1100px) translateZ(${-34 * strength}px) rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)`,
	};
}

/** 正在放的那一次：还在蓄力就换成最新的去处，已经涌出来就先收尾。 */
let current: {
	gathering: () => boolean;
	redirect: (swap: () => void, signal?: AbortSignal) => Promise<void>;
	finish: () => void;
} | null = null;

/** 正在蓄力：页面已经在朝提交的地方陷下去，别的动作先不碰它。 */
export const isGathering = () => current?.gathering() ?? false;

/** 浪走到一半就收掉，内容直接换好。 */
export const finishWave = () => current?.finish();

/** 不能放浪的时候：直接换好，淡入 120ms。 */
async function plain(swap: () => void) {
	const root = document.documentElement;
	root.setAttribute("data-wave", "");
	try {
		swap();
		// 先按“翻页中”算一次样式：新页一出现就是换好的颜色。
		document.body.getBoundingClientRect();
	} finally {
		root.removeAttribute("data-wave");
	}
	await document.body
		.animate([{ opacity: 0.2 }, {}], { duration: 120, easing: "linear" })
		.finished.catch(() => undefined);
}

/** 蓄力时旧页不再接收操作：这时按下的东西马上就不在了。返回恢复函数，焦点一起还回去。 */
function freeze(except: Element) {
	const focused = document.activeElement;
	const frozen = [...document.body.children].filter(
		(el): el is HTMLElement =>
			el instanceof HTMLElement && el !== except && !el.inert,
	);
	for (const el of frozen) el.inert = true;
	return () => {
		for (const el of frozen) el.inert = false;
		if (focused instanceof HTMLElement && focused.isConnected)
			focused.focus({ preventScroll: true });
	};
}

/** 默认陷下去的部分：提交处所在的浮层，和页面内容。`.field` 的弧线不动，只动它的文字。 */
function sinkingOf(from: WaveOptions["from"]) {
	const layer = from instanceof Element ? from.closest(".ot-surface") : null;
	const main = document.querySelector("main");
	const body = main?.classList.contains("field")
		? main.querySelector(":scope > .field-body")
		: main;
	return [layer, body].filter(
		(el): el is HTMLElement => el instanceof HTMLElement,
	);
}

/**
 * 整页换成下一页，换好、浪也走完才兑现。蓄力时又来一次，只换成最新的去处，不重新蓄力，
 * 之后也只听最新这一次的 `signal`。
 */
export async function wavePage({ from, swap, stage, signal }: WaveOptions) {
	if (signal?.aborted) return;
	if (current?.gathering()) return current.redirect(swap, signal);
	current?.finish();
	const release =
		getMotionTier() === "full" && !document.hidden
			? motionBudget.acquireMajor("turn")
			: null;
	const paint = release && "startViewTransition" in document ? painter() : null;
	if (!paint) {
		release?.();
		return plain(swap);
	}
	const settled = expectLongFrames();
	const root = document.documentElement;
	const at = centerOf(
		from ?? lastCause() ?? { x: innerWidth / 2, y: innerHeight },
	);
	const { innerWidth: w, innerHeight: h } = window;
	const k = clamp(Math.min(w, h) / 800, 0.62, 1.6);
	const far =
		Math.max(
			...[0, w].flatMap((x) =>
				[0, h].map((y) => Math.hypot(x - at.x, y - at.y)),
			),
		) +
		300 * k;
	const { canvas } = paint;
	canvas.className = "ot-wave";
	canvas.setAttribute("aria-hidden", "true");
	document.body.append(canvas);

	const dips = (stage ?? sinkingOf(from)).map((el) => {
		leaning.get(el)?.stop();
		const { origin, flat, down } = dip(el, at);
		const was = el.style.transformOrigin;
		el.style.transformOrigin = origin;
		const move = el.animate([{ transform: flat }, { transform: down }], {
			duration: GATHER_MS,
			easing: "cubic-bezier(0.55, 0, 0.75, 0.75)",
			fill: "forwards",
		});
		return () => {
			move.cancel();
			el.style.transformOrigin = was;
		};
	});

	/** 此刻的时钟：蓄力时是负的，浪走起来以后是 0 到 1。 */
	let run: Animation | null = null;
	const born = performance.now();
	let frame = 0;
	let live = true;
	const draw = () => {
		if (!live) return;
		if (run) {
			const p = clamp(Number(run.currentTime ?? 0) / RUN_MS);
			paint.paint(at, reachAt(p, far), p, far, 1 - smooth((p - 0.72) / 0.28));
		} else {
			// 越攒越快，涌出来那一刻正在加速，中间不停。
			const g = clamp((performance.now() - born) / GATHER_MS) ** 2.5;
			paint.paint(at, SEED_PX * g, 0, far, smooth(g * 3));
		}
		frame = requestAnimationFrame(draw);
	};
	draw();

	let turn: ReturnType<Document["startViewTransition"]> | null = null;
	let ended: () => void = () => undefined;
	let shown: () => void = () => undefined;
	const thaw = freeze(canvas);
	const clean = () => {
		if (!live) return;
		live = false;
		if (current === mine) current = null;
		listening?.removeEventListener("abort", quit);
		removeEventListener("resize", reshape);
		cancelAnimationFrame(frame);
		turn?.skipTransition();
		for (const undo of dips) undo();
		// 提前结束（窗口变了大小、又换了一页）：画面上的浪淡掉，不当场消失。
		void canvas
			.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 })
			.finished.catch(() => undefined)
			.then(() => {
				canvas.remove();
				paint.free();
			});
		root.removeAttribute("data-wave");
		shown();
		release?.();
		settled();
		ended();
	};
	let swapped = false;
	let next = swap;
	const change = () => {
		if (swapped) return;
		swapped = true;
		for (const undo of dips) undo();
		thaw();
		root.setAttribute("data-wave", "");
		const open = [
			...document.querySelectorAll<HTMLElement>("body > :has([aria-modal])"),
		];
		withEnterDelay(ENTER_DELAY_MS, next);
		// 随旧页一起被带走的浮层，不在新页上再播一次退场。
		for (const el of open) el.style.visibility = "hidden";
		shown = () => {
			for (const el of open) el.style.visibility = "";
		};
	};
	let after: Promise<void> | undefined;
	const done = new Promise<void>((resolve) => {
		ended = resolve;
	}).then(() => after);
	/** 涌出来之前撤回：什么都没换，页面回到原样。 */
	const quit = () => {
		if (swapped) return;
		swapped = true;
		thaw();
		clean();
	};
	let listening: AbortSignal | undefined;
	const listen = (to?: AbortSignal) => {
		listening?.removeEventListener("abort", quit);
		listening = to;
		to?.addEventListener("abort", quit, { once: true });
	};
	listen(signal);
	/** 蓄力时转了屏、改了窗口：量好的起点和大小都不对了，直接换页。地址栏收起那一点高度不算。 */
	const reshape = () => {
		if (swapped) return;
		if (innerWidth === w && Math.abs(innerHeight - h) < 120) return;
		swapped = true;
		thaw();
		after = plain(next);
		clean();
	};
	addEventListener("resize", reshape);
	const mine = {
		gathering: () => live && !swapped,
		redirect: (to: () => void, by?: AbortSignal) => {
			next = to;
			listen(by);
			return done;
		},
		finish: () => {
			change();
			clean();
		},
	};
	current = mine;

	await new Promise((resolve) => setTimeout(resolve, GATHER_MS));
	if (!live) return done;
	let failure: unknown;
	const changing = document.startViewTransition(() => {
		try {
			change();
		} catch (error) {
			failure = error;
		}
	});
	turn = changing;
	// 截图时正好改了窗口大小，浏览器会一直等到超时（约 4 秒）：等不到就自己换页。
	setTimeout(() => {
		if (!swapped) changing.skipTransition();
	}, 500);
	// 浏览器中途放弃了过渡（改了窗口大小）：旧页已经没了，浪也收掉。
	void changing.finished.then(clean, clean);
	try {
		await changing.ready;
	} catch {
		// 浏览器跳过了截图（切到后台、窗口变了大小）：内容已经换好，直接收尾。
		await changing.updateCallbackDone.catch(() => undefined);
		clean();
		if (failure) throw failure;
		return done;
	}
	if (!live) return done;
	if (failure) {
		clean();
		throw failure;
	}
	const old: Keyframe[] = [];
	for (let i = 0; i <= STEPS; i++) {
		const p = i / STEPS;
		// 旧页被浪推着往外走一点。
		const zoom = 1 + 0.05 * (1 - (1 - p) ** 2);
		old.push({ clipPath: hole(at, p, far, k, zoom), scale: String(zoom) });
	}
	const origin = `${at.x}px ${at.y}px`;
	run = root.animate(
		old.map((f) => ({ ...f, transformOrigin: origin })),
		{
			duration: RUN_MS,
			fill: "both",
			pseudoElement: "::view-transition-old(root)",
		},
	);
	void run.finished.then(clean, clean);
	return done;
}
