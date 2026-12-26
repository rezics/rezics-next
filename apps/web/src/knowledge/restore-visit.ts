import type { KnowledgePrivatePreparation } from './private-server';
import {
  knowledgeRestoreMaxBytes,
  type KnowledgeNotebookBackupResult,
  type KnowledgeRestoreAddress,
  type KnowledgeRestoreFailure,
  type KnowledgeRestoreIntent,
  type KnowledgeRestorePreview,
  type KnowledgeRestorePreviewResult,
  type KnowledgeRestoreReceipt,
  type KnowledgeRestoreResult,
} from './restore-transfer';
import {
  browserKnowledgeTransferSaver,
  type KnowledgeTransferDownload,
  type KnowledgeTransferSaver,
} from './transfer-visit';

export type KnowledgeRestoreOperations = Readonly<{
  preview: (bytes: string) => Promise<KnowledgeRestorePreviewResult>;
  prepare: () => Promise<KnowledgePrivatePreparation>;
  restore: (intent: KnowledgeRestoreIntent) => Promise<KnowledgeRestoreResult>;
  backup?: () => Promise<KnowledgeNotebookBackupResult>;
  current: () => boolean;
  subscribeRetirement: (retire: () => void) => () => void;
}>;

type RestoreStage =
  | { phase: 'idle' | 'reading' }
  | { phase: 'conflict' | 'preparing' | 'pending' | 'uncertain'; title: string }
  | { phase: 'error'; reason: KnowledgeRestoreFailure }
  | { phase: 'review'; preview: KnowledgeRestorePreview; preparationFailed?: true }
  | { phase: 'done'; title: string; receipt: KnowledgeRestoreReceipt };
type BackupStage =
  | { phase: 'idle' | 'reading' | 'saved' | 'save-failed' }
  | { phase: 'error'; reason: KnowledgeRestoreFailure };
type Snapshot = { retired: boolean; restore: RestoreStage; backup: BackupStage };

const initial: Snapshot = { retired: false, restore: { phase: 'idle' }, backup: { phase: 'idle' } };

function locked(restore: RestoreStage): boolean {
  return restore.phase === 'pending' || restore.phase === 'uncertain' || restore.phase === 'preparing';
}

/** Keep the file, receipt intent and revocable download in one authenticated route visit. */
export class KnowledgeRestoreVisit {
  private value = initial;
  private readonly listeners = new Set<() => void>();
  private bytes: string | null = null;
  private intent: KnowledgeRestoreIntent | null = null;
  private download: KnowledgeTransferDownload | null = null;
  private selection = 0;
  private connection = 0;
  private stop: (() => void) | null = null;
  private attached = false;

  constructor(
    readonly address: KnowledgeRestoreAddress,
    private readonly operations: KnowledgeRestoreOperations,
    private readonly saver: KnowledgeTransferSaver = browserKnowledgeTransferSaver,
  ) {}

  snapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  connect() {
    const connection = ++this.connection;
    this.attached = true;
    this.stop?.();
    this.stop = this.operations.subscribeRetirement(this.retire);
    this.current();
    return () => {
      if (connection !== this.connection) return;
      this.attached = false;
      // React development reattaches effects in the same turn.
      queueMicrotask(() => {
        if (connection === this.connection) this.retire();
      });
    };
  }

  retire = () => {
    if (this.value.retired) return;
    this.stop?.();
    this.stop = null;
    this.bytes = null;
    this.intent = null;
    this.download?.dispose();
    this.download = null;
    this.publish({ ...initial, retired: true });
  };

  private publish(change: Partial<Snapshot>) {
    this.value = { ...this.value, ...change };
    for (const listener of this.listeners) listener();
  }

  private current(): boolean {
    if (!this.attached || this.value.retired) return false;
    if (this.operations.current()) return true;
    this.retire();
    return false;
  }

  private accessLost(state: KnowledgeRestoreFailure): boolean {
    if (state !== 'retired' && state !== 'signed-out') return false;
    this.retire();
    return true;
  }

  reset() {
    if (!this.current() || locked(this.value.restore)) return;
    this.selection++;
    this.bytes = null;
    this.publish({ restore: { phase: 'idle' } });
  }

  async select(file: Pick<File, 'size' | 'arrayBuffer'> | null) {
    if (!file || !this.current() || locked(this.value.restore)) return;
    this.bytes = null;
    const sequence = ++this.selection;
    const limit = knowledgeRestoreMaxBytes(this.address.kind);
    if (file.size > limit) {
      this.publish({ restore: { phase: 'error', reason: 'too-large' } });
      return;
    }

    this.publish({ restore: { phase: 'reading' } });
    let bytes: string;
    try {
      const data = await file.arrayBuffer();
      if (!this.current() || sequence !== this.selection) return;
      if (data.byteLength > limit) {
        this.publish({ restore: { phase: 'error', reason: 'too-large' } });
        return;
      }
      bytes = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
      if (!bytes) {
        this.publish({ restore: { phase: 'error', reason: 'invalid' } });
        return;
      }
    } catch {
      if (this.current() && sequence === this.selection)
        this.publish({ restore: { phase: 'error', reason: 'invalid' } });
      return;
    }
    await this.preview(bytes, sequence);
  }

