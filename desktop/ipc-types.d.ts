export interface DesktopBridge {
  select(): Promise<string>;
  directory(root: string, path: string, create: boolean): Promise<void>;
  file(root: string, path: string, create: boolean): Promise<void>;
  entries(root: string, path: string): Promise<Array<{ name: string; kind: "file" | "directory" }>>;
  read(root: string, path: string): Promise<Uint8Array<ArrayBuffer>>;
  remove(root: string, path: string): Promise<void>;
  createWritable(root: string, path: string): Promise<string>;
  write(writer: string, position: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(writer: string): Promise<void>;
  abort(writer: string): Promise<void>;
}

export type ProjectOperationName = keyof DesktopBridge;

export type ProjectOperationMap = DesktopBridge;

export type BridgeResult<T> = { ok: true; value: T } | { ok: false; code?: string; message: string };

export type RawDesktopBridge = {
  [K in keyof DesktopBridge]: (...args: Parameters<DesktopBridge[K]>) => Promise<BridgeResult<Awaited<ReturnType<DesktopBridge[K]>>>>;
};

declare global {
  interface Window { genStageDesktop?: RawDesktopBridge }
}
