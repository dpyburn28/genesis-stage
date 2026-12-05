export class PerformanceClock {
  t = 0;
  dt = 0;

  advance(fixedStepSeconds: number): void {
    if (!Number.isFinite(fixedStepSeconds) || fixedStepSeconds < 0) {
      throw new Error("Clock step must be a finite non-negative number");
    }
    this.dt = fixedStepSeconds;
    this.t += fixedStepSeconds;
  }

  reset(): void {
    this.t = 0;
    this.dt = 0;
  }

  set(t: number, dt = 0): void {
    if (!Number.isFinite(t) || t < 0 || !Number.isFinite(dt) || dt < 0) {
      throw new Error("Clock time and step must be finite non-negative numbers");
    }
    this.t = t;
    this.dt = dt;
  }
}
