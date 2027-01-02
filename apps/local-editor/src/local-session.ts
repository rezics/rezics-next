import type { ChapterProof } from './proof-selection.ts';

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

export type FileComparison = {
  visit: number;
  edits: string;
  saved: string;
  conflict: Extract<SaveManuscript, { status: 'conflict' }>;
};

function sameConflict(a: FileComparison['conflict'] | null, b: FileComparison['conflict'] | null) {
  return a?.externalSource === b?.externalSource && a?.recoveryName === b?.recoveryName;
}

export interface LocalFilePort {
  open(): Promise<OpenedManuscript | null>;
  release(handle: string): Promise<void>;
  save(handle: string, source: string): Promise<SaveManuscript>;
  saveAs(suggestedName: string, source: string): Promise<LocalFile | null>;
  writeProof(suggestedName: string, source: string): Promise<string | null>;
}

export type EditorFilePort = LocalFilePort & {
  check(handle: string): Promise<FileComparison['conflict'] | null>;
};

export type FileOperation = 'new' | 'open' | 'save' | 'saveAs';
export type LocalFailure = { operation: FileOperation; reason: unknown };

// CodeMirror counts one character per line break. Serialize the immutable
// revision only for a byte comparison, a save or a conflict inspection.
type Draft = { length: number; read: () => string };

export class LocalSession {
  #file: LocalFile | null = null;
  #source: string | Draft = '';
  #savedSource = '';
  #reviewed = false;
  #savedLength = 0;
  #visit = 0;
  #pending: FileOperation | 'proof' | null = null;
  #conflict: Extract<SaveManuscript, { status: 'conflict' }> | null = null;
  #resolved = false;
  #failure: LocalFailure | null = null;
  #mode: 'source' | 'preview' = 'source';

  constructor(private readonly files: LocalFilePort | EditorFilePort) {}

  get hasFile() {
    return this.#file !== null;
  }
  get name() {
    return this.#file?.name ?? 'Untitled.md';
  }
  get source() {
    if (typeof this.#source !== 'string') this.#source = this.#source.read();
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
  get resolved() {
    return this.#resolved;
  }
  get failure() {
    return this.#failure;
  }
  get mode() {
    return this.#mode;
  }
  get reviewed() {
    return this.#reviewed;
  }
  get dirty() {
    if (this.#reviewed) return true;
    if (typeof this.#source !== 'string' && this.#source.length !== this.#savedLength) return true;
    return this.source !== this.#savedSource;
  }

  edit(source: string | Draft) {
    if (this.replacing) return;
    this.#resolved = false;
    this.#source = source;
  }

  show(mode: 'source' | 'preview') {
    this.#mode = mode;
  }

  comparison(): FileComparison | null {
    if (this.#pending || !this.#conflict) return null;
    // The author may have kept writing since Save detected the conflict.
    return { visit: this.#visit, edits: this.source, saved: this.#savedSource, conflict: this.#conflict };
  }

  isCurrent(comparison: FileComparison) {
    return (
      comparison.visit === this.#visit && comparison.conflict === this.#conflict && comparison.edits === this.source
    );
  }

  async recheck(comparison: FileComparison, signal: AbortSignal) {
    if (this.#pending || !this.#file || !this.isCurrent(comparison) || !('check' in this.files)) return false;
    const latest = await this.files.check(this.#file.handle);
    if (signal.aborted || this.#pending || !this.isCurrent(comparison)) return false;
    if (!sameConflict(latest, comparison.conflict)) {
      this.#conflict = latest;
      this.#resolved = latest === null;
      return false;
    }
    return true;
  }

  markReviewed() {
    // Even a result matching the opening bytes may no longer exist on disk.
    this.#reviewed = true;
  }

  // A read-only host can check the opened revision without attempting an in-place save.
  observeOriginal(source: string | null) {
    const conflict = source === this.#savedSource ? null : { status: 'conflict' as const, externalSource: source };
    if (conflict?.externalSource === this.#conflict?.externalSource) return false;
    this.#resolved = false;
    this.#conflict = conflict;
    return true;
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
    const source = this.source;
    await this.#run('save', async () => {
      const result = await this.files.save(file.handle, source);
      if (result.status === 'conflict') {
        // A repeated Save can report the very same conflict in a new object.
        if (!sameConflict(result, this.#conflict)) this.#conflict = result;
      } else {
        this.#acceptSave(result.file, source);
      }
    });
  }

  async saveAs() {
    if (this.#pending) return;
    const source = this.source;
    await this.#run('saveAs', async () => {
      const file = await this.files.saveAs(this.name, source);
      if (file) this.#acceptSave(file, source);
    });
  }

  async saveBeforeLeaving() {
    if (this.#pending || !this.dirty) return false;
    const visit = this.#visit;
    if (this.#conflict) await this.saveAs();
    else await this.save();
    // A save acknowledges its own snapshot. Typing can continue while the host writes it.
    return this.#visit === visit && !!this.#file && !this.#failure && !this.#conflict && !this.#pending && !this.dirty;
  }

  // A proof uses a new destination without accepting a save of the draft.
  // Keep the visit, active file, baseline and any unresolved conflict intact.
  async saveProof(proof: ChapterProof) {
    if (this.#pending || !proof.parts.length || proof.source !== this.source) throw new Error('Invalid proof');
    this.#pending = 'proof';
    try {
      const name = this.name.replace(/\.(md|markdown)$/i, '') + '-proof.md';
      return await this.files.writeProof(name, proof.parts.join(''));
    } finally {
      this.#pending = null;
    }
  }

  #startVisit(file: LocalFile | null, source: string) {
    this.#source = source;
    this.#acceptSave(file, source);
    this.#failure = null;
    if (!file) this.#mode = 'source';
    this.#visit++;
  }

  #acceptSave(file: LocalFile | null, source: string) {
    this.#file = file;
    this.#savedSource = source;
    this.#reviewed = false;
    this.#savedLength = source.replace(/\r\n/g, '\n').length;
    this.#conflict = null;
  }

  async #run(operation: FileOperation, run: () => Promise<void>) {
    this.#resolved = false;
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
