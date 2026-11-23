import { describe, expect, it } from "vitest";
import { AudioTransport, PerformanceClock } from "./index";

describe("audio transport", () => {
  it("drives the shared performance clock through play, pause, seek and end", () => {
    const clock = new PerformanceClock();
    const transport = new AudioTransport(clock, 2);
    transport.play();
    transport.advance(0.5);
    expect([clock.t, clock.dt, transport.isPlaying]).toEqual([0.5, 0.5, true]);
    transport.pause();
    expect([clock.t, clock.dt, transport.isPlaying]).toEqual([0.5, 0, false]);
    expect(() => transport.advance(0.5)).toThrow("paused");
    transport.seek(1.75);
    transport.play();
    transport.advance(1);
    expect([clock.t, clock.dt, transport.isPlaying]).toEqual([2, 0.25, false]);
    expect(() => transport.play()).toThrow("Seek");
    transport.seek(0);
    transport.play();
    transport.seek(1);
    expect([clock.t, clock.dt, transport.isPlaying]).toEqual([1, 0, true]);
    transport.advance(0.25);
    expect(transport.currentTime).toBe(1.25);
    transport.pause();
    transport.seek(0);
    expect(transport.currentTime).toBe(0);
  });

  it("rejects invalid durations, seeks and steps without changing the clock", () => {
    const clock = new PerformanceClock();
    expect(() => new AudioTransport(clock, 0)).toThrow();
    const transport = new AudioTransport(clock, 2);
    expect(() => transport.seek(NaN)).toThrow();
    expect(() => transport.seek(3)).toThrow();
    transport.play();
    expect(() => transport.advance(-1)).toThrow();
    expect(() => transport.advance(Infinity)).toThrow();
    expect(clock.t).toBe(0);
  });
});
