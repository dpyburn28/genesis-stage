import * as THREE from "three";
import { defineGenerator, type Context } from "@gen-stage/contract";
import { generateWildflowers, type Wildflower, type WildflowerParams } from "./generate";

export type { Wildflower, WildflowerParams } from "./generate";

interface WindVector { x: number; y: number; z: number }

function createBloomGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const petalIndices: number[] = [];
  function vertex(x: number, y: number, z: number, u: number, v: number, center = false): void {
    positions.push(x, y, z);
    colors.push(1, center ? 0.62 : 1, center ? 0.04 : 1);
    uvs.push(u, v);
    petalIndices.push(-1);
  }
  function triangle(
    a: [number, number, number, number, number],
    b: [number, number, number, number, number],
    c: [number, number, number, number, number],
    center = false,
  ): void {
    for (const point of [a, b, c]) {
      vertex(...point, center);
    }
  }
  for (let petal = 0; petal < 9; petal += 1) {
    const angle = petal * Math.PI * 2 / 9;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const radialSteps = 5;
    const widthSteps = 4;
    const point = (radialStep: number, widthStep: number): [number, number, number, number, number] => {
      const radial = radialStep / radialSteps;
      const across = widthStep / widthSteps * 2 - 1;
      const length = 0.12 + radial * 1.0;
      const halfWidth = (0.11 + 0.22 * Math.sin(radial * Math.PI)) * (1 - radial * 0.28);
      const side = across * halfWidth;
      const x = dx * length - dz * side;
      const z = dz * length + dx * side;
      const archedMidrib = 0.14 * Math.sin(radial * Math.PI);
      const cuppedEdges = 0.07 * across * across * Math.sin(radial * Math.PI);
      const curledTip = 0.24 * radial * radial * radial;
      const asymmetricCurl = 0.025 * across * radial * radial;
      const y = archedMidrib + cuppedEdges - curledTip - asymmetricCurl + (petal % 2) * 0.008;
      return [x, y, z, widthStep / widthSteps, radial];
    };
    for (let radialStep = 0; radialStep < radialSteps; radialStep += 1) {
      for (let widthStep = 0; widthStep < widthSteps; widthStep += 1) {
        const a = point(radialStep, widthStep);
        const b = point(radialStep + 1, widthStep);
        const c = point(radialStep + 1, widthStep + 1);
        const d = point(radialStep, widthStep + 1);
        const start = positions.length / 3;
        triangle(a, b, d);
        triangle(b, c, d);
        for (let index = start; index < positions.length / 3; index += 1) {
          petalIndices[index] = petal;
        }
      }
    }
  }
  for (let segment = 0; segment < 14; segment += 1) {
    const a = segment * Math.PI * 2 / 14;
    const b = (segment + 1) * Math.PI * 2 / 14;
    triangle(
      [0, 0.045, 0, 0.5, 0.5],
      [Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5],
      [Math.cos(b) * 0.22, 0.02, Math.sin(b) * 0.22, 0.5 + Math.cos(b) * 0.5, 0.5 + Math.sin(b) * 0.5],
      true,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("petalIndex", new THREE.Float32BufferAttribute(petalIndices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export const wildflowers = defineGenerator<WildflowerParams, Wildflower[]>({
  id: "wildflowers",
  apiVersion: 1,
  title: "Wildflowers",
  version: "0.1.0",
  role: "generator",
  schema: {
    seed: { type: "seed", default: 21, effect: "regenerate", automatable: false },
    count: { type: "integer", default: 600, min: 1, max: 5000, effect: "regenerate", automatable: false },
    fieldSize: { type: "number", default: 600, min: 10, max: 2000, step: 10, effect: "regenerate", automatable: false },
    clustering: { type: "number", default: 0.7, min: 0, max: 1, step: 0.05, effect: "regenerate", automatable: false },
    height: { type: "number", default: 110, min: 1, max: 250, step: 1, effect: "uniform" },
    bloomSize: { type: "number", default: 10, min: 1, max: 40, step: 0.5, effect: "uniform" },
    color: { type: "color", default: "#fff4db", effect: "uniform" },
    accentColor: { type: "color", default: "#dc80ba", effect: "uniform" },
    stemColor: { type: "color", default: "#42763c", effect: "uniform" },
    sway: { type: "number", default: 1, min: 0, max: 3, step: 0.05, effect: "uniform" },
    bloomVariation: { type: "number", default: 0.65, min: 0, max: 1, step: 0.01, effect: "uniform" },
    bloomCurl: { type: "number", default: 0.8, min: 0, max: 1.5, step: 0.01, effect: "uniform" },
    bloomTilt: { type: "number", default: 0.35, min: 0, max: 1, step: 0.01, effect: "uniform" },
    bloomSizeVariation: { type: "number", default: 0.45, min: 0, max: 1, step: 0.01, effect: "uniform" },
    bloomPetalVariation: { type: "number", default: 0.75, min: 0, max: 1, step: 0.01, effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  requires: [
    { capability: "field.height", optional: true },
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
  ],
  presets: [
    { id: "wildflower-meadow", title: "Meadow mix", params: {} },
    { id: "wildflower-daisies", title: "Scattered daisies", params: { count: 400, clustering: 0.15, color: "#fff8e9", accentColor: "#fff8e9" } },
    { id: "wildflower-windswept", title: "Windswept blooms", params: { count: 450, clustering: 0.55, height: 135, color: "#d9b8ed", accentColor: "#f2db8b", sway: 1.8 } },
  ],
  generate: generateWildflowers,
  create(flowers, ctx, initialParams) {
    let params = { ...initialParams };
    let currentContext = ctx;
    const stemGeometry = new THREE.CylinderGeometry(0.3, 0.5, 1, 5);
    stemGeometry.translate(0, 0.5, 0);
    const bloomGeometry = createBloomGeometry();
    const stemMaterial = new THREE.MeshBasicMaterial({ color: params.stemColor });
    const bloomMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const bloomShapeUniforms = {
      u_bloomVariation: { value: params.bloomVariation },
      u_bloomCurl: { value: params.bloomCurl },
      u_bloomPetalVariation: { value: params.bloomPetalVariation },
    };
    bloomMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, bloomShapeUniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
attribute vec4 instanceBloomShape;
attribute float instancePetalCount;
attribute float petalIndex;
uniform float u_bloomVariation;
uniform float u_bloomCurl;
uniform float u_bloomPetalVariation;
varying float v_petalIndex;
varying float v_petalCount;`)
        .replace("#include <begin_vertex>", `vec3 transformed = vec3(position);
vec2 radial = transformed.xz;
float radialLength = length(radial);
vec2 shapeAxis = vec2(cos(instanceBloomShape.w * 6.28318530718), sin(instanceBloomShape.w * 6.28318530718));
vec2 shapeCross = vec2(-shapeAxis.y, shapeAxis.x);
float along = dot(radial, shapeAxis);
float across = dot(radial, shapeCross);
float lengthScale = 1.0 + (instanceBloomShape.x - 0.5) * 0.75 * u_bloomVariation;
float widthScale = 1.0 + (instanceBloomShape.y - 0.5) * 0.55 * u_bloomVariation;
transformed.xz = shapeAxis * along * lengthScale + shapeCross * across * widthScale;
transformed.y += (instanceBloomShape.z - 0.5) * 0.7 * u_bloomCurl
  * smoothstep(0.1, 1.15, radialLength) * pow(clamp(radialLength / 1.12, 0.0, 1.0), 1.5);`);
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `v_petalIndex = petalIndex;
v_petalCount = mix(7.0, instancePetalCount, u_bloomPetalVariation);
#include <project_vertex>`,
      );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
varying float v_petalIndex;
varying float v_petalCount;`)
        .replace("#include <opaque_fragment>", `if (v_petalIndex >= 0.0 && v_petalIndex >= v_petalCount) discard;
#include <opaque_fragment>`);
    };
    bloomMaterial.customProgramCacheKey = () => "wildflower-bloom-shape-v1";
    const stems = new THREE.InstancedMesh(stemGeometry, stemMaterial, flowers.length);
    const blooms = new THREE.InstancedMesh(bloomGeometry, bloomMaterial, flowers.length);
    const bloomShape = new THREE.InstancedBufferAttribute(new Float32Array(flowers.length * 4), 4);
    flowers.forEach((flower, index) => {
      bloomShape.setXYZW(index, flower.shapeLength, flower.shapeWidth, flower.curl, flower.shapeAngle);
    });
    blooms.geometry.setAttribute("instanceBloomShape", bloomShape);
    const instancePetalCount = new THREE.InstancedBufferAttribute(new Float32Array(flowers.length), 1);
    flowers.forEach((flower, index) => instancePetalCount.setX(index, flower.petalCount));
    blooms.geometry.setAttribute("instancePetalCount", instancePetalCount);
    stems.name = "Wildflower stems";
    blooms.name = "Wildflower blooms";
    stems.frustumCulled = false;
    blooms.frustumCulled = false;
    const root = new THREE.Group();
    root.name = "Wildflowers";
    root.add(stems, blooms);

    function updateColors(): void {
      const first = new THREE.Color(params.color);
      const second = new THREE.Color(params.accentColor);
      const color = new THREE.Color();
      flowers.forEach((flower, index) => {
        color.copy(first).lerp(second, flower.colorMix);
        blooms.setColorAt(index, color);
      });
      if (blooms.instanceColor) blooms.instanceColor.needsUpdate = true;
      stemMaterial.color.set(params.stemColor);
    }

    function updateMatrices(context: Context): void {
      const terrain = context.fields.get<number>("field.height");
      const wind = context.fields.get<WindVector>(params.windField);
      const windSamples = new Map<number, WindVector>();
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const direction = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      const spin = new THREE.Quaternion();
      const tilt = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      flowers.forEach((flower, index) => {
        const ground = terrain?.sample(flower.x, 0, flower.z, context.time.t) ?? 0;
        const cellX = Math.min(7, Math.max(0, Math.floor((flower.x / params.fieldSize + 0.5) * 8)));
        const cellZ = Math.min(7, Math.max(0, Math.floor((flower.z / params.fieldSize + 0.5) * 8)));
        const key = cellZ * 8 + cellX;
        let breeze = windSamples.get(key);
        if (!breeze && wind) {
          const x = ((cellX + 0.5) / 8 - 0.5) * params.fieldSize;
          const z = ((cellZ + 0.5) / 8 - 0.5) * params.fieldSize;
          const y = (terrain?.sample(x, 0, z, context.time.t) ?? 0) + params.height / 2;
          breeze = wind.sample(x, y, z, context.time.t);
          windSamples.set(key, breeze);
        }
        const height = params.height * flower.heightScale;
        const width = params.bloomSize * 0.08;
        direction.set((breeze?.x ?? 0) * params.sway * 0.35, height,
          (breeze?.z ?? 0) * params.sway * 0.35).normalize();
        rotation.setFromUnitVectors(up, direction);
        position.set(flower.x, ground, flower.z);
        scale.set(width, height, width);
        matrix.compose(position, rotation, scale);
        stems.setMatrixAt(index, matrix);
        position.addScaledVector(direction, height);
        spin.setFromAxisAngle(up, flower.rotation);
        rotation.multiply(spin);
        tilt.setFromEuler(new THREE.Euler(
          flower.tiltX * 0.42 * params.bloomTilt,
          0,
          flower.tiltZ * 0.42 * params.bloomTilt,
          "XYZ",
        ));
        rotation.multiply(tilt);
        const sizeVariation = 1 + (flower.bloomScale - 1) * params.bloomSizeVariation;
        scale.setScalar(params.bloomSize * sizeVariation);
        matrix.compose(position, rotation, scale);
        blooms.setMatrixAt(index, matrix);
      });
      stems.instanceMatrix.needsUpdate = true;
      blooms.instanceMatrix.needsUpdate = true;
    }

    updateColors();
    updateMatrices(ctx);
    return {
      root,
      update(_dt, context) {
        currentContext = context;
        updateMatrices(context);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined || changed.accentColor !== undefined || changed.stemColor !== undefined) {
          updateColors();
        }
        if (changed.height !== undefined || changed.bloomSize !== undefined || changed.sway !== undefined
          || changed.bloomSizeVariation !== undefined) {
          updateMatrices(currentContext);
        }
        if (changed.bloomTilt !== undefined) updateMatrices(currentContext);
        if (changed.bloomVariation !== undefined) {
          bloomShapeUniforms.u_bloomVariation.value = params.bloomVariation;
        }
        if (changed.bloomCurl !== undefined) {
          bloomShapeUniforms.u_bloomCurl.value = params.bloomCurl;
        }
        if (changed.bloomPetalVariation !== undefined) {
          bloomShapeUniforms.u_bloomPetalVariation.value = params.bloomPetalVariation;
        }
      },
      dispose() {
        stems.dispose();
        blooms.dispose();
        stemGeometry.dispose();
        bloomGeometry.dispose();
        stemMaterial.dispose();
        bloomMaterial.dispose();
        root.clear();
      },
    };
  },
});
