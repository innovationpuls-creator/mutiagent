/**
 * 登录页树林的三维场景（docs/ui-design/14）：一棵大树按五个阶段长大，远处四棵小树在成林时长出，
 * 成森时枝头开花、晨光里浮起光点。透明背景，透出页面的暖桃画布与太阳。
 * 只在登录页按需加载（不进首屏包，验收 PF-9）。
 */
import * as THREE from "three";
import { GROW_MS, STAGE_ENDS } from "../grove";
import leafUrl from "./ash-leaf.png";
import { type GlowPoints, glowPoints } from "./glowPoints";
import {
	branchMaterial,
	type GrowthUniforms,
	growthUniforms,
	leafMaterial,
} from "./growthMaterials";
import {
	type GrowthOptions,
	type GrowthTimeline,
	generateTree,
} from "./growthTree";
import { FAR_TREES, MAIN_TREE, TREE_SPAN } from "./presets";

export type GrovePalette = {
	bark: string;
	barkFar: string;
	leaf: string;
	leafFar: string;
	blossoms: [string, string];
	mote: string;
	ground: string;
	/** 地面那圈暖光（CSS 颜色，画在 2D 画布上） */
	groundGlow: string;
	/** 同色全透明：渐变不经过黑色，边缘不发灰 */
	groundFade: string;
	fog: string;
	sky: string;
	sun: string;
};

export type GroveHandle = {
	/** time：生长时间轴（毫秒）；wind：0 为静止；lean：指针方向（-1–1） */
	render: (time: number, wind: number, lean: number) => void;
	resize: (width: number, height: number) => void;
	dispose: () => void;
	/** 叶子贴图到位（静止画面要等它） */
	ready: Promise<void>;
};

const color = (value: string) => new THREE.Color(value);

type Planted = {
	group: THREE.Group;
	uniforms: GrowthUniforms;
	offset: number;
	pace: number;
	height: number;
};

function plant(
	options: GrowthOptions,
	timeline: GrowthTimeline,
	tint: { bark: string; leaf: string },
	map: THREE.Texture,
) {
	const uniforms = growthUniforms();
	const geometry = generateTree(options, timeline);
	const group = new THREE.Group();
	group.add(
		new THREE.Mesh(
			geometry.branches,
			branchMaterial(color(tint.bark), uniforms),
		),
	);
	group.add(
		new THREE.Mesh(
			geometry.leaves,
			leafMaterial(color(tint.leaf), map, uniforms),
		),
	);
	return { group, uniforms, height: geometry.height };
}

/** 主树在 0～叶茂结束之间长成；远处的树压缩到成林那一段，依次长出。 */
function plantGrove(
	scene: THREE.Scene,
	palette: GrovePalette,
	map: THREE.Texture,
): Planted[] {
	const main = plant(
		MAIN_TREE.options,
		MAIN_TREE.timeline,
		{ bark: palette.bark, leaf: palette.leaf },
		map,
	);
	scene.add(main.group);
	const planted: Planted[] = [{ ...main, offset: 0, pace: 1 }];
	FAR_TREES.forEach((far, i) => {
		const tree = plant(
			far.options,
			MAIN_TREE.timeline,
			{ bark: palette.barkFar, leaf: palette.leafFar },
			map,
		);
		tree.group.position.set(far.x, 0, far.z);
		tree.group.scale.setScalar(far.scale);
		tree.group.rotation.y = far.turn;
		scene.add(tree.group);
		const window = STAGE_ENDS[3] - STAGE_ENDS[2];
		const start = STAGE_ENDS[2] + (i * window) / (FAR_TREES.length + 1);
		planted.push({ ...tree, offset: start, pace: TREE_SPAN / (window * 0.9) });
	});
	return planted;
}

function groundDisc(palette: GrovePalette) {
	const size = 128;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const glow = ctx.createRadialGradient(
			size / 2,
			size / 2,
			0,
			size / 2,
			size / 2,
			size / 2,
		);
		glow.addColorStop(0, palette.groundGlow);
		glow.addColorStop(1, palette.groundFade);
		ctx.fillStyle = glow;
		ctx.fillRect(0, 0, size, size);
	}
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	const disc = new THREE.Mesh(
		new THREE.CircleGeometry(95, 48),
		new THREE.MeshBasicMaterial({
			map: texture,
			transparent: true,
			opacity: 0.75,
			depthWrite: false,
			fog: false,
		}),
	);
	disc.rotation.x = -Math.PI / 2;
	disc.position.y = -0.2;
	return disc;
}