  async reviewAgain() {
    if (!this.current() || this.value.restore.phase !== 'conflict' || !this.bytes) return;
    await this.preview(this.bytes, ++this.selection);
  }

  private async preview(bytes: string, sequence: number) {
    this.bytes = null;
    this.publish({ restore: { phase: 'reading' } });
    let result: KnowledgeRestorePreviewResult;
    try {
      result = await this.operations.preview(bytes);
    } catch {
      result = { state: 'unavailable' };
    }
    if (!this.current() || sequence !== this.selection) return;
    if (result.state !== 'ready') {
      if (!this.accessLost(result.state)) this.publish({ restore: { phase: 'error', reason: result.state } });
      return;
    }
    if (result.preview.kind !== this.address.kind) {
      this.publish({ restore: { phase: 'error', reason: 'unavailable' } });
      return;
    }
    this.bytes = bytes;
    this.publish({ restore: { phase: 'review', preview: result.preview } });
  }

  async confirm() {
    const stage = this.value.restore;
    const bytes = this.bytes;
    if (!this.current() || stage.phase !== 'review' || !bytes) return;
    this.publish({ restore: { phase: 'preparing', title: stage.preview.title } });

    let prepared: KnowledgePrivatePreparation;
    try {
      prepared = await this.operations.prepare();
    } catch {
      prepared = { state: 'unavailable' };
    }
    if (!this.current()) return;
    if (prepared.state !== 'ready') {
      if (!this.accessLost(prepared.state)) this.publish({ restore: { ...stage, preparationFailed: true } });
      return;
    }

    const selection =
      stage.preview.kind === 'document'
        ? { kind: 'document' as const, expectedStructureRevisionId: stage.preview.structureRevisionId }
        : { kind: 'notebook' as const };
    this.intent = Object.freeze({
      address: Object.freeze({ ...this.address }),
      bytes,
      sha256: stage.preview.sha256,
      selection: Object.freeze(selection),
      idempotencyKey: crypto.randomUUID(),
      binding: Object.freeze({
        viewer: prepared.viewer,
        csrfToken: prepared.csrfToken,
        credential: prepared.credential,
      }),
    });
    await this.send(stage.preview.title);
  }

  async retry() {
    if (!this.current() || this.value.restore.phase !== 'uncertain') return;
    await this.send(this.value.restore.title);
  }

  private async send(title: string) {
    const intent = this.intent;
    if (!this.current() || !intent) return;
    this.publish({ restore: { phase: 'pending', title } });

    let result: KnowledgeRestoreResult;
    try {
      result = await this.operations.restore(intent);
    } catch {
      result = { state: 'uncertain' };
    }
    if (!this.current()) return;
    if (
      result.state === 'uncertain' ||
      (result.state === 'acknowledged' &&
        (result.receipt.kind !== this.address.kind ||
          (this.address.kind === 'document' && result.receipt.value.notebookId !== this.address.notebookId)))
    ) {
      this.publish({ restore: { phase: 'uncertain', title } });
      return;
    }

    this.intent = null;
    if (result.state === 'conflict') {
      this.publish({ restore: { phase: 'conflict', title } });
      return;
    }
    this.bytes = null;
    if (result.state === 'acknowledged') {
      this.publish({ restore: { phase: 'done', title, receipt: result.receipt } });
    } else if (!this.accessLost(result.state)) {
      this.publish({ restore: { phase: 'error', reason: result.state } });
    }
  }

  async exportBackup() {
    if (
      !this.current() ||
      this.address.kind !== 'document' ||
      !this.operations.backup ||
      this.value.backup.phase === 'reading'
    )
      return;
    this.download?.dispose();
    this.download = null;
    this.publish({ backup: { phase: 'reading' } });
    let result: KnowledgeNotebookBackupResult;
    try {
      result = await this.operations.backup();
    } catch {
      result = { state: 'unavailable' };
    }
    if (!this.current()) return;
    if (result.state !== 'ready') {
      if (!this.accessLost(result.state)) this.publish({ backup: { phase: 'error', reason: result.state } });
      return;
    }
    try {
      this.download = this.saver(result.bytes, `knowledge-notebook-${this.address.notebookId}.json`);
      this.saveAgain();
    } catch {
      this.publish({ backup: { phase: 'error', reason: 'unavailable' } });
    }
  }

  saveAgain() {
    if (!this.current() || !this.download) return;
    try {
      this.download.save();
      this.publish({ backup: { phase: 'saved' } });
    } catch {
      this.publish({ backup: { phase: 'save-failed' } });
    }
  }
}
