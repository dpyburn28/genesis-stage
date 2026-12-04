import { createSeededRandom, defineSimulation, type Context, type SampledField } from "@gen-stage/contract";
import * as THREE from "three";

export interface SandParams {
  seed: number;
  saltation: number;
  creep: number;
  avalanche: number;
  fieldSize: number;
  launchSpeed: number;
  launchThreshold: number;
  gravity: number;
  airDrag: number;
  creepSpeed: number;
  angleOfRepose: number;
  avalancheSpeed: number;
  grainSize: number;
  opacity: number;
  color: string;
  windField: string;
}

interface WindVector { x: number; y: number; z: number }
const STRIDE = 7;
const GRID = 16;

function assertParams(params: SandParams): void {
  const counts = [params.saltation, params.creep, params.avalanche];
  if (!counts.every((count) => Number.isInteger(count) && count >= 0)
    || counts.reduce((sum, count) => sum + count, 0) > 16000
    || !Number.isInteger(params.seed) || !Number.isFinite(params.seed)
    || ![params.fieldSize, params.launchSpeed, params.launchThreshold, params.gravity, params.airDrag,
      params.creepSpeed, params.angleOfRepose, params.avalancheSpeed, params.grainSize, params.opacity]
      .every(Number.isFinite)
    || params.fieldSize <= 0 || params.launchSpeed <= 0 || params.gravity < 0 || params.airDrag < 0
    || params.launchThreshold < 0 || params.creepSpeed < 0 || params.avalancheSpeed < 0
    || params.angleOfRepose < 0 || params.angleOfRepose >= 90 || params.grainSize <= 0
    || params.opacity < 0 || params.opacity > 1 || !/^#[\da-f]{6}$/i.test(params.color)) {
    throw new Error("Invalid sand simulation parameters");
  }
}

