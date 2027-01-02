import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { resolvedCursorPages } from '../search/read-sparse-windows';
import { readNavigationWindow } from './navigation-window';
import { firstCursorPage, type CursorPage } from '../search/visited-pages';
import { clickDownloadLink } from '../shell/local-download';
import type {
  KnowledgeNavigationPage,
  KnowledgeNavigationRequest,
  KnowledgeNavigationResult,
  KnowledgeNotebookRow,
  KnowledgePlacementRow,
} from './navigation-read';
import type { KnowledgePrivatePreparation } from './private-server';
import type { KnowledgeDocumentReceipt } from './private-knowledge';
import {
  sealKnowledgeCopy,
  type KnowledgeCopyIntent,
  type KnowledgeCopyReadback,
  type KnowledgeCopyResult,
  type KnowledgeExportResult,
  type KnowledgeTransferBinding,
  type KnowledgeTransferSource,
} from './transfer';

export type KnowledgeTransferOperations = Readonly<{
  export: (source: KnowledgeTransferSource) => Promise<KnowledgeExportResult | { state: 'changed' }>;
  prepare: () => Promise<KnowledgePrivatePreparation>;
  navigate: (request: KnowledgeNavigationRequest, signal: AbortSignal) => Promise<KnowledgeNavigationResult>;
  copy: (intent: KnowledgeCopyIntent) => Promise<KnowledgeCopyResult>;
  readback: (receipt: KnowledgeDocumentReceipt) => Promise<KnowledgeCopyReadback>;
  current: () => boolean;
  subscribeRetirement: (retire: () => void) => () => void;
}>;
export type KnowledgeTransferDownload = { save: () => void; dispose: () => void };
export type KnowledgeTransferSaver = (bytes: string, filename: string) => KnowledgeTransferDownload;
export type KnowledgeTransferSnapshot = Readonly<{
  retired: boolean;
  exportState: 'idle' | 'preparing' | 'saved' | 'save-failed' | 'unavailable';
  copyState:
    | 'idle'
    | 'preparing'
    | 'choosing'
    | 'pending'
    | 'uncertain'
    | 'readback'
    | 'copied'
    | 'dismissed'
    | 'unavailable';
  navigationState: 'idle' | 'preparing' | 'ready' | 'changed' | 'unavailable';
  page: KnowledgeNavigationPage | null;
  notebook: (KnowledgeNotebookRow & { reference?: string | undefined }) | null;
  parents: readonly { placementId: string; title: string }[];
  destinationChanged: boolean;
  receipt: KnowledgeDocumentReceipt | null;
}>;
const initial = (): KnowledgeTransferSnapshot => ({
  retired: false,
  exportState: 'idle',
  copyState: 'idle',
  navigationState: 'idle',
  page: null,
  notebook: null,
  parents: [],
  destinationChanged: false,
  receipt: null,
});

export function knowledgeExportFilename({ representation, documentId, revisionId }: KnowledgeTransferSource) {
  return `knowledge-${representation}-${documentId}-${revisionId}.json`;
}

/** Local download is a request to the browser, not proof that the person saved a file. */
export const browserKnowledgeTransferSaver: KnowledgeTransferSaver = (bytes, filename) => {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
  return {
    save() {
      clickDownloadLink(url, filename);
    },
    dispose() {
      URL.revokeObjectURL(url);
    },
  };
};

