import { encodeSilentWebM, type OfflineVideoTarget } from "./encode-silent-webm";
import type { ScorePlayback } from "./playback";

export async function recordScore(options: {
  canvas: HTMLCanvasElement;
  player: ScorePlayback;
  target: OfflineVideoTarget;
  render(): void;
  signal?: AbortSignal;
  onProgress?(completedFrames: number, totalFrames: number): void;
}): Promise<void> {
  if (options.player.fps !== 60) {
    const error = new Error("Offline recording requires a score at 60 fps");
    try { await options.target.abort(); } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Offline recording failed and cleanup was incomplete");
    }
    throw error;
  }
  await encodeSilentWebM({
    canvas: options.canvas,
    durationSeconds: options.player.duration,
    target: options.target,
    signal: options.signal,
    onProgress: options.onProgress,
    async renderFrame(frame, time) {
      if (frame > 0 && frame % 30 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        options.signal?.throwIfAborted();
      }
      if (frame === 0) await options.player.seek(0, { signal: options.signal });
      else {
        options.player.advanceTo(time, 1);
        if (options.player.currentTime !== time) {
          throw new Error(`Could not advance score to offline frame ${frame}`);
        }
      }
      options.render();
    },
  });
}
