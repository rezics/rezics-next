import { checkDocument, hasDocumentContent, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import type { StudioFailure, StudioResult } from './contract';
import {
  hostedChapterFor,
  hostedOpeningVisibility,
  sameHostedTarget,
  type HostedDocumentTarget,
  type HostedCommandReceipt,
  type HostedOwnedBook,
  type HostedOwnerBook,
  type HostedOwnerViewer,
  type HostedTarget,
} from './hosted-contract';
import { hostedImportLimits } from './hosted-import-archive';
import { hostedOccurrenceId } from './hosted-structure';

export type HostedImportDraft = Readonly<{ title: string; document: DocumentSnapshot }>;
export type HostedImportAddress = Readonly<{ catalogueId: string; expectedViewer: HostedOwnerViewer }>;
type OutlineContinuation = Readonly<{ headRevisionId: string; cursor: string }>;
export type HostedImportRead = HostedImportAddress &
  Readonly<{ resume?: { target: HostedDocumentTarget; page: OutlineContinuation | null } }>;
export type HostedImportDestination = Readonly<{
  pinned?: Readonly<{ target: HostedDocumentTarget; title: string }>;
  nextCursor?: string;
  headRevisionId: string;
  /** Only an explicit discussion origin has a destination board. */
  placeId: string | null;
  licence: string;
  subjectIds: readonly string[];
}>;
export type HostedImportCreate = HostedImportAddress &
  Pick<HostedImportDestination, 'placeId' | 'licence' | 'subjectIds'> &
  HostedImportDraft &
  Readonly<{ createKey: string }>;
export type HostedImportPlace = HostedImportAddress &
  Readonly<{
    expectedRevisionId: string;
    occurrenceId: string;
    title: string;
    target: HostedTarget;
    idempotencyKey: string;
  }>;
export type HostedImportTransport = {
  destination(address: HostedImportRead, signal: AbortSignal): Promise<StudioResult<HostedImportDestination>>;
  create(request: HostedImportCreate, signal: AbortSignal, csrf: string): Promise<StudioResult<HostedTarget>>;
  place(request: HostedImportPlace, signal: AbortSignal, csrf: string): Promise<StudioResult<HostedCommandReceipt>>;
};

type Progress = Readonly<{ completed: number; total: number }>;
export type HostedImportState = Progress &
  (
    | Readonly<{ kind: 'idle' | 'preparing' | 'more' | 'creating' | 'placing' | 'ended' }>
    | Readonly<{ kind: 'ready'; revisionId: string }>
    | Readonly<{ kind: 'failed'; error: StudioFailure; recovery: 'retry' | 'refresh' | 'none' }>
  );

export function hostedImportDraftBytes(chapter: HostedImportDraft): number | null {
  if (
    !chapter.title.trim() ||
    chapter.title.length > 512 ||
    [...chapter.title].length > 256 ||
    !checkDocument(chapter.document) ||
    chapter.document.profile !== 'text' ||
    !hasDocumentContent(chapter.document)
  )
    return null;
  const bytes = new TextEncoder().encode(serializeDocument(chapter.document)).byteLength;
  return bytes <= hostedImportLimits.documentBytes ? bytes : null;
}

/** Import creates chapters of the opening's kind. Mixed-source reuse is a separate author action. */
export function matchesImportTarget(book: HostedOwnerBook, target: HostedTarget): boolean {
  if (book.threadId !== null) return 'postId' in target;
  return 'documentId' in target && hostedChapterFor(book.catalogueId, target);
}

type ImportIntent = {
  chapters: readonly HostedImportDraft[];
  next: number;
  head: string;
  destination?: HostedImportDestination;
  pending?: { createKey: string; target?: HostedTarget; placement?: HostedImportPlace; page?: OutlineContinuation };
};

/** Keeps known writes, ambiguous writes and refreshed head observations distinct. */
export class HostedImportVisit {
  private state: HostedImportState = { kind: 'idle', completed: 0, total: 0 };
  private intent: ImportIntent | null = null;
  private request: AbortController | null = null;
  private disposed = false;
  private readonly listeners = new Set<() => void>();
  private readonly address: HostedImportAddress;

  constructor(
    private readonly options: {
      owner: HostedOwnedBook;
      csrfToken: string;
      isCurrent: () => boolean;
      transport: HostedImportTransport;
      commandKey?: () => string;
    },
  ) {
    this.address = { catalogueId: options.owner.item.catalogueId, expectedViewer: { ...options.owner.viewer } };
  }

  snapshot = () => this.state;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => this.listeners.delete(notify);
  };

  dispose = () => {
    this.disposed = true;
    this.request?.abort();
    this.intent = null;
    this.update({ kind: 'ended', completed: 0, total: 0 });
  };

  private update(state: HostedImportState) {
    this.state = state;
    for (const notify of this.listeners) notify();
  }

  start = async (chapters: readonly HostedImportDraft[]) => {
    if (this.disposed || this.state.kind !== 'idle' || hostedOpeningVisibility(this.options.owner.item) !== 'draft')
      return;
    let bytes = 0;
    const valid =
      chapters.length > 0 &&
      chapters.length <= hostedImportLimits.chapters &&
      chapters.every((chapter) => {
        const size = hostedImportDraftBytes(chapter);
        if (size === null) return false;
        bytes += size;
        return bytes <= hostedImportLimits.expandedBytes;
      });
    if (!valid) {
      this.update({
        kind: 'failed',
        completed: 0,
        total: chapters.length,
        recovery: 'none',
        error: {
          kind: 'invalid',
          message: 'The selected chapters exceed the import limits or contain an invalid draft.',
        },
      });
      return;
    }
    this.intent = {
      chapters: chapters.map(({ title, document }) => ({ title: title.trim(), document: structuredClone(document) })),
      next: 0,
      head: this.options.owner.item.headRevisionId,
    };
    await this.run(false);
  };

  retry = async () => {
    if (this.state.kind === 'failed' && this.state.recovery === 'retry') await this.run(false);
  };

  continueAtCurrentHead = async () => {
    if (this.state.kind === 'more' || (this.state.kind === 'failed' && this.state.recovery === 'refresh'))
      await this.run(true);
  };

  private async run(refresh: boolean) {
    const intent = this.intent;
    if (this.disposed || this.request || !intent) return;
    if (!this.options.isCurrent()) return this.dispose();
    const request = new AbortController();
    this.request = request;
    const { signal } = request;
    const { transport, csrfToken } = this.options;
    const key = this.options.commandKey ?? (() => crypto.randomUUID());
    const current = () => {
      if (signal.aborted || this.disposed) return false;
      if (this.options.isCurrent()) return true;
      this.dispose();
      return false;
    };
    const progress = () => ({ completed: intent.next, total: intent.chapters.length });
    const fail = (error: StudioFailure) => {
      if (error.kind === 'denied' || error.kind === 'withdrawn') return this.dispose();
      const recovery =
        error.kind === 'stale'
          ? 'refresh'
          : error.kind === 'uncertain' || error.kind === 'unavailable'
            ? refresh
              ? 'refresh'
              : 'retry'
            : 'none';
      this.update({ kind: 'failed', ...progress(), error, recovery });
    };

    try {
      if (!intent.destination || refresh) {
        this.update({ kind: 'preparing', ...progress() });
        const saved = refresh ? intent.pending?.target : undefined;
        const resume = saved && 'documentId' in saved ? saved : null;
        const page = intent.pending?.page ?? null;
        const destination = await transport.destination(
          resume ? { ...this.address, resume: { target: resume, page } } : this.address,
          signal,
        );
        if (!current()) return;
        if (!destination.ok) {
          if (destination.error.kind === 'stale' && intent.pending) delete intent.pending.page;
          return fail(destination.error);
        }
        const { headRevisionId, nextCursor } = destination.value;
        if (page && page.headRevisionId !== headRevisionId) {
          if (intent.pending) delete intent.pending.page;
          return fail({ kind: 'stale', message: 'The Book changed while checking the outline.' });
        }
        if ((destination.value.placeId === null) !== (this.options.owner.item.threadId === null)) return this.dispose();
        if (!refresh && destination.value.headRevisionId !== intent.head)
          return fail({ kind: 'stale', message: 'This Book changed. Review the current draft before continuing.' });
        intent.destination ??= destination.value;
        intent.head = destination.value.headRevisionId;
        if (destination.value.pinned) {
          // The author may have placed this saved draft separately while the outline was stale.
          const { target, title } = destination.value.pinned;
          if (!resume || !sameHostedTarget(resume, target) || title !== intent.chapters[intent.next]!.title)
            return fail({ kind: 'invalid', message: 'Review the chapter already in the outline.' });
          intent.next += 1;
          delete intent.pending;
        } else if (nextCursor !== undefined) {
          if (!resume || !intent.pending || !nextCursor || nextCursor === page?.cursor) return this.dispose();
          intent.pending.page = { headRevisionId, cursor: nextCursor };
          return this.update({ kind: 'more', ...progress() });
        } else if (refresh && intent.pending) {
          // The full refreshed outline has no matching pin. Keep the already saved chapter.
          delete intent.pending.page;
          delete intent.pending.placement;
        }
        refresh = false;
      }
      while (intent.next < intent.chapters.length && current()) {
        const chapter = intent.chapters[intent.next]!;
        const pending = (intent.pending ??= { createKey: key() });
        if (!pending.target) {
          this.update({ kind: 'creating', ...progress() });
          const { placeId, licence, subjectIds } = intent.destination;
          const created = await transport.create(
            { ...this.address, ...chapter, placeId, licence, subjectIds, createKey: pending.createKey },
            signal,
            csrfToken,
          );
          if (!current()) return;
          if (!created.ok) return fail(created.error);
          if (!matchesImportTarget(this.options.owner.item, created.value))
            return fail({ kind: 'uncertain', message: 'The imported chapter could not be confirmed.' });
          pending.target = created.value;
        }
        if (!pending.placement) {
          const idempotencyKey = key();
          const occurrenceId = await hostedOccurrenceId(this.address.catalogueId, idempotencyKey);
          if (!current()) return;
          pending.placement = {
            ...this.address,
            expectedRevisionId: intent.head,
            occurrenceId,
            title: chapter.title,
            target: pending.target,
            idempotencyKey,
          };
        }
        this.update({ kind: 'placing', ...progress() });
        const placed = await transport.place(pending.placement, signal, csrfToken);
        if (!current()) return;
        if (!placed.ok) return fail(placed.error);
        if (placed.value.catalogueId !== this.address.catalogueId || placed.value.revisionId === intent.head)
          return fail({ kind: 'uncertain', message: 'The placement result could not be confirmed.' });
        intent.head = placed.value.revisionId;
        intent.next += 1;
        delete intent.pending;
      }
      if (current()) {
        this.intent = null;
        this.update({ kind: 'ready', ...progress(), revisionId: intent.head });
      }
    } catch {
      if (current()) fail({ kind: 'uncertain', message: 'The import result could not be confirmed.' });
    } finally {
      if (this.request === request) this.request = null;
    }
  }
}
