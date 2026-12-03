import * as THREE from "three";
import type { CompositionRuntime, RuntimeCheckpoint } from "./index";
import type { ScoreEvaluator } from "./score";

export class ScorePlayback {
  readonly duration: number;
  readonly fps: number;
  readonly initialCamera: {
    position: [number, number, number];
    quaternion: [number, number, number, number];
    up: [number, number, number];
    fov?: number;
    near?: number;
    far?: number;
    zoom?: number;
  };
  private readonly runtime: CompositionRuntime;
  private readonly evaluator: ScoreEvaluator;
  private readonly cueTimes: number[];
  private frame = 0;
  private time = 0;
  private partial = false;
  private initialized = false;
  private disposed = false;
  private seekGeneration = 0;
  private readonly checkpoints = new Map<number, RuntimeCheckpoint>();
  private checkpointBytes = 0;
  private registryRevision: number;
  warnings: string[] = [];

  constructor(runtime: CompositionRuntime, evaluator: ScoreEvaluator) {
    const { duration, fps } = evaluator;
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isInteger(fps) || fps <= 0) {
      throw new Error("Score playback requires a positive duration and integer frame rate");
    }
    evaluator.assertCompatible(runtime.registry, runtime.ctx);
    this.runtime = runtime;
    this.evaluator = evaluator;
    this.cueTimes = evaluator.cueTimes;
    this.duration = duration;
    this.fps = fps;
    this.registryRevision = runtime.registry.revision;
    this.initialCamera = {
      position: runtime.camera.position.toArray(),
      quaternion: runtime.camera.quaternion.toArray(),
      up: runtime.camera.up.toArray(),
      ...(runtime.camera instanceof THREE.PerspectiveCamera ? {
        fov: runtime.camera.fov,
        near: runtime.camera.near,
        far: runtime.camera.far,
        zoom: runtime.camera.zoom,
      } : {}),
    };
  }

  get currentTime(): number { return this.time; }
  get frameTime(): number { return this.frame / this.fps; }
  get isPartial(): boolean { return this.partial; }

  private setTime(t: number, dt: number): void {
    this.runtime.clock.set(t, dt);
    this.runtime.ctx.time.t = t;
    this.runtime.ctx.time.dt = dt;
  }

  private reset(): void {
    this.runtime.dispose();
    this.runtime.resetRigTarget();
    if (!this.runtime.rigPaused) {
      this.runtime.camera.position.fromArray(this.initialCamera.position);
      this.runtime.camera.quaternion.fromArray(this.initialCamera.quaternion);
      this.runtime.camera.up.fromArray(this.initialCamera.up);
      if (this.runtime.camera instanceof THREE.PerspectiveCamera && this.initialCamera.fov !== undefined) {
        this.runtime.camera.fov = this.initialCamera.fov;
        this.runtime.camera.near = this.initialCamera.near ?? this.runtime.camera.near;
        this.runtime.camera.far = this.initialCamera.far ?? this.runtime.camera.far;
        this.runtime.camera.zoom = this.initialCamera.zoom ?? this.runtime.camera.zoom;
        this.runtime.camera.updateProjectionMatrix();
      }
    }
    this.setTime(0, 0);
    this.warnings = this.runtime.applyScore(this.evaluator, 0);
    this.runtime.update();
    this.frame = 0;
    this.time = 0;
    this.partial = false;
    this.initialized = true;
  }

  private step(t: number): void {
    for (const cueTime of this.cueTimes) {
      if (cueTime <= this.time || cueTime > t) continue;
      const dt = cueTime - this.time;
      this.setTime(cueTime, dt);
      this.runtime.update();
      this.setTime(cueTime, 0);
      this.warnings = this.runtime.applyScore(this.evaluator, cueTime);
      this.runtime.update();
      this.time = cueTime;
      this.setTime(cueTime, dt);
    }
    if (t === this.time) return;
    const dt = t - this.time;
    this.setTime(t, dt);
    this.warnings = this.runtime.applyScore(this.evaluator, t);
    this.runtime.update();
    this.time = t;
  }

  private saveCheckpoint(): void {
    if (this.evaluator.hasRigs || this.frame === 0 || this.frame % (this.fps * 5) !== 0 || this.checkpoints.has(this.frame)) return;
    const limit = 32 * 1024 * 1024;
    const checkpoint = this.runtime.captureCheckpoint(limit);
    if (!checkpoint) return;
    while (this.checkpoints.size >= 32 || this.checkpointBytes + checkpoint.bytes > limit) {
      const oldest = this.checkpoints.keys().next().value;
      if (oldest === undefined) break;
      this.checkpointBytes -= this.checkpoints.get(oldest)!.bytes;
      this.checkpoints.delete(oldest);
    }
    this.checkpoints.set(this.frame, checkpoint);
    this.checkpointBytes += checkpoint.bytes;
  }

  private checkRegistry(): void {
    if (this.registryRevision !== this.runtime.registry.revision) {
      this.checkpoints.clear();
      this.checkpointBytes = 0;
      this.registryRevision = this.runtime.registry.revision;
    }
  }

  advanceTo(target: number, maxSteps = 8): boolean {
    if (this.disposed || !this.initialized) throw new Error("Score playback is not initialized");
    if (this.partial) throw new Error("Reconstruct the previous frame before resuming playback");
    this.checkRegistry();
    if (!Number.isFinite(target) || target < this.time || target > this.duration
      || !Number.isInteger(maxSteps) || maxSteps < 1) {
      throw new Error("Invalid score playback target or step budget");
    }
    let steps = 0;
    while (steps < maxSteps) {
      const next = Math.min((this.frame + 1) / this.fps, this.duration);
      if (next <= this.time || next > target) break;
      this.step(next);
      if (next === (this.frame + 1) / this.fps) this.frame += 1;
      else this.partial = true;
      if (!this.partial) this.saveCheckpoint();
      steps += 1;
      if (this.partial) break;
    }
    return this.time >= target || (this.frame + 1) / this.fps > target && target < this.duration;
  }

  async seek(target: number, options: {
    signal?: AbortSignal;
    onProgress?: (time: number, target: number) => void;
    yieldControl?: () => Promise<void>;
    batchSize?: number;
  } = {}): Promise<void> {
    if (this.disposed) throw new Error("Score playback is disposed");
    if (!Number.isFinite(target) || target < 0 || target > this.duration) {
      throw new Error("Time is outside the score");
    }
    const batchSize = options.batchSize ?? 30;
    if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error("Invalid seek batch size");
    const generation = ++this.seekGeneration;
    const checkAbort = () => {
      if (options.signal?.aborted || this.disposed || generation !== this.seekGeneration) {
        throw new DOMException("Seek canceled", "AbortError");
      }
    };
    const yieldControl = options.yieldControl ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    checkAbort();
    this.initialized = false;
    this.checkRegistry();
    const available = [...this.checkpoints.entries()]
      .filter(([frame]) => frame / this.fps <= target)
      .sort(([a], [b]) => b - a)[0];
    if (available) {
      const [frame, checkpoint] = available;
      this.warnings = this.runtime.restoreCheckpoint(this.evaluator, checkpoint);
      this.frame = frame;
      this.time = checkpoint.time;
      this.partial = false;
      this.initialized = true;
    } else {
      this.reset();
    }
    while (this.time < target) {
      checkAbort();
      const reachedFrame = this.advanceTo(target, batchSize);
      if (reachedFrame) break;
      options.onProgress?.(this.time, target);
      await yieldControl();
    }
    checkAbort();
    if (this.time < target) {
      this.step(target);
      this.partial = true;
    }
    options.onProgress?.(target, target);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.checkpoints.clear();
    this.checkpointBytes = 0;
    this.evaluator.dispose();
  }
}
