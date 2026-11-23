import * as THREE from "three";
import { defineGenerator } from "@gen-stage/contract";
import { generateRockFormations, type RockDatum, type RockFormationParams, type RockVariant } from "./generate";
import { createRockGeometry } from "./geometry";

export type { Formation, RockDatum, RockFormationParams, RockShape, RockVariant } from "./generate";
export { createRockGeometry } from "./geometry";

export const rockFormations = defineGenerator<RockFormationParams, RockDatum[]>({
  id: "rock-formations",
  apiVersion: 1,
  title: "Rock formations",
  version: "0.1.0",
  role: "generator",
  requires: [
    { capability: "field.height", optional: true },
    { capability: "field.sun", optional: true },
  ],
  schema: {
    seed: { type: "seed", default: 97, effect: "regenerate", automatable: false },
    formation: { type: "enum", default: "scatter", options: ["scatter", "circle", "arc", "cluster"], effect: "regenerate" },
    shape: { type: "enum", default: "boulders", options: ["boulders", "standing-stones", "outcrops", "mixed"], effect: "regenerate" },
    count: { type: "integer", default: 32, min: 1, max: 160, effect: "regenerate", automatable: false },
    area: { type: "number", default: 600, min: 10, max: 2000, step: 10, effect: "regenerate" },
    spacing: { type: "number", default: 18, min: 0, max: 100, step: 1, effect: "regenerate" },
    circleRadius: { type: "number", default: 120, min: 5, max: 600, step: 5, effect: "regenerate" },
    arcAngle: { type: "number", default: 240, min: 30, max: 360, step: 5, unit: "deg", effect: "regenerate" },
    scale: { type: "number", default: 18, min: 0.5, max: 100, step: 0.5, effect: "regenerate" },
    scaleVariation: { type: "number", default: 0.55, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    heightRatio: { type: "number", default: 1.8, min: 0.25, max: 8, step: 0.05, effect: "regenerate" },
    widthVariation: { type: "number", default: 0.45, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    lean: { type: "number", default: 8, min: 0, max: 30, step: 0.5, unit: "deg", effect: "regenerate" },
    erosion: { type: "number", default: 0.65, min: 0, max: 1, step: 0.01, effect: "regenerate" },
    layers: { type: "integer", default: 4, min: 1, max: 8, effect: "regenerate" },
    altitude: { type: "number", default: 0, min: -100, max: 1000, step: 1, effect: "regenerate" },
    rotationSpread: { type: "number", default: 80, min: 0, max: 180, step: 1, unit: "deg", effect: "regenerate" },
    roughness: { type: "number", default: 0.88, min: 0, max: 1, step: 0.01, effect: "uniform" },
    color: { type: "color", default: "#77736c", effect: "uniform" },
    variationColor: { type: "color", default: "#b0aa9d", effect: "uniform" },
  },
  presets: [
    {
      id: "rocks-scattered",
      title: "Scattered boulders",
      params: {},
    },
    {
      id: "rocks-stone-circle",
      title: "Stone circle",
      params: {
        formation: "circle", shape: "standing-stones", count: 18, circleRadius: 145,
        scale: 25, scaleVariation: 0.3, heightRatio: 3.8, widthVariation: 0.25,
        lean: 6, rotationSpread: 20, color: "#6e706c", variationColor: "#a5a196",
      },
    },
    {
      id: "rocks-desert-outcrop",
      title: "Desert outcrop",
      params: {
        formation: "cluster", shape: "outcrops", count: 28, area: 560, spacing: 12,
        scale: 38, scaleVariation: 0.68, heightRatio: 2.2, widthVariation: 0.5,
        lean: 2, erosion: 0.8, layers: 6, rotationSpread: 150,
        color: "#9f7048", variationColor: "#d4a66b",
      },
    },
  ],
  generate: generateRockFormations,
  create(rocks, ctx, params) {
    const variants: RockVariant[] = ["boulder", "monolith", "strata"];
    const grouped = variants.map((variant) => ({
      variant,
      rocks: rocks.filter((rock) => rock.variant === variant),
    })).filter((group) => group.rocks.length > 0);
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: params.roughness,
      vertexColors: false,
      flatShading: false,
    });
    const sunDirection = { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRockSunDirection = sunDirection;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vRockPosition;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRockPosition = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uRockSunDirection;\nvarying vec3 vRockPosition;")
        .replace("#include <color_fragment>", `#include <color_fragment>
float rockGrain = sin(vRockPosition.x * 31.0 + sin(vRockPosition.z * 17.0))
  * sin(vRockPosition.y * 37.0 + vRockPosition.z * 11.0);
diffuseColor.rgb *= 0.96 + rockGrain * 0.04;`)
        .replace("#include <opaque_fragment>", `vec3 rockLight = normalize(mat3(viewMatrix) * uRockSunDirection);
outgoingLight += diffuseColor.rgb * (0.28 + 0.48 * max(dot(normal, rockLight), 0.0));
#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => "gen-stage-rock-surface-v1";
    function updateSun(context: typeof ctx): void {
      const direction = context.fields.get<{ direction: { x: number; y: number; z: number } }>("field.sun")
        ?.sample(0, 0, 0, context.time.t)?.direction;
      if (direction) {
        sunDirection.value.set(direction.x, direction.y, direction.z);
        if (sunDirection.value.lengthSq() > 0) sunDirection.value.normalize();
        else sunDirection.value.set(0.45, 0.8, 0.35).normalize();
      } else {
        sunDirection.value.set(0.45, 0.8, 0.35).normalize();
      }
    }
    updateSun(ctx);
    const root = new THREE.Group();
    root.name = "Rock formations";
    const geometries: THREE.BufferGeometry[] = [];
    const meshes: THREE.InstancedMesh[] = [];
    const groups: Array<{ mesh: THREE.InstancedMesh; rocks: RockDatum[] }> = [];
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const tilt = new THREE.Quaternion();
    const yaw = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const xAxis = new THREE.Vector3(1, 0, 0);
    const zAxis = new THREE.Vector3(0, 0, 1);

    for (const group of grouped) {
      const geometry = createRockGeometry(group.variant, params.erosion, params.layers);
      geometries.push(geometry);
      const mesh = new THREE.InstancedMesh(geometry, material, group.rocks.length);
      mesh.name = `Rock ${group.variant}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      meshes.push(mesh);
      groups.push({ mesh, rocks: group.rocks });
      root.add(mesh);
      group.rocks.forEach((rock, index) => {
        const burial = rock.scale * Math.min(0.18, 0.06 + params.erosion * 0.04);
        position.set(rock.x, rock.groundY + params.altitude - burial, rock.z);
        yaw.setFromAxisAngle(up, rock.yaw);
        tilt.setFromAxisAngle(xAxis, rock.tiltX).premultiply(
          new THREE.Quaternion().setFromAxisAngle(zAxis, rock.tiltZ),
        );
        rotation.copy(yaw).multiply(tilt);
        scale.set(rock.scale * rock.width, rock.scale * rock.height, rock.scale * rock.depth);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }

    function updateColors(): void {
      const primary = new THREE.Color(params.color);
      const variation = new THREE.Color(params.variationColor);
      const tint = new THREE.Color();
      for (const group of groups) {
        group.rocks.forEach((rock, index) => {
          tint.copy(primary).lerp(variation, rock.colorMix);
          group.mesh.setColorAt(index, tint);
        });
        if (group.mesh.instanceColor) group.mesh.instanceColor.needsUpdate = true;
      }
      material.roughness = params.roughness;
    }
    updateColors();

    return {
      root,
      update(_dt, context) {
        updateSun(context);
      },
      setParams(changed) {
        params = { ...params, ...changed };
        if (changed.color !== undefined || changed.variationColor !== undefined || changed.roughness !== undefined) {
          updateColors();
        }
      },
      dispose() {
        for (const mesh of meshes) mesh.dispose();
        for (const geometry of geometries) geometry.dispose();
        material.dispose();
        root.clear();
      },
    };
  },
});