/** One admitted source and destination. The only retained pages are the two current native windows. */
export class KnowledgeTransferVisit {
  private value = initial();
  private listeners = new Set<() => void>();
  private binding: KnowledgeTransferBinding | null;
  private bytes: string | null = null;
  private download: KnowledgeTransferDownload | null = null;
  private intent: KnowledgeCopyIntent | null = null;
  private navigation: KnowledgeNavigationRequest = { kind: 'owned' };
  private pageAddresses = firstCursorPage();
  get positions(): readonly CursorPage[] {
    return this.pageAddresses;
  }
  private generation = 0;
  private readingDestination: AbortController | null = null;
  private connection = 0;
  private readingCopy = false;
  private stop: (() => void) | null = null;
  constructor(
    readonly source: KnowledgeTransferSource,
    private readonly operations: KnowledgeTransferOperations,
    private readonly saver: KnowledgeTransferSaver = browserKnowledgeTransferSaver,
    binding: KnowledgeTransferBinding | null = null,
    private readonly onSourceLost: () => void = () => {},
  ) {
    this.binding = binding;
  }
  snapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  connect() {
    const connection = ++this.connection;
    this.stop?.();
    this.stop = this.operations.subscribeRetirement(() => this.retire());
    if (!this.operations.current()) this.retire();
    return () => {
      queueMicrotask(() => {
        if (this.connection === connection) this.retire();
      });
    };
  }
  private publish(change: Partial<KnowledgeTransferSnapshot>) {
    this.value = { ...this.value, ...change };
    for (const listener of this.listeners) listener();
  }
  private current(generation = this.generation) {
    if (this.value.retired || generation !== this.generation) return false;
    if (!this.operations.current()) {
      this.retire();
      return false;
    }
    return true;
  }
  retire = () => {
    if (this.value.retired) return;
    this.generation++;
    this.readingDestination?.abort();
    this.stop?.();
    this.stop = null;
    this.binding = null;
    this.bytes = null;
    this.download?.dispose();
    this.download = null;
    this.intent = null;
    this.navigation = { kind: 'owned' };
    this.pageAddresses = firstCursorPage();
    this.publish({ ...initial(), retired: true });
  };
  private lost(state: string, sourceLoss = false) {
    if (state === 'denied' || state === 'signed-out' || state === 'retired' || state === 'not-found') {
      this.retire();
      if (sourceLoss && this.source.representation === 'public' && (state === 'not-found' || state === 'denied'))
        this.onSourceLost();
      return true;
    }
    return false;
  }
  async exportFresh() {
    if (!this.current() || this.value.exportState === 'preparing') return;
    if (['pending', 'uncertain', 'readback'].includes(this.value.copyState)) return;
    if (this.value.receipt && this.value.copyState !== 'copied') return;
    const generation = this.generation;
    this.bytes = null;
    this.download?.dispose();
    this.download = null;
    this.publish({ exportState: 'preparing' });
    let result: Awaited<ReturnType<KnowledgeTransferOperations['export']>>;
    try {
      result = await this.operations.export(this.source);
    } catch {
      if (this.current(generation)) this.publish({ exportState: 'unavailable' });
      return;
    }
    if (!this.current(generation)) return;
    if (result.state === 'changed') {
      this.retire();
      this.onSourceLost();
      return;
    }
    if (result.state !== 'ready') {
      if (!this.lost(result.state, true)) this.publish({ exportState: 'unavailable' });
      return;
    }
    this.bytes = result.bytes;
    this.saveAgain();
  }
  saveAgain() {
    if (!this.current() || this.bytes === null) return;
    try {
      this.download ??= this.saver(this.bytes, knowledgeExportFilename(this.source));
      this.download.save();
      this.publish({ exportState: 'saved' });
    } catch {
      this.publish({ exportState: 'save-failed' });
    }
  }
  async openCopy() {
    if (!this.current() || this.value.receipt || !['idle', 'unavailable'].includes(this.value.copyState)) return;
    const generation = this.generation;
    this.publish({ copyState: 'preparing' });
    if (!this.binding) {
      let result: KnowledgePrivatePreparation;
      try {
        result = await this.operations.prepare();
      } catch {
        if (this.current(generation)) this.publish({ copyState: 'unavailable' });
        return;
      }
      if (!this.current(generation)) return;
      if (result.state !== 'ready') {
        if (!this.lost(result.state)) this.publish({ copyState: 'unavailable' });
        return;
      }
      this.binding = { viewer: result.viewer, csrfToken: result.csrfToken, credential: result.credential };
    }
    this.publish({ copyState: 'choosing' });
    await this.readDestination({ kind: 'owned' });
  }
  private locked() {
    return (
      !!this.value.receipt || ['pending', 'uncertain', 'readback', 'copied', 'dismissed'].includes(this.value.copyState)
    );
  }
  private async readDestination(request: KnowledgeNavigationRequest, pages?: CursorPage[], changed = false) {
    if (!this.current() || !this.binding || this.locked() || this.value.navigationState === 'preparing') return;
    const generation = this.generation;
    this.readingDestination?.abort();
    this.readingDestination = new AbortController();
    const { signal } = this.readingDestination;
    const current = () => !signal.aborted && this.current(generation);
    const previous = this.pageAddresses;
    let addresses = pages ?? (this.navigation === request ? previous : firstCursorPage(request.cursor));
    this.pageAddresses = addresses;
    this.navigation = request;
    this.publish({ page: null, destinationChanged: changed, navigationState: 'preparing' });
    const read = () =>
      readNavigationWindow(this.navigation, (request, active) => this.operations.navigate(request, active), signal, {
        current,
        prior: addresses.slice(0, -1).map(({ cursor }) => cursor),
        follow: () => !pages || addresses.length >= previous.length,
      });
    let group: Awaited<ReturnType<typeof read>>;
    try {
      if (changed) await nextVisibleRead(signal);
      if (!current()) return;
      group = await read();
      // An expired continuation can restart once at the same parent. Never fall back to a wider destination.
      if (current() && group.result.state === 'changed' && group.request.cursor) {
        const { cursor: _, ...address } = group.request;
        this.navigation = address;
        addresses = firstCursorPage();
        this.pageAddresses = addresses;
        await nextVisibleRead(signal);
        if (!current()) return;
        group = await read();
      }
    } catch {
      if (current()) this.publish({ navigationState: 'unavailable' });
      return;
    }
    if (!current()) return;
    this.pageAddresses = resolvedCursorPages(addresses, group.request.cursor);
    this.navigation = group.request;
    const { result } = group;
    if (result.state !== 'ready') {
      if (!this.lost(result.state))
        this.publish({ navigationState: result.state === 'changed' ? 'changed' : 'unavailable' });
      return;
    }
    this.publish({ page: result.page, navigationState: 'ready' });
  }
  chooseNotebook(row: KnowledgeNotebookRow, reference?: string) {
    if (!this.current() || this.locked() || this.value.navigationState === 'preparing') return;
    this.publish({ notebook: reference ? { ...row, reference } : row, parents: [], copyState: 'choosing' });
    void this.readDestination({ kind: 'outline', notebookId: row.notebookId, parentPlacementId: null });
  }
  cancelCopy() {
    if (!this.current() || this.locked() || this.value.copyState === 'preparing') return;
    this.readingDestination?.abort();
    this.navigation = { kind: 'owned' };
    this.pageAddresses = firstCursorPage();
    this.intent = null;
    this.publish({ ...initial(), exportState: this.value.exportState });
  }
  owned() {
    if (!this.current() || this.locked() || this.value.navigationState === 'preparing') return;
    this.publish({ notebook: null, parents: [], copyState: 'choosing' });
    void this.readDestination({ kind: 'owned' });
  }
  descend(row: KnowledgePlacementRow, label = row.title) {
    const notebook = this.value.notebook;
    if (!this.current() || !notebook || this.locked() || this.value.navigationState === 'preparing') return;
    this.publish({
      parents: [...this.value.parents, { placementId: row.placementId, title: label }],
      copyState: 'choosing',
    });
    void this.readDestination({ kind: 'outline', notebookId: notebook.notebookId, parentPlacementId: row.placementId });
  }
  up(root = false) {
    const notebook = this.value.notebook;
    if (!this.current() || !notebook || this.locked() || this.value.navigationState === 'preparing') return;
    const parents = root ? [] : this.value.parents.slice(0, -1);
    this.publish({ parents, copyState: 'choosing' });
    void this.readDestination({
      kind: 'outline',
      notebookId: notebook.notebookId,
      parentPlacementId: parents.at(-1)?.placementId ?? null,
    });
  }
  turnPage(pages: CursorPage[]) {
    if (!this.current() || !this.value.page) return;
    const { cursor: _, ...request } = this.navigation;
    const cursor = pages.at(-1)?.cursor;
    void this.readDestination({ ...request, ...(cursor ? { cursor } : {}) }, pages);
  }
  retryNavigation() {
    void this.readDestination(this.navigation, undefined, this.value.destinationChanged);
  }
  confirm(reviewed: KnowledgeNavigationPage | null) {
    if (
      !this.current() ||
      this.value.exportState === 'preparing' ||
      !this.binding ||
      !this.value.notebook ||
      this.value.copyState !== 'choosing' ||
      this.value.navigationState !== 'ready' ||
      reviewed !== this.value.page ||
      reviewed?.kind !== 'outline' ||
      reviewed.notebookId !== this.value.notebook.notebookId ||
      reviewed.parentPlacementId !== (this.value.parents.at(-1)?.placementId ?? null)
    )
      return;
    this.intent = sealKnowledgeCopy({
      source: this.source,
      notebookId: this.value.notebook.notebookId,
      expectedStructureRevisionId: reviewed.structureRevisionId,
      parentPlacementId: reviewed.parentPlacementId,
      binding: this.binding,
    });
    void this.send();
  }
  retryCopy() {
    if (this.current() && this.value.copyState === 'uncertain') void this.send();
  }
  private async send() {
    if (!this.current() || !this.intent || this.value.copyState === 'pending') return;
    const generation = this.generation,
      intent = this.intent;
    this.publish({ copyState: 'pending' });
    let result: KnowledgeCopyResult;
    try {
      result = await this.operations.copy(intent);
    } catch {
      if (this.current(generation)) this.publish({ copyState: 'uncertain' });
      return;
    }
    if (!this.current(generation)) return;
    // An ordinary refusal can come from the private destination. Only a confirmed source change
    // invalidates the public review and its download.
    if (result.state === 'acknowledged') {
      this.intent = null;
      this.publish({ receipt: result.receipt, copyState: 'readback' });
      await this.readCopied();
    } else if (result.state === 'uncertain') this.publish({ copyState: 'uncertain' });
    else if (result.state === 'source-changed') {
      this.retire();
      this.onSourceLost();
    } else if (result.state === 'conflict') {
      this.intent = null;
      this.publish({ copyState: 'choosing', page: null, destinationChanged: true });
      await this.readDestination(
        {
          kind: 'outline',
          notebookId: intent.notebookId,
          parentPlacementId: intent.parentPlacementId,
        },
        undefined,
        true,
      );
    } else if (!this.lost(result.state)) {
      this.intent = null;
      this.publish({ copyState: 'unavailable' });
    }
  }
  dismissReadback() {
    if (
      !this.current() ||
      this.source.representation !== 'authoring' ||
      !this.value.receipt ||
      this.readingCopy ||
      this.value.copyState !== 'unavailable'
    )
      return;
    // The copy already exists. Releasing the receipt must never reopen the confirmed command.
    this.publish({ receipt: null, copyState: 'dismissed' });
  }
  async readCopied() {
    const receipt = this.value.receipt;
    if (!this.current() || !receipt || this.value.copyState === 'copied' || this.readingCopy) return;
    this.readingCopy = true;
    const generation = this.generation;
    this.publish({ copyState: 'readback' });
    let result: KnowledgeCopyReadback;
    try {
      result = await this.operations.readback(receipt);
    } catch {
      this.readingCopy = false;
      if (this.current(generation)) this.publish({ copyState: 'unavailable' });
      return;
    }
    this.readingCopy = false;
    if (!this.current(generation)) return;
    if (result.state === 'ready') this.publish({ copyState: 'copied' });
    else if (result.state === 'not-found' || !this.lost(result.state)) this.publish({ copyState: 'unavailable' });
  }
}
