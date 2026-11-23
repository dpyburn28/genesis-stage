import { beforeEach, describe, expect, it, vi } from "vitest";

const probe = vi.hoisted(() => ({
  videoFrames: 0,
  audioPackets: 0,
  cancel: vi.fn(),
  finalize: vi.fn(),
  failVideoAt: -1,
}));

vi.mock("mediabunny", () => ({
  CanvasSource: class {
    async add() {
      if (probe.videoFrames === probe.failVideoAt) throw new Error("encoder failed");
      probe.videoFrames++;
    }
    close() {}
  },
  EncodedAudioPacketSource: class {
    async add() { probe.audioPackets++; }
    close() {}
  },
  EncodedPacket: class {},
  Output: class {
    state = "pending";
    addVideoTrack() {}
    addAudioTrack() {}
    async start() { this.state = "started"; }
    async finalize() { probe.finalize(); this.state = "finalized"; }
    async cancel() { probe.cancel(); this.state = "canceled"; }
  },
  Quality: class {},
  StreamTarget: class {},
  WebMOutputFormat: class {},
}));

import { encodeSilentWebM } from "./encode-silent-webm";

function options() {
  return {
    canvas: { width: 1920, height: 1080 } as HTMLCanvasElement,
    durationSeconds: 30,
    target: { stream: new WritableStream(), commit: vi.fn(), abort: vi.fn() },
    renderFrame: vi.fn(),
  };
}

beforeEach(() => {
  probe.videoFrames = 0;
  probe.audioPackets = 0;
  probe.failVideoAt = -1;
  probe.cancel.mockClear();
  probe.finalize.mockClear();
});

describe("silent offline WebM encoding", () => {
  it("encodes each fixed-step frame and commits after finalization", async () => {
    const config = options();
    await encodeSilentWebM(config);
    expect(config.renderFrame).toHaveBeenCalledTimes(1800);
    expect(config.renderFrame).toHaveBeenLastCalledWith(1799, 1799 / 60);
    expect(probe.videoFrames).toBe(1800);
    expect(probe.audioPackets).toBe(1500);
    expect(probe.finalize).toHaveBeenCalledOnce();
    expect(config.target.commit).toHaveBeenCalledOnce();
    expect(config.target.abort).not.toHaveBeenCalled();
  });

  it("cancels the encoder and removes the target on cancellation", async () => {
    const config = options();
    const controller = new AbortController();
    const result = encodeSilentWebM({
      ...config,
      signal: controller.signal,
      onProgress(completed) { if (completed === 10) controller.abort(); },
    });
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(probe.cancel).toHaveBeenCalledOnce();
    expect(config.target.abort).toHaveBeenCalledOnce();
    expect(config.target.commit).not.toHaveBeenCalled();
  });

  it("surfaces both an encoder error and a cleanup error", async () => {
    const config = options();
    probe.failVideoAt = 3;
    config.target.abort.mockRejectedValue(new Error("cleanup failed"));
    await expect(encodeSilentWebM(config)).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: "encoder failed" }), expect.objectContaining({ message: "cleanup failed" })],
    });
    expect(probe.cancel).toHaveBeenCalledOnce();
    expect(config.target.commit).not.toHaveBeenCalled();
  });

  it("rejects unsupported duration and cleans up the target", async () => {
    const config = { ...options(), durationSeconds: 31.5 };
    await expect(encodeSilentWebM(config)).rejects.toThrow("whole number of seconds");
    expect(config.target.abort).toHaveBeenCalledOnce();
  });

  it("does not leave a partial take when the final commit fails", async () => {
    const config = options();
    config.target.commit.mockRejectedValue(new Error("commit failed"));
    await expect(encodeSilentWebM(config)).rejects.toThrow("commit failed");
    expect(config.target.abort).toHaveBeenCalledOnce();
    expect(probe.cancel).not.toHaveBeenCalled();
  });
});