function lights(scene: THREE.Scene, palette: GrovePalette) {
	scene.add(
		new THREE.HemisphereLight(color(palette.sky), color(palette.ground), 2.2),
	);
	const sun = new THREE.DirectionalLight(color(palette.sun), 2.4);
	sun.position.set(80, 140, 60);
	scene.add(sun);
	return sun;
}

/** 让大树占画布高度约八成；窄画布再退远一些，左右的小树不被切掉太多。 */
function frame(
	camera: THREE.PerspectiveCamera,
	height: number,
	aspect: number,
) {
	const fov = (camera.fov * Math.PI) / 180;
	const fitH = (height * 1.08) / 2 / Math.tan(fov / 2);
	const fitW = (height * 1.25) / 2 / Math.tan(fov / 2) / Math.min(1, aspect);
	return {
		distance: Math.max(fitH, fitW),
		target: new THREE.Vector3(0, height * 0.47, 0),
	};
}

/** 镜头先贴近幼苗，随着长大慢慢退后，到成林时把整片林子收进画面。 */
function pullBack(time: number) {
	const t = THREE.MathUtils.clamp(
		(time - 500) / (STAGE_ENDS[1] + 600 - 500),
		0,
		1,
	);
	return t * t * (3 - 2 * t);
}

function aim(
	camera: THREE.PerspectiveCamera,
	view: { distance: number; target: THREE.Vector3 },
	pull: number,
	azimuth: number,
) {
	const distance = view.distance * (0.5 + 0.5 * pull);
	const y = view.target.y * (0.36 + 0.64 * pull);
	camera.position.set(
		Math.sin(azimuth) * distance,
		y * 0.82,
		Math.cos(azimuth) * distance,
	);
	camera.lookAt(0, y, 0);
}

export function createGrove(
	canvas: HTMLCanvasElement,
	palette: GrovePalette,
): GroveHandle {
	const renderer = new THREE.WebGLRenderer({
		canvas,
		alpha: true,
		antialias: true,
		powerPreference: "low-power",
	});
	// 透明清屏：画面底色就是页面的纸面渐变
	renderer.setClearAlpha(0);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	const scene = new THREE.Scene();
	scene.fog = new THREE.Fog(color(palette.fog), 160, 420);
	const camera = new THREE.PerspectiveCamera(30, 1, 1, 900);
	const loader = new THREE.TextureLoader();
	let resolveReady = () => {};
	const ready = new Promise<void>((resolve) => {
		resolveReady = resolve;
	});
	const map = loader.load(
		leafUrl,
		() => resolveReady(),
		undefined,
		() => resolveReady(),
	);
	map.colorSpace = THREE.SRGBColorSpace;
	const sun = lights(scene, palette);
	scene.add(groundDisc(palette));
	const trees = plantGrove(scene, palette, map);
	const main = trees[0];
	const glow: GlowPoints = glowPoints(scene, palette, main.group, main.height);
	let view = frame(camera, main.height, 1);

	const render = (time: number, wind: number, lean: number) => {
		for (const tree of trees) {
			tree.uniforms.uGrowTime.value = Math.max(
				0,
				(time - tree.offset) * tree.pace,
			);
			tree.uniforms.uTime.value = time / 1000;
			tree.uniforms.uWind.value = wind;
		}
		const bloom = THREE.MathUtils.clamp(
			(time - STAGE_ENDS[3]) / (GROW_MS - STAGE_ENDS[3]),
			0,
			1,
		);
		sun.intensity = 2.4 + bloom * 0.6;
		glow.update(time, wind);
		const drift = wind > 0 ? Math.sin(time * 0.00007) * 0.1 : 0;
		aim(camera, view, pullBack(time), lean * 0.22 + drift);
		renderer.render(scene, camera);
	};

	const resize = (width: number, height: number) => {
		const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
		renderer.setPixelRatio(ratio);
		glow.setPixelRatio(ratio);
		renderer.setSize(width, height, false);
		camera.aspect = width / height;
		view = frame(camera, main.height, camera.aspect);
		camera.updateProjectionMatrix();
	};

	const dispose = () => {
		scene.traverse((object) => {
			if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
				object.geometry.dispose();
				const material = object.material as THREE.Material & {
					map?: THREE.Texture | null;
				};
				material.map?.dispose();
				material.dispose();
			}
		});
		renderer.dispose();
		renderer.forceContextLoss();
	};

	return { render, resize, dispose, ready };
}
