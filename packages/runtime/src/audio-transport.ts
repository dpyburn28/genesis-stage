import { PerformanceClock } from "./clock";

export class AudioTransport {
  private playing = false;
  readonly clock: PerformanceClock;
  readonly duration: number;

  constructor(clock: PerformanceClock, duration: number) {
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(clock.t)
      || clock.t < 0 || clock.t > duration) {
      throw new Error("Audio transport needs a positive duration and a clock within that duration");
    }
    this.clock = clock;
    this.duration = duration;
  }

  get currentTime(): number { return this.clock.t; }
  get isPlaying(): boolean { return this.playing; }

  play(): void {
    if (this.clock.t >= this.duration) throw new Error("Seek before playing from the end of the transport");
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
    this.clock.set(this.clock.t);
  }

  seek(time: number): void {
    if (!Number.isFinite(time) || time < 0 || time > this.duration) {
      throw new Error("Time is outside the audio transport");
    }
    this.clock.set(time);
    if (time === this.duration) this.playing = false;
  }

  advance(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid audio transport step");
    if (!this.playing) throw new Error("Audio transport is paused");
    const time = Math.min(this.duration, this.clock.t + seconds);
    this.clock.set(time, time - this.clock.t);
    if (time === this.duration) this.playing = false;
  }
}
