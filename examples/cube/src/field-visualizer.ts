import type { FieldVisualizerState } from "@gen-stage/panel";
import type { CompositionRuntime } from "@gen-stage/runtime";
import { Color, ConeGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from "three";

const UP = new Vector3(0, 1, 0);

interface VectorSample {
  x: number;
  y: number;
  z: number;
}

function asVector(sample: unknown): VectorSample | undefined {
  if (Array.isArray(sample) && sample.length >= 3
    && typeof sample[0] === "number" && typeof sample[1] === "number" && typeof sample[2] === "number") {
    return { x: sample[0], y: sample[1], z: sample[2] };
  }
  if (sample && typeof sample === "object" && "x" in sample && "y" in sample && "z" in sample) {
    const s = sample as { x: unknown; y: unknown; z: unknown };
    if (typeof s.x === "number" && typeof s.y === "number" && typeof s.z === "number") {
      return { x: s.x, y: s.y, z: s.z };
    }
  }
  return undefined;
}

export class FieldVisualizer {
  readonly root = new Group();
  private arrowGeo: ConeGeometry;
  private arrowMat: MeshBasicMaterial;
  private arrowMesh!: InstancedMesh;
  private dotGeo: SphereGeometry;
  private dotMat: MeshBasicMaterial;
  private dotMesh!: InstancedMesh;
  private readonly dummyMatrix = new Matrix4();
  private readonly dummyPos = new Vector3();
  private readonly dummyDir = new Vector3();
  private readonly dummyQuat = new Quaternion();
  private readonly dummyScale = new Vector3();
  private readonly dummyColor = new Color();
  private readonly lowColor = new Color(0x38bdf8);
  private readonly highColor = new Color(0xf97316);
  private state: FieldVisualizerState = {
    capability: "",
    resolution: 11,
    extent: 300,
    heightOffset: 35,
    yLayers: 1,
    layerSpacing: 50,
    scale: 1,
    opacity: 0.85,
    followTerrain: true,
  };
  private allocatedCount = 0;
  private enabled = true;

  constructor() {
    this.root.name = "FieldVisualizer";
    this.root.userData.stageBackground = true;
    this.root.visible = false;

    this.arrowGeo = new ConeGeometry(4, 24, 6);
    this.arrowGeo.translate(0, 12, 0);
    this.arrowMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: this.state.opacity });

    this.dotGeo = new SphereGeometry(5, 8, 6);
    this.dotMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: this.state.opacity });

    this.rebuildMeshes();
  }

  private rebuildMeshes(): void {
    const count = Math.max(1, this.state.resolution * this.state.resolution * this.state.yLayers);
    if (this.allocatedCount === count && this.arrowMesh && this.dotMesh) return;
    if (this.arrowMesh) this.root.remove(this.arrowMesh);
    if (this.dotMesh) this.root.remove(this.dotMesh);

    this.arrowMesh = new InstancedMesh(this.arrowGeo, this.arrowMat, count);
    this.arrowMesh.userData.stageBackground = true;
    this.arrowMesh.frustumCulled = false;

    this.dotMesh = new InstancedMesh(this.dotGeo, this.dotMat, count);
    this.dotMesh.userData.stageBackground = true;
    this.dotMesh.frustumCulled = false;

    this.allocatedCount = count;
    this.root.add(this.arrowMesh, this.dotMesh);
  }

  getState(): FieldVisualizerState {
    return { ...this.state };
  }

  get activeCapability(): string {
    return this.state.capability;
  }

  setParams(changed: Partial<FieldVisualizerState>): void {
    Object.assign(this.state, changed);
    this.arrowMat.opacity = this.state.opacity;
    this.dotMat.opacity = this.state.opacity;
    this.rebuildMeshes();
    this.root.visible = Boolean(this.state.capability) && this.enabled;
  }

  setCapability(capability: string): void {
    this.setParams({ capability });
  }

  setVisible(visible: boolean): void {
    this.enabled = visible;
    this.root.visible = Boolean(this.state.capability) && this.enabled;
  }

  update(runtime: CompositionRuntime, t: number): void {
    if (!this.state.capability || !this.enabled) {
      this.root.visible = false;
      return;
    }
    const field = runtime.getField(this.state.capability);
    if (!field) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    const heightField = this.state.followTerrain && this.state.capability !== "field.height"
      ? runtime.getField<number>("field.height")
      : undefined;

    const steps = Math.max(2, this.state.resolution);
    const yLayers = Math.max(1, this.state.yLayers);
    const extent = this.state.extent;
    let index = 0;
    let mode: "vector" | "scalar" | undefined;
    for (let ly = 0; ly < yLayers; ly += 1) {
      const layerOffset = ly * this.state.layerSpacing;
      for (let ix = 0; ix < steps; ix += 1) {
        const fx = ix / (steps - 1);
        const x = (fx * 2 - 1) * extent;
        for (let iz = 0; iz < steps; iz += 1) {
          const fz = iz / (steps - 1);
          const z = (fz * 2 - 1) * extent;
          const baseY = heightField ? Number(heightField.sample(x, 0, z, t)) || 0 : 0;
          const sampleY = baseY + this.state.heightOffset + layerOffset;
          const sample = field.sample(x, sampleY, z, t);

          const vec = asVector(sample);
          if (vec) {
            mode = "vector";
            this.dummyDir.set(vec.x, vec.y, vec.z);
            const mag = this.dummyDir.length();
            if (mag > 1e-5) {
              this.dummyDir.divideScalar(mag);
              this.dummyQuat.setFromUnitVectors(UP, this.dummyDir);
            } else {
              this.dummyQuat.identity();
            }
            const lenScale = Math.min(2.5, Math.max(0.25, mag * 0.15)) * this.state.scale;
            this.dummyPos.set(x, sampleY, z);
            this.dummyScale.set(this.state.scale, lenScale, this.state.scale);
            this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
            this.arrowMesh.setMatrixAt(index, this.dummyMatrix);
            this.dummyColor.copy(this.lowColor).lerp(this.highColor, Math.min(1, mag / 15));
            this.arrowMesh.setColorAt(index, this.dummyColor);
          } else if (typeof sample === "number" && Number.isFinite(sample)) {
            mode = "scalar";
            const y = this.state.capability === "field.height" ? sample + 4 + layerOffset : sampleY;
            this.dummyPos.set(x, y, z);
            this.dummyQuat.identity();
            this.dummyScale.setScalar(this.state.scale);
            this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
            this.dotMesh.setMatrixAt(index, this.dummyMatrix);
            this.dummyColor.copy(this.lowColor).lerp(this.highColor, Math.min(1, Math.max(0, sample / 100)));
            this.dotMesh.setColorAt(index, this.dummyColor);
          }
          index += 1;
        }
      }
    }

    this.arrowMesh.visible = mode === "vector";
    this.dotMesh.visible = mode === "scalar";
    if (mode === "vector") {
      this.arrowMesh.instanceMatrix.needsUpdate = true;
      if (this.arrowMesh.instanceColor) this.arrowMesh.instanceColor.needsUpdate = true;
    } else if (mode === "scalar") {
      this.dotMesh.instanceMatrix.needsUpdate = true;
      if (this.dotMesh.instanceColor) this.dotMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.dotGeo.dispose();
    this.dotMat.dispose();
  }
}
