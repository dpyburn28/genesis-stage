export interface RecorderOutput {
  blob: Blob;
  mimeType: string;
}

export interface Recorder {
  start(): Promise<void>;
  stop(): Promise<RecorderOutput>;
  dispose(): Promise<void>;
}
