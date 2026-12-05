import * as THREE from "three";
import { PerformanceClock } from "./clock";

export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  readonly renderer: THREE.WebGLRenderer;
  private resizeObserver?: ResizeObserver;
  private running = false;
  private animationFrame = 0;
  private lastFrameTime = 0;

  constructor(canvas: HTMLCanvasElement, size: [number, number] = [1920, 1080]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.camera.position.set(0, 1.5, 6);
    this.setSize(size[0], size[1]);
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  start(clock: PerformanceClock, update: (clock: PerformanceClock) => void, render?: () => void): void {
    if (this.running) return;
    this.running = true;
    const frame = (timeMilliseconds: number) => {
      if (!this.running) return;
      const nowSeconds = timeMilliseconds / 1000;
      if (this.lastFrameTime === 0) this.lastFrameTime = nowSeconds;
      const dt = Math.max(0, nowSeconds - this.lastFrameTime);
      this.lastFrameTime = nowSeconds;
      clock.advance(dt);
      update(clock);
      if (render) render();
      else this.renderer.render(this.scene, this.camera);
      this.animationFrame = requestAnimationFrame(frame);
    };
    this.animationFrame = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
  }

  dispose(): void {
    this.stop();
    this.resizeObserver?.disconnect();
    this.renderer.dispose();
  }
}
