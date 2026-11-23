interface SilentOpusPacket {
  data: Uint8Array;
  timestamp: number;
  duration: number;
}

export function createSilentOpusTrack(durationMs: number) {
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0 || durationMs % 20 !== 0) {
    throw new RangeError("Silent Opus duration must be a positive whole number of 20 ms packets");
  }

  const decoderConfig = {
    codec: "opus",
    sampleRate: 48_000,
    numberOfChannels: 2,
    description: new Uint8Array([
      79, 112, 117, 115, 72, 101, 97, 100, 1, 2, 0, 0,
      128, 187, 0, 0, 0, 0, 0,
    ]),
  };

  return {
    decoderConfig,
    *packets(): Generator<SilentOpusPacket> {
      // Encoder delay is irrelevant only because this track contains no audio content.
      for (let index = 0; index < durationMs / 20; index++) {
        yield {
          data: new Uint8Array([0xfc, 0xff, 0xfe]),
          timestamp: index / 50,
          duration: 0.02,
        };
      }
    },
  };
}
