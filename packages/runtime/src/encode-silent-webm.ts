import {
  CanvasSource,
  EncodedAudioPacketSource,
  EncodedPacket,
  Output,
  Quality,
  StreamTarget,
  WebMOutputFormat,
  type StreamTargetChunk,
} from "mediabunny";
import { createSilentOpusTrack } from "./silent-opus";

export interface OfflineVideoTarget {
  stream: WritableStream<StreamTargetChunk>;
  commit(): Promise<void>;
  abort(): Promise<void>;
}

export interface OfflineVideoOptions {
  canvas: HTMLCanvasElement;
  durationSeconds: number;
  target: OfflineVideoTarget;
  renderFrame(frame: number, timeSeconds: number): void | Promise<void>;
  signal?: AbortSignal;
  onProgress?(completedFrames: number, totalFrames: number): void;
}

export async function encodeSilentWebM(options: OfflineVideoOptions): Promise<void> {
  const { canvas, durationSeconds, target, renderFrame, signal, onProgress } = options;
  let output: Output | undefined;
  try {
    if (!Number.isInteger(durationSeconds) || durationSeconds < 30 || durationSeconds > 180) {
      throw new RangeError("Offline take duration must be a whole number of seconds between 30 and 180");
    }
    if (canvas.width !== 1920 || canvas.height !== 1080) {
      throw new Error("Offline recording requires a 1920x1080 canvas");
    }
    signal?.throwIfAborted();
    const silentTrack = createSilentOpusTrack(durationSeconds * 1000);
    const packets = silentTrack.packets();
    output = new Output({
      format: new WebMOutputFormat(),
      target: new StreamTarget(target.stream),
    });
    const video = new CanvasSource(canvas, { codec: "vp9", quality: new Quality({ bitrate: 5_000_000 }) });
    const audio = new EncodedAudioPacketSource("opus");
    output.addVideoTrack(video, { frameRate: 60 });
    output.addAudioTrack(audio);
    await output.start();
    let audioPackets = 0;
    const totalFrames = durationSeconds * 60;
    for (let frame = 0; frame < totalFrames; frame++) {
      signal?.throwIfAborted();
      await renderFrame(frame, frame / 60);
      signal?.throwIfAborted();
      await video.add(frame / 60, 1 / 60);
      while (audioPackets * 60 < (frame + 1) * 50) {
        const next = packets.next();
        if (next.done) throw new Error("Silent Opus track ended early");
        const packet = next.value;
        await audio.add(
          new EncodedPacket(packet.data, "key", packet.timestamp, packet.duration),
          audioPackets === 0 ? { decoderConfig: silentTrack.decoderConfig } : undefined,
        );
        audioPackets++;
      }
      onProgress?.(frame + 1, totalFrames);
    }
    signal?.throwIfAborted();
    video.close();
    audio.close();
    await output.finalize();
    signal?.throwIfAborted();
    await target.commit();
  } catch (error) {
    const failures: unknown[] = [error];
    if (output && output.state !== "finalized") {
      try { await output.cancel(); } catch (cleanupError) { failures.push(cleanupError); }
    }
    try { await target.abort(); } catch (cleanupError) { failures.push(cleanupError); }
    if (failures.length > 1) throw new AggregateError(failures, "Offline encoding failed and cleanup was incomplete");
    throw error;
  }
}
