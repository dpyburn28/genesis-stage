import { CONTRACT_API_VERSION, type RegisteredDefinition } from "@gen-stage/contract";

export class DefinitionRegistry {
  private readonly definitions = new Map<string, RegisteredDefinition>();
  revision = 0;

  register(definition: RegisteredDefinition): void {
    if (this.definitions.has(definition.id)) {
      throw new Error(`Duplicate definition id: ${definition.id}`);
    }
    const definitions = "members" in definition ? [definition, ...definition.members] : [definition];
    for (const candidate of definitions) {
      if (candidate.apiVersion !== CONTRACT_API_VERSION) {
        throw new Error(
          `Definition "${candidate.id}" uses unsupported apiVersion ${candidate.apiVersion}; this runtime supports ${CONTRACT_API_VERSION}`,
        );
      }
    }
    this.definitions.set(definition.id, definition);
    this.revision += 1;
  }

  get(id: string): RegisteredDefinition | undefined {
    return this.definitions.get(id);
  }

  require(id: string): RegisteredDefinition {
    const definition = this.definitions.get(id);
    if (!definition) throw new Error(`Missing definition: ${id}`);
    return definition;
  }

  clear(): void {
    this.definitions.clear();
    this.revision += 1;
  }

  list(): RegisteredDefinition[] {
    return [...this.definitions.values()];
  }
}
