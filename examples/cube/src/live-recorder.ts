import type { Recorder, RecorderOutput } from "@gen-stage/runtime";

export const LIVE_RECORDING_MIME = "video/webm;codecs=vp9,opus";

export class LiveCanvasRecorder implements Recorder {
  private readonly canvas: HTMLCanvasElement;
  private readonly fps: number;
  private stream?: MediaStream;
  private audioContext?: AudioContext;
  private oscillator?: OscillatorNode;
  private recorder?: MediaRecorder;
  private chunks: Blob[] = [];

  constructor(canvas: HTMLCanvasElement, fps: number) {
    this.canvas = canvas;
    this.fps = fps;
  }

  async start(): Promise<void> {
    if (this.recorder?.state === "recording") {
      throw new Error("A recording is already in progress");
    }
    if (typeof this.canvas.captureStream !== "function") {
      throw new Error("This browser cannot capture the stage canvas");
    }
    if (typeof MediaRecorder === "undefined"
      || !MediaRecorder.isTypeSupported(LIVE_RECORDING_MIME)) {
      throw new Error(`This browser does not support ${LIVE_RECORDING_MIME}`);
    }
    if (typeof AudioContext === "undefined") {
      throw new Error("This browser cannot create the required Opus audio track");
    }

    this.chunks = [];
    const audioContext = new AudioContext();
    this.audioContext = audioContext;

    try {
      const destination = audioContext.createMediaStreamDestination();
      const oscillator = audioContext.createOscillator();
      const silentGain = audioContext.createGain();
      silentGain.gain.value = 0;
      oscillator.connect(silentGain);
      silentGain.connect(destination);
      oscillator.start();
      this.oscillator = oscillator;
      await audioContext.resume();
      const stream = this.canvas.captureStream(this.fps);
      this.stream = stream;
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
      const recorder = new MediaRecorder(stream, {
        mimeType: LIVE_RECORDING_MIME,
        videoBitsPerSecond: 8_000_000,
        audioBitsPerSecond: 128_000,
      });
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) this.chunks.push(event.data);
      });
      this.recorder = recorder;
      recorder.start(1000);
    } catch (error) {
      await this.releaseMedia();
      throw error;
    }
  }

  stop(): Promise<RecorderOutput> {
    const recorder = this.recorder;
    if (!recorder || recorder.state !== "recording") {
      throw new Error("There is no active recording");
    }

    return new Promise<RecorderOutput>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error, output?: RecorderOutput) => {
        if (settled) return;
        settled = true;
        recorder.removeEventListener("stop", onStop);
        recorder.removeEventListener("error", onError);
        void this.releaseMedia().then(() => {
          if (error) reject(error);
          else if (!output || output.blob.size === 0) {
            reject(new Error("The stage recording produced no video data"));
          } else {
            resolve(output);
          }
        }, reject);
      };
      const onStop = () => {
        const output = {
          blob: new Blob(this.chunks, { type: LIVE_RECORDING_MIME }),
          mimeType: LIVE_RECORDING_MIME,
        };
        finish(undefined, output);
      };
      const onError = () => {
        finish(new Error("The browser failed while recording the stage"));
      };
      recorder.addEventListener("stop", onStop, { once: true });
      recorder.addEventListener("error", onError, { once: true });
      recorder.stop();
    });
  }

  async dispose(): Promise<void> {
    if (this.recorder?.state === "recording") {
      await this.stop();
      return;
    }
    await this.releaseMedia();
  }

  private async releaseMedia(): Promise<void> {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;

    if (this.oscillator) {
      this.oscillator.stop();
      this.oscillator.disconnect();
      this.oscillator = undefined;
    }
    if (this.audioContext && this.audioContext.state !== "closed") {
      await this.audioContext.close();
    }
    this.audioContext = undefined;
    this.recorder = undefined;
  }
}
