import type { ResourceTracker } from "@gen-stage/contract";

export class RuntimeResourceTracker implements ResourceTracker {
  private readonly disposables: Array<{ dispose: () => void }> = [];

  track<T>(resource: T): T {
    if (
      typeof resource === "object"
      && resource !== null
      && "dispose" in resource
      && typeof (resource as { dispose?: unknown }).dispose === "function"
    ) {
      this.disposables.push(resource as { dispose: () => void });
    }
    return resource;
  }

  dispose(): void {
    for (const disposable of [...this.disposables].reverse()) disposable.dispose();
    this.disposables.length = 0;
  }
}