export const sand = defineSimulation<SandParams>({
  id: "simulation.sand",
  apiVersion: 1,
  title: "Sand particles",
  version: "0.1.0",
  role: "simulation",
  requires: [
    { capability: "field.wind", optional: true },
    { capability: "field.turbulence", optional: true },
    { capability: "field.height", optional: true },
  ],
  schema: {
    seed: { type: "seed", default: 1, effect: "regenerate", automatable: false },
    saltation: { type: "integer", default: 3000, min: 0, max: 8000, effect: "rebuild", automatable: false },
    creep: { type: "integer", default: 2000, min: 0, max: 5000, effect: "rebuild", automatable: false },
    avalanche: { type: "integer", default: 500, min: 0, max: 2000, effect: "rebuild", automatable: false },
    fieldSize: { type: "number", default: 1200, min: 10, max: 5000, effect: "rebuild", automatable: false },
    launchSpeed: { type: "number", default: 35, min: 1, max: 80, effect: "uniform" },
    launchThreshold: { type: "number", default: 6, min: 0, max: 20, effect: "uniform" },
    gravity: { type: "number", default: 180, min: 0, max: 400, effect: "uniform" },
    airDrag: { type: "number", default: 1.5, min: 0, max: 5, effect: "uniform" },
    creepSpeed: { type: "number", default: 0.06, min: 0, max: 0.2, step: 0.005, effect: "uniform" },
    angleOfRepose: { type: "number", default: 34, min: 20, max: 45, effect: "uniform" },
    avalancheSpeed: { type: "number", default: 15, min: 0, max: 40, effect: "uniform" },
    grainSize: { type: "number", default: 2.5, min: 0.1, max: 12, effect: "uniform" },
    opacity: { type: "number", default: 0.7, min: 0, max: 1, step: 0.01, effect: "uniform" },
    color: { type: "color", default: "#c5a36a", effect: "uniform" },
    windField: { type: "enum", label: "Wind field", default: "field.wind", options: ["field.wind", "field.turbulence"], effect: "rebuild" },
  },
  create(ctx, initial, seed) {
    let params = { ...initial };
    assertParams(params);
    const count = params.saltation + params.creep + params.avalanche;
    const random = createSeededRandom(seed);
    const state = new Float64Array(count * STRIDE);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const grid = new Float64Array(GRID * GRID * 2);
    const geometry = new THREE.BufferGeometry();
    const positionAttribute = new THREE.BufferAttribute(positions, 3);
    positionAttribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", positionAttribute);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.ShaderMaterial({
      uniforms: {
        grainColor: { value: new THREE.Color(params.color) },
        grainSize: { value: params.grainSize },
        opacity: { value: params.opacity },
      },
      vertexShader: `
        attribute vec3 color;
        uniform float grainSize;
        varying vec3 vColor;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(grainSize * 300.0 / max(-viewPosition.z, 1.0), 0.5, 12.0);
          gl_Position = projectionMatrix * viewPosition;
          vColor = color;
        }
      `,
      fragmentShader: `
        uniform vec3 grainColor;
        uniform float opacity;
        varying vec3 vColor;
        void main() {
          float distanceFromCenter = length(gl_PointCoord * 2.0 - 1.0);
          float alpha = 1.0 - smoothstep(0.15, 1.0, distanceFromCenter);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(grainColor * vColor, opacity * alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true, depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    points.name = "SandParticles";
    points.frustumCulled = false;

    const height = (field: SampledField<number> | undefined, x: number, z: number, t: number) =>
      field?.sample(x, 0, z, t) ?? 0;
    const spawn = (index: number, field: SampledField<number> | undefined, t: number) => {
      const offset = index * STRIDE;
      const x = (random.next() - 0.5) * params.fieldSize;
      const z = (random.next() - 0.5) * params.fieldSize;
      state[offset] = x;
      state[offset + 1] = height(field, x, z, t) + 0.3;
      state[offset + 2] = z;
      state.fill(0, offset + 3, offset + STRIDE);
    };
    const syncGeometry = () => {
      for (let i = 0; i < count; i += 1) {
        positions[i * 3] = state[i * STRIDE];
        positions[i * 3 + 1] = state[i * STRIDE + 1];
        positions[i * 3 + 2] = state[i * STRIDE + 2];
      }
      positionAttribute.needsUpdate = true;
    };
    const terrain = ctx.fields.get<number>("field.height");
    for (let i = 0; i < count; i += 1) {
      spawn(i, terrain, ctx.time.t);
      const brightness = i < params.saltation ? 1 : i < params.saltation + params.creep ? 0.82 : 0.68;
      colors.fill(brightness, i * 3, i * 3 + 3);
    }
    syncGeometry();

    function step(dt: number, t: number, context: Context): void {
      const wind = context.fields.get<WindVector>(params.windField);
      const field = context.fields.get<number>("field.height");
      const half = params.fieldSize / 2;
      for (let z = 0; z < GRID; z += 1) for (let x = 0; x < GRID; x += 1) {
        const px = (x / (GRID - 1) - 0.5) * params.fieldSize;
        const pz = (z / (GRID - 1) - 0.5) * params.fieldSize;
        const sample = wind?.sample(px, height(field, px, pz, t) + 3, pz, t);
        const at = (z * GRID + x) * 2;
        grid[at] = sample?.x ?? 0;
        grid[at + 1] = sample?.z ?? 0;
      }
      for (let i = 0; i < count; i += 1) {
        const at = i * STRIDE;
        let x = state[at];
        let y = state[at + 1];
        let z = state[at + 2];
        let vx = state[at + 3];
        let vy = state[at + 4];
        let vz = state[at + 5];
        let airborne = state[at + 6] === 1;
        const gx = Math.max(0, Math.min(GRID - 1, Math.round((x / params.fieldSize + 0.5) * (GRID - 1))));
        const gz = Math.max(0, Math.min(GRID - 1, Math.round((z / params.fieldSize + 0.5) * (GRID - 1))));
        const windAt = (gz * GRID + gx) * 2;
        const wx = grid[windAt];
        const wz = grid[windAt + 1];
        const windSpeed = Math.hypot(wx, wz);
        let ground = height(field, x, z, t);
        if (i < params.saltation) {
          if (airborne) {
            vy -= params.gravity * dt;
            const drag = Math.exp(-params.airDrag * dt);
            vx = wx + (vx - wx) * drag;
            vz = wz + (vz - wz) * drag;
            x += vx * dt;
            y += vy * dt;
            z += vz * dt;
            ground = height(field, x, z, t);
            if (y <= ground) {
              y = ground + 0.3;
              vy = -vy * 0.15;
              vx *= 0.6;
              vz *= 0.6;
              if (Math.abs(vy) < 0.8) { airborne = false; vy = 0; }
            }
            if (y > ground + 25) { y = ground + 25; vy = 0; }
          } else {
            y = ground + 0.3;
            if (windSpeed > params.launchThreshold * 0.5) {
              x += wx * 0.04 * dt;
              z += wz * 0.04 * dt;
            }
            const excess = Math.max(0, windSpeed - params.launchThreshold);
            if (excess > 0 && random.next() < Math.min(0.9, excess * 0.2 * dt)) {
              const angle = Math.atan2(wz, wx) + (random.next() - 0.5) * 0.2;
              const speed = params.launchSpeed * (0.5 + random.next() * 0.5);
              vx = Math.cos(angle) * speed;
              vz = Math.sin(angle) * speed;
              vy = speed * Math.tan(Math.PI / 12) * (0.7 + random.next() * 0.6);
              airborne = true;
            }
          }
        } else if (i < params.saltation + params.creep) {
          if (windSpeed > 3) { x += wx * params.creepSpeed * dt; z += wz * params.creepSpeed * dt; }
          y = height(field, x, z, t) + 0.3;
        } else {
          const sx = (height(field, x - 1, z, t) - height(field, x + 1, z, t)) / 2;
          const sz = (height(field, x, z - 1, t) - height(field, x, z + 1, t)) / 2;
          const slope = Math.hypot(sx, sz);
          if (Math.atan(slope) * 180 / Math.PI > params.angleOfRepose) {
            x += sx / slope * params.avalancheSpeed * dt;
            z += sz / slope * params.avalancheSpeed * dt;
          } else { x += wx * 0.03 * dt; z += wz * 0.03 * dt; }
          y = height(field, x, z, t) + 0.2;
        }
        if (Math.abs(x) > half || Math.abs(z) > half) {
          spawn(i, field, t);
          continue;
        }
        state[at] = x; state[at + 1] = y; state[at + 2] = z;
        state[at + 3] = vx; state[at + 4] = vy; state[at + 5] = vz; state[at + 6] = airborne ? 1 : 0;
      }
    }

    return {
      root: points,
      update(dt, context) {
        if (dt <= 0) return;
        const elapsed = context.mode === "live" ? Math.min(dt, 0.1) : dt;
        const steps = Math.max(1, Math.ceil(elapsed * 60 - 1e-9));
        const stepSize = elapsed / steps;
        for (let i = 0; i < steps; i += 1) step(stepSize, context.time.t - elapsed + (i + 1) * stepSize, context);
        syncGeometry();
      },
      setParams(changed) {
        const next = { ...params, ...changed };
        assertParams(next);
        params = next;
        material.uniforms.grainColor.value.set(params.color);
        material.uniforms.opacity.value = params.opacity;
        material.uniforms.grainSize.value = params.grainSize;
      },
      checkpoint() {
        const data = new Float64Array(state.length + 2);
        data[0] = random.save();
        data[1] = count;
        data.set(state, 2);
        return new Uint8Array(data.buffer);
      },
      restore(snapshot) {
        if (snapshot.byteLength !== (state.length + 2) * Float64Array.BYTES_PER_ELEMENT) {
          throw new Error("Invalid sand checkpoint length");
        }
        const data = new Float64Array(snapshot.slice().buffer);
        if (data[1] !== count || !data.every(Number.isFinite)) throw new Error("Invalid sand checkpoint");
        random.restore(data[0]);
        state.set(data.subarray(2));
        syncGeometry();
      },
      dispose() { geometry.dispose(); material.dispose(); },
    };
  },
});
