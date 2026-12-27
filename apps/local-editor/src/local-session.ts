export type LocalFile = {
  handle: string;
  name: string;
};

export type OpenedManuscript = LocalFile & {
  source: string;
};

export type SaveManuscript =
  | { status: 'saved'; file: LocalFile }
  | { status: 'conflict'; externalSource: string | null; recoveryName?: string };

export interface LocalFilePort {
  open(): Promise<OpenedManuscript | null>;
  release(handle: string): Promise<void>;
  save(handle: string, source: string): Promise<SaveManuscript>;
  saveAs(suggestedName: string, source: string): Promise<LocalFile | null>;
}

export type FileOperation = 'new' | 'open' | 'save' | 'saveAs';
export type LocalFailure = { operation: FileOperation; reason: unknown };

export class LocalSession {
  #file: LocalFile | null = null;
  #source = '';
  #savedSource = '';
  #visit = 0;
  #pending: FileOperation | null = null;
  #conflict: Extract<SaveManuscript, { status: 'conflict' }> | null = null;
  #failure: LocalFailure | null = null;
  #mode: 'source' | 'preview' = 'source';

  constructor(private readonly files: LocalFilePort) {}

  get hasFile() {
    return this.#file !== null;
  }
  get name() {
    return this.#file?.name ?? 'Untitled.md';
  }
  get source() {
    return this.#source;
  }
  get visit() {
    return this.#visit;
  }
  get pending() {
    return this.#pending;
  }
  get replacing() {
    return this.#pending === 'open' || this.#pending === 'new';
  }
  get conflict() {
    return this.#conflict;
  }
  get failure() {
    return this.#failure;
  }
  get mode() {
    return this.#mode;
  }
  get dirty() {
    return this.#source !== this.#savedSource;
  }

  edit(source: string) {
    if (!this.replacing) this.#source = source;
  }

  show(mode: 'source' | 'preview') {
    this.#mode = mode;
  }

  keepBuffer() {
    this.#conflict = null;
  }

  async newManuscript(discardConfirmed = false) {
    if (this.#pending || (this.dirty && !discardConfirmed)) return;
    const file = this.#file;
    if (!file) return this.#startVisit(null, '');
    await this.#run('new', async () => {
      await this.files.release(file.handle);
      this.#startVisit(null, '');
    });
  }

  async open(discardConfirmed = false) {
    if (this.#pending || (this.dirty && !discardConfirmed)) return;
    await this.#run('open', async () => {
      const opened = await this.files.open();
      if (!opened) return;
      const { source, ...file } = opened;
      this.#startVisit(file, source);
    });
  }

  async save() {
    if (this.#pending) return;
    const file = this.#file;
    if (!file) return this.saveAs();
    const source = this.#source;
    await this.#run('save', async () => {
      const result = await this.files.save(file.handle, source);
      if (result.status === 'conflict') {
        this.#conflict = result;
      } else {
        this.#acceptSave(result.file, source);
      }
    });
  }

  async saveAs() {
    if (this.#pending) return;
    const source = this.#source;
    await this.#run('saveAs', async () => {
      const file = await this.files.saveAs(this.name, source);
      if (file) this.#acceptSave(file, source);
    });
  }

  #startVisit(file: LocalFile | null, source: string) {
    this.#file = file;
    this.#source = this.#savedSource = source;
    this.#conflict = null;
    this.#failure = null;
    if (!file) this.#mode = 'source';
    this.#visit++;
  }

  #acceptSave(file: LocalFile, source: string) {
    this.#file = file;
    this.#savedSource = source;
    this.#conflict = null;
  }

  async #run(operation: FileOperation, run: () => Promise<void>) {
    this.#pending = operation;
    this.#failure = null;
    try {
      await run();
    } catch (reason) {
      this.#failure = { operation, reason };
    } finally {
      this.#pending = null;
    }
  }
}
