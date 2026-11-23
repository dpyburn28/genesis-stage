import { EffectComposer, Pass, RenderPass, ShaderPass } from "postprocessing";
import * as THREE from "three";
import type { EffectPass } from "@gen-stage/contract";

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

function materialFor(pass: EffectPass, mix: number, original?: THREE.Texture): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    gsInput: { value: null },
    gsHistory: { value: null },
    gsTime: { value: 0 },
    gsResolution: { value: new THREE.Vector2() },
    gsMix: { value: mix },
    gsOriginal: { value: original ?? null },
  };
  for (const [name, uniform] of Object.entries(pass.uniforms ?? {})) {
    if (name in uniforms) throw new Error(`Reserved effect uniform: ${name}`);
    uniforms[name] = uniform;
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: `
varying vec2 vUv;
uniform sampler2D gsInput;
uniform sampler2D gsHistory;
uniform sampler2D gsOriginal;
uniform float gsTime;
uniform vec2 gsResolution;
uniform float gsMix;
${pass.fragmentShader}
void main() {
  vec4 original = texture2D(${original ? "gsOriginal" : "gsInput"}, vUv);
  gl_FragColor = mix(original, gsEffect(vUv), gsMix);
}`,
    depthTest: false,
    depthWrite: false,
  });
}

class CapturePass extends Pass {
  readonly target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    super("GenStageEffectInput");
    this.needsSwap = false;
    this.material = new THREE.ShaderMaterial({
      uniforms: { gsInput: { value: null } },
      vertexShader,
      fragmentShader: "varying vec2 vUv; uniform sampler2D gsInput; void main() { gl_FragColor = texture2D(gsInput, vUv); }",
      depthTest: false,
      depthWrite: false,
    });
    this.fullscreenMaterial = this.material;
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null): void {
    if (!input) throw new Error("Effect requires an input buffer");
    this.material.uniforms.gsInput.value = input.texture;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
  }

  override dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}

class FeedbackPass extends Pass {
  private readonly effectMaterial: THREE.ShaderMaterial;
  private readonly copyMaterial: THREE.ShaderMaterial;
  private readonly targets = [
    new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
    new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
  ];
  private current = 0;
  private hasHistory = false;

  constructor(material: THREE.ShaderMaterial) {
    super("GenStageFeedback");
    this.effectMaterial = material;
    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: { gsInput: { value: null } },
      vertexShader,
      fragmentShader: "varying vec2 vUv; uniform sampler2D gsInput; void main() { gl_FragColor = texture2D(gsInput, vUv); }",
      depthTest: false,
      depthWrite: false,
    });
    this.fullscreenMaterial = this.effectMaterial;
  }

  override setSize(width: number, height: number): void {
    for (const target of this.targets) target.setSize(width, height);
    this.hasHistory = false;
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null, output: THREE.WebGLRenderTarget | null): void {
    if (!input) throw new Error("Feedback effect requires an input buffer");
    const target = this.targets[this.current];
    this.effectMaterial.uniforms.gsInput.value = input.texture;
    this.effectMaterial.uniforms.gsHistory.value = this.hasHistory
      ? this.targets[1 - this.current].texture : input.texture;
    this.fullscreenMaterial = this.effectMaterial;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    this.copyMaterial.uniforms.gsInput.value = target.texture;
    this.fullscreenMaterial = this.copyMaterial;
    renderer.setRenderTarget(this.renderToScreen ? null : output);
    renderer.render(this.scene, this.camera);
    this.current = 1 - this.current;
    this.hasHistory = true;
  }

  override dispose(): void {
    for (const target of this.targets) target.dispose();
    this.effectMaterial.dispose();
    this.copyMaterial.dispose();
  }
}

export class EffectStack {
  private readonly composer: EffectComposer;
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly previousAutoClear: boolean;
  private width = 0;
  private height = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, effects: Array<{ passes: EffectPass[]; mix: number }>) {
    this.previousAutoClear = renderer.autoClear;
    this.composer = new EffectComposer(renderer);
    try {
      this.composer.addPass(new RenderPass(scene, camera));
      for (const effect of effects) {
        const capture = new CapturePass();
        this.composer.addPass(capture);
        for (const [index, pass] of effect.passes.entries()) {
          const last = index === effect.passes.length - 1;
          const material = materialFor(pass, last ? effect.mix : 1, last ? capture.target.texture : undefined);
          this.materials.push(material);
          this.composer.addPass(pass.feedback ? new FeedbackPass(material) : new ShaderPass(material, "gsInput"));
        }
      }
      this.composer.addPass(new ShaderPass(new THREE.ShaderMaterial({
        uniforms: { gsInput: { value: null } },
        vertexShader,
        fragmentShader: `
varying vec2 vUv;
uniform sampler2D gsInput;
void main() {
  gl_FragColor = texture2D(gsInput, vUv);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
        depthTest: false,
        depthWrite: false,
      }), "gsInput"));
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  render(time: number, dt: number): void {
    const renderer = this.composer.getRenderer();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.width !== size.x || this.height !== size.y) {
      this.width = size.x;
      this.height = size.y;
      const logicalSize = renderer.getSize(new THREE.Vector2());
      this.composer.setSize(logicalSize.x, logicalSize.y, false);
    }
    for (const material of this.materials) {
      material.uniforms.gsTime.value = time;
      material.uniforms.gsResolution.value.set(size.x, size.y);
    }
    this.composer.render(dt);
  }

  dispose(): void {
    const renderer = this.composer.getRenderer();
    this.composer.dispose();
    renderer.autoClear = this.previousAutoClear;
  }
}
