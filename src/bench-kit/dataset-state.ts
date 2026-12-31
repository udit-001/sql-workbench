export interface Dataset {
  id: string;
  title: string;
  seedStatements: string[];
}

export interface DatasetLoader {
  load(statements: string[]): Promise<void>;
}

export const EMPTY_DATASET: Dataset = { id: "empty", title: "Empty", seedStatements: [] };

export class DatasetState {
  private active: Dataset = EMPTY_DATASET;

  get current(): Dataset {
    return this.active;
  }

  async load(loader: DatasetLoader, next: Dataset): Promise<void> {
    await loader.load(next.seedStatements);
    this.active = next;
  }

  async reset(loader: DatasetLoader): Promise<void> {
    await loader.load(this.active.seedStatements);
  }
}
