/**
 * 成森：大树枝头开出小花，晨光里的光点慢慢浮起、明灭。两组点共用一个小着色器。
 */
import * as THREE from "three";
import { STAGE_ENDS } from "../grove";
import type { GrovePalette } from "./groveScene";

const VERTEX = `
attribute float aBirth;
attribute float aSize;
attribute float aSeed;
attribute vec3 color;
uniform float uGrowTime;
uniform float uTime;
uniform float uRise;
uniform float uHeight;
uniform float uPixel;
varying vec3 vColor;
varying float vAlpha;
void main() {
	vec3 p = position;
	float k = clamp((uGrowTime - aBirth) / 900.0, 0.0, 1.0);
	k = 1.0 - (1.0 - k) * (1.0 - k);
	if (uRise > 0.0) {
		p.y = mod(p.y + uRise * uTime * (0.6 + aSeed), uHeight);
		p.x += sin(uTime * 0.6 + aSeed * 6.28) * uRise * 1.6;
	}
	vec4 mv = modelViewMatrix * vec4(p, 1.0);
	gl_PointSize = aSize * k * uPixel * (300.0 / -mv.z);
	gl_Position = projectionMatrix * mv;
	vColor = color;
	vAlpha = k * (uRise > 0.0 ? 0.5 + 0.4 * sin(uTime * 1.4 + aSeed * 6.28) : 1.0);
}
`;

const FRAGMENT = `
uniform float uSoft;
varying vec3 vColor;
varying float vAlpha;
void main() {
	float d = length(gl_PointCoord - 0.5);
	float a = smoothstep(0.5, uSoft, d);
	gl_FragColor = vec4(vColor, a * vAlpha);
	#include <colorspace_fragment>
}
`;

type Spec = {
	positions: number[];
	colors: THREE.Color[];
	birth: number[];
	size: number[];
	seed: number[];
};

function points(
	spec: Spec,
	uniforms: Record<string, THREE.IUniform>,
	additive: boolean,
) {
	const g = new THREE.BufferGeometry();
	g.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(spec.positions, 3),
	);
	g.setAttribute(
		"color",
		new THREE.Float32BufferAttribute(
			spec.colors.flatMap((c) => [c.r, c.g, c.b]),
			3,
		),
	);
	g.setAttribute("aBirth", new THREE.Float32BufferAttribute(spec.birth, 1));
	g.setAttribute("aSize", new THREE.Float32BufferAttribute(spec.size, 1));
	g.setAttribute("aSeed", new THREE.Float32BufferAttribute(spec.seed, 1));
	const material = new THREE.ShaderMaterial({
		vertexShader: VERTEX,
		fragmentShader: FRAGMENT,
		uniforms,
		transparent: true,
		depthWrite: false,
		blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
	});
	const object = new THREE.Points(g, material);
	object.frustumCulled = false;
	return object;
}

/** 花开在树冠上半部的叶柄处，稍微朝外。 */
function blossomSpec(
	stems: THREE.BufferAttribute,
	height: number,
	palette: GrovePalette,
): Spec {
	const spec: Spec = {
		positions: [],
		colors: [],
		birth: [],
		size: [],
		seed: [],
	};
	const colors = palette.blossoms.map((c) => new THREE.Color(c));
	for (let i = 0, n = 0; i < stems.count; i += 8 * 11, n++) {
		const y = stems.getY(i);
		if (y < height * 0.55) continue;
		spec.positions.push(stems.getX(i) * 1.04, y + 0.6, stems.getZ(i) * 1.04);
		spec.colors.push(colors[n % colors.length]);
		spec.birth.push(STAGE_ENDS[3] + ((n * 0.618) % 1) * 1000);
		spec.size.push(2.6 + ((n * 0.37) % 1) * 1.6);
		spec.seed.push((n * 0.73) % 1);
	}
	return spec;
}

function moteSpec(height: number, palette: GrovePalette): Spec {
	const spec: Spec = {
		positions: [],
		colors: [],
		birth: [],
		size: [],
		seed: [],
	};
	const mote = new THREE.Color(palette.mote);
	for (let n = 0; n < 70; n++) {
		const r = (k: number) => ((n + 1) * k) % 1;
		spec.positions.push(
			(r(0.754) - 0.5) * 230,
			r(0.391) * height * 1.3,
			(r(0.587) - 0.75) * 160,
		);
		spec.colors.push(mote);
		spec.birth.push(STAGE_ENDS[3] + r(0.913) * 1200);
		spec.size.push(3 + r(0.271) * 4.5);
		spec.seed.push(r(0.453));
	}
	return spec;
}

export type GlowPoints = {
	update: (time: number, wind: number) => void;
	setPixelRatio: (ratio: number) => void;
};

export function glowPoints(
	scene: THREE.Scene,
	palette: GrovePalette,
	tree: THREE.Group,
	height: number,
): GlowPoints {
	const leaves = tree.children[1] as THREE.Mesh;
	const stems = leaves.geometry.getAttribute("aStem") as THREE.BufferAttribute;
	const shared = {
		uGrowTime: { value: 0 },
		uTime: { value: 0 },
		uPixel: { value: 1 },
	};
	const blossomUniforms = {
		...shared,
		uRise: { value: 0 },
		uHeight: { value: height * 1.3 },
		uSoft: { value: 0.3 },
	};
	const moteUniforms = {
		...shared,
		uRise: { value: 4 },
		uHeight: { value: height * 1.3 },
		uSoft: { value: 0 },
	};
	tree.add(points(blossomSpec(stems, height, palette), blossomUniforms, false));
	scene.add(points(moteSpec(height, palette), moteUniforms, true));
	return {
		update: (time, wind) => {
			shared.uGrowTime.value = time;
			shared.uTime.value = time / 1000;
			moteUniforms.uRise.value = wind > 0 ? 4 : 0;
		},
		setPixelRatio: (ratio) => {
			shared.uPixel.value = ratio;
		},
	};
}
