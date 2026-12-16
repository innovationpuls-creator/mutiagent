/**
 * 树的材质：在 Phong 材质上插入生长与风的顶点代码。
 * 叶子的风摆沿用 EZ-Tree 的做法（三个频率叠加、越靠叶尖摆得越多），见 LICENSE-ez-tree.txt。
 */
import * as THREE from "three";

export type GrowthUniforms = {
	uGrowTime: { value: number };
	uTime: { value: number };
	uWind: { value: number };
};

export function growthUniforms(): GrowthUniforms {
	return { uGrowTime: { value: 0 }, uTime: { value: 0 }, uWind: { value: 1 } };
}

const HEADER = `
uniform float uGrowTime;
uniform float uTime;
uniform float uWind;
`;

/** 枝条：这一圈还没长到时缩在上一圈的中心；长出来之后越高摆得越多。 */
const BRANCH_VERTEX = `
float growK = clamp((uGrowTime - aGrow.x) / max(aGrow.y - aGrow.x, 1.0), 0.0, 1.0);
growK = 1.0 - (1.0 - growK) * (1.0 - growK);
vec3 transformed = mix(aAnchor, position, growK);
float swayH = max(transformed.y, 0.0);
float sway = uWind * swayH * swayH * 0.00005;
transformed.x += sway * (0.7 * sin(uTime * 0.9 + transformed.y * 0.04) + 0.3 * sin(uTime * 1.7));
transformed.z += sway * 0.5 * sin(uTime * 1.1 + transformed.x * 0.05);
`;

/** 叶子：从叶柄展开（带一点回弹），随后跟着风摆。 */
const LEAF_VERTEX = `
float leafK = clamp((uGrowTime - aStem.w) / 520.0, 0.0, 1.0);
float leafS = leafK <= 0.0 ? 0.0 : 1.0 + 2.2 * pow(leafK - 1.0, 3.0) + 1.2 * pow(leafK - 1.0, 2.0);
vec3 transformed = aStem.xyz + (position - aStem.xyz) * leafS;
float stemH = max(aStem.y, 0.0);
transformed.x += uWind * stemH * stemH * 0.00005 * (0.7 * sin(uTime * 0.9 + aStem.y * 0.04) + 0.3 * sin(uTime * 1.7));
float windOffset = dot(aStem.xyz, vec3(0.13, 0.07, 0.11)) * 6.28;
vec3 windStrength = vec3(0.45, 0.0, 0.45) * uWind;
transformed += uv.y * windStrength * (
	0.5 * sin(uTime * 0.5 + windOffset) +
	0.3 * sin(2.0 * uTime * 0.5 + 1.3 * windOffset) +
	0.2 * sin(5.0 * uTime * 0.5 + 1.5 * windOffset)
);
`;

function inject(
	material: THREE.Material,
	uniforms: GrowthUniforms,
	attributes: string,
	body: string,
) {
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader =
			`${HEADER}${attributes}${shader.vertexShader}`.replace(
				"#include <begin_vertex>",
				body,
			);
	};
}

export function branchMaterial(color: THREE.Color, uniforms: GrowthUniforms) {
	const material = new THREE.MeshPhongMaterial({ color, shininess: 6 });
	inject(
		material,
		uniforms,
		"attribute vec2 aGrow;\nattribute vec3 aAnchor;\n",
		BRANCH_VERTEX,
	);
	return material;
}

export function leafMaterial(
	color: THREE.Color,
	map: THREE.Texture,
	uniforms: GrowthUniforms,
) {
	const material = new THREE.MeshPhongMaterial({
		color,
		map,
		side: THREE.DoubleSide,
		alphaTest: 0.5,
		shininess: 4,
		// 抬亮叶片的暗部，贴近页面的粉彩基调
		emissive: color.clone().multiplyScalar(0.22),
		dithering: true,
	});
	inject(material, uniforms, "attribute vec4 aStem;\n", LEAF_VERTEX);
	return material;
}
