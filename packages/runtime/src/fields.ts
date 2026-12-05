import type { Fields, SampledField } from "@gen-stage/contract";

export class RuntimeFields implements Fields {
  private readonly fields = new Map<string, SampledField>();

  set<S>(capability: string, field: SampledField<S>): void {
    this.fields.set(capability, field);
  }

  get<S>(capability: string): SampledField<S> | undefined {
    return this.fields.get(capability) as SampledField<S> | undefined;
  }

  listCapabilities(): string[] {
    return [...this.fields.keys()];
  }

  clear(): void {
    this.fields.clear();
  }
}
