import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readHostedDraftLanguages } from './hosted-actions';
import { readPublicPointLanguages } from './hosted-publication-point-public';
import { readWithin } from '../kernel/read-deadline';
import type { Locale } from '../paraglide/runtime.js';
import {
  hostedChapterFor,
  hostedTargetId,
  type HostedTarget,
  sameHostedSource,
  sameHostedTarget,
  type HostedOutlineWindowPage,
  type HostedRevision,
} from './hosted-contract';
import type { HostedPublicationPointVisit, PublicationPointState } from './hosted-publication-point';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptItem, ManuscriptView } from './manuscript-contract';
import type { StudioResult } from './contract';

type Item = HostedOutlineWindowPage['items'][number];
export type Chapter = Extract<Item, { kind: 'chapter'; availability: 'available' }>;
export type Placement = { item: Item; number: number; cursor: string | null };
type Side = 'draft' | 'release';
export type Difference =
  | 'added'
  | 'missing'
  | 'changed'
  | 'moved'
  | 'renamed'
  | 'privateEdit'
  | 'languages'
  | 'unknown';
export type ComparisonRow = {
  id: string;
  draft: Placement | undefined;
  release: Placement | undefined;
  differences: Difference[];
  peer?: number;
  saved: ManuscriptItem | undefined;
  operation: 'publish' | 'replace' | undefined;
};
type Active = Extract<PublicationPointState, { kind: 'active' }>;
type Stream<T> = { rows: Map<string, T>; seen: Set<string>; cursor: string | null; done: boolean };
function stream<T>(): Stream<T> {
  return { rows: new Map(), seen: new Set(), cursor: null, done: false };
}
function advance<T>(list: Stream<T>, next: string | null) {
  if (next && list.seen.has(next)) throw new Changed();
  if (next) list.seen.add(next);
  list.cursor = next;
  list.done = next === null;
}
export class Changed extends Error {}
export class NewOutline extends Changed {}
export class Denied extends Error {}

async function admitted<T>(read: (signal: AbortSignal) => Promise<StudioResult<T>>, signal: AbortSignal) {
  await nextVisibleRead(signal);
  const result = await readWithin(read, signal, 20000);
  signal.throwIfAborted();
  if (result.ok) return result.value;
  if (result.error.kind === 'denied' || result.error.kind === 'withdrawn') throw new Denied();
  if (result.error.kind === 'stale' || result.error.kind === 'invalid') throw new Changed();
  throw new Error(result.error.kind);
}

export function chapter(placement?: Placement) {
  const item = placement?.item;
  return item?.availability === 'available' && item.kind === 'chapter' ? item : undefined;
}

/** Three independent forward cursors. Never infer a missing placement from a prefix. */
export class ReleaseComparison {
  readonly draft = stream<Placement>();
  readonly release = stream<Placement>();
  readonly documents = stream<ManuscriptItem>();
  readonly rows: ComparisonRow[] = [];
  complete = false;
  reading: Side | 'documents' = 'draft';

  constructor(
    readonly visit: HostedPublicationPointVisit,
    readonly state: Active,
    readonly locale: Locale,
  ) {}

  async verify(signal: AbortSignal) {
    const { owner, observation } = this.state;
    const { viewer } = this.visit;
    const current = await admitted(
      (s) => this.visit.comparisonReader.readOwn(viewer.accountId, owner.catalogueId, s, viewer),
      signal,
    );
    const now = this.visit.snapshot();
    if (
      !this.visit.isCurrent() ||
      now.kind !== 'active' ||
      now.observation !== observation ||
      current.item.catalogueId !== owner.catalogueId ||
      owner.threadId !== null ||
      current.item.threadId !== null
    )
      throw new Changed();
    if (
      current.item.headRevisionId !== owner.headRevisionId ||
      current.item.publicationId !== owner.publicationId ||
      current.item.publishedRevisionId !== owner.publishedRevisionId
    )
      throw new NewOutline();
  }

  private async outline(side: Side, revision: HostedRevision, signal: AbortSignal) {
    this.reading = side;
    const list = this[side];
    for (let pages = 0; pages < 12 && !list.done; pages++) {
      const { cursor } = list;
      const page = await admitted(
        (s) => this.visit.comparisonReader.readOutlineWindow({ revision, cursor }, s),
        signal,
      );
      if (
        page.revisionId !== revision.revisionId ||
        page.kind !== revision.kind ||
        page.catalogueId !== revision.catalogueId ||
        page.sourceRevisionId !== revision.sourceRevisionId
      )
        throw new Changed();
      for (const item of page.items) {
        if (list.rows.has(item.occurrenceId)) throw new Changed();
        list.rows.set(item.occurrenceId, { item, number: list.rows.size + 1, cursor });
      }
      advance(list, page.nextCursor);
    }
  }

  async scan(signal: AbortSignal) {
    const { draft, publication, owner } = this.state;
    if (!draft || (!publication && owner.publicationId !== null)) throw new Changed();
    await this.verify(signal);
    await this.outline('draft', draft.revision, signal);
    if (publication) await this.outline('release', publication.revision, signal);
    else this.release.done = true;
    this.reading = 'documents';
    const docs = this.documents;
    for (let pages = 0; pages < 12 && !docs.done; pages++) {
      const page = await admitted(
        (s) =>
          manuscriptNative.listDocuments(
            {
              catalogueId: owner.catalogueId,
              expectedViewer: this.visit.viewer,
              locale: this.locale,
              cursor: docs.cursor,
            },
            s,
          ),
        signal,
      );
      for (const item of page.items) {
        if (docs.rows.has(item.documentId) || item.catalogueId !== owner.catalogueId) throw new Changed();
        docs.rows.set(item.documentId, item);
      }
      advance(docs, page.nextCursor);
    }
    if (!this.draft.done || !this.release.done || !docs.done) return;
    await this.verify(signal);
    await this.admit(signal);
    const firstUse = new Map<string, ComparisonRow>();
    for (const id of this.draft.rows.keys()) {
      const row = this.compare(id);
      this.rows.push(row);
      const item = chapter(row.draft);
      if (!item) continue;
      const key = hostedTargetId(item.target);
      const first = firstUse.get(key);
      if (!first) firstUse.set(key, row);
      else if (first.draft && row.draft) {
        first.peer ??= row.draft.number;
        row.peer = first.draft.number;
      }
    }
    for (const id of this.release.rows.keys()) if (!this.draft.rows.has(id)) this.rows.push(this.compare(id));
    this.complete = true;
  }

  async admit(signal: AbortSignal) {
    const { owner, publication } = this.state;
    if (!publication) return;
    const reader = this.visit.readerLink;
    await nextVisibleRead(signal);
    await readWithin(
      (s) =>
        reader.confirmBounded(
          owner,
          {
            catalogueId: owner.catalogueId,
            revisionId: publication.revision.revisionId,
            nonempty: this.release.rows.size > 0,
          },
          s,
        ),
      signal,
      20000,
    ).catch(() => {
      if (!signal.aborted) reader.clear();
    });
    signal.throwIfAborted();
  }

  private readSave(saved: ManuscriptItem, signal: AbortSignal, revisionId?: string): Promise<ManuscriptView> {
    if (!this.complete || this.documents.rows.get(saved.documentId) !== saved || !this.visit.isCurrent())
      throw new Changed();
    return admitted(
      (s) =>
        manuscriptNative.readDocument(
          {
            catalogueId: saved.catalogueId,
            documentId: saved.documentId,
            expectedViewer: this.visit.viewer,
            locale: this.locale,
            ...(revisionId && { revisionId }),
          },
          s,
        ),
      signal,
    );
  }

  /** A private chapter can change without moving either outline. */
  async currentSave(saved: ManuscriptItem, signal: AbortSignal) {
    const head = await this.readSave(saved, signal);
    if (
      !sameHostedTarget(head, saved) ||
      head.headRevisionId !== saved.revisionId ||
      head.authorId !== this.visit.viewer.accountId ||
      head.title !== saved.title
    )
      throw new Changed();
    return head;
  }

  async inspectSave(saved: ManuscriptItem, signal: AbortSignal, row?: ComparisonRow) {
    const target = chapter(row?.draft)?.target;
    if (row && (!target || !sameHostedSource(target, saved))) throw new Changed();
    await this.verify(signal);
    const source = target && (await this.readSave(saved, signal, target.revisionId));
    const head = await this.currentSave(saved, signal);
    if (source && (!target || !sameHostedTarget(source, target) || source.authorId !== this.visit.viewer.accountId))
      throw new Changed();
    await this.verify(signal);
    return { source, head };
  }

  private compare(id: string): ComparisonRow {
    const draft = this.draft.rows.get(id),
      release = this.release.rows.get(id);
    const a = draft?.item,
      b = release?.item;
    const left = chapter(draft),
      right = chapter(release);
    const differences: Difference[] = [];
    let operation: ComparisonRow['operation'];
    const saved = left && 'documentId' in left.target ? this.documents.rows.get(left.target.documentId) : undefined;
    if (!a) differences.push('missing');
    if (!b && this.state.publication) differences.push('added');
    if (a && b && (a.parentId !== b.parentId || a.position !== b.position)) differences.push('moved');
    if (a?.availability === 'available' && b?.availability === 'available' && a.title !== b.title)
      differences.push('renamed');
    if (
      a?.availability === 'unavailable' ||
      b?.availability === 'unavailable' ||
      (a && b && a.kind !== b.kind) ||
      (left && 'documentId' in left.target && !saved)
    )
      differences.push('unknown');
    if (left && !b && this.state.publication) operation = 'publish';
    if (
      left &&
      right &&
      (!sameHostedTarget(left.target, right.target) ||
        (left.selectedLanguage ?? null) !== (right.selectedLanguage ?? null))
    ) {
      differences.push('changed');
      if (sameHostedSource(left.target, right.target)) operation = 'replace';
    }
    if (left && saved && !sameHostedTarget(left.target, saved)) differences.push('privateEdit');
    return { id, draft, release, differences, saved, operation };
  }
}

type Language = { language: string; title: string; target: HostedTarget; isDefault: boolean };

export class TranslationComparison {
  readonly draft = stream<Language>();
  readonly release = stream<Language>();
  complete = false;

  matches(code: string) {
    const a = this.draft.rows.get(code),
      b = this.release.rows.get(code);
    return a && b && sameHostedTarget(a.target, b.target) && a.isDefault === b.isDefault && a.title === b.title;
  }

  async load(audit: ReleaseComparison, row: ComparisonRow, signal: AbortSignal) {
    const occurrenceId = row.id;
    const { catalogueId, headRevisionId, publicationId } = audit.state.owner;
    if (!publicationId) throw new Changed();
    const add = (list: Stream<Language>, page: { items: Language[]; nextCursor: string | null }) => {
      for (const item of page.items) {
        if (list.rows.has(item.language) || !hostedChapterFor(catalogueId, item.target)) throw new Changed();
        list.rows.set(item.language, item);
      }
      advance(list, page.nextCursor);
    };
    if (!this.draft.done) {
      const page = await admitted(
        (s) =>
          readHostedDraftLanguages({
            data: {
              catalogueId,
              occurrenceId,
              revisionId: headRevisionId,
              expectedViewer: audit.visit.viewer,
              locale: audit.locale,
              query: { cursor: this.draft.cursor },
            },
            signal: s,
          }),
        signal,
      );
      if (!('items' in page)) throw new Changed();
      add(this.draft, page);
    }
    if (!this.release.done) {
      await nextVisibleRead(signal);
      const page = await readWithin(
        (s) =>
          readPublicPointLanguages({
            data: { catalogueId, occurrenceId, releaseRevisionId: publicationId, cursor: this.release.cursor },
            signal: s,
          }),
        signal,
        20000,
      );
      signal.throwIfAborted();
      if (!page || page.sourceRevisionId !== audit.state.publication?.revision.sourceRevisionId) throw new Error();
      add(this.release, page);
    }
    await audit.verify(signal);
    this.complete = this.draft.done && this.release.done;
    if (!this.complete) return;
    if (
      this.draft.rows.size !== this.release.rows.size ||
      Array.from(this.draft.rows.keys()).some((code) => !this.matches(code))
    ) {
      if (!row.differences.includes('languages')) row.differences.push('languages');
      const left = chapter(row.draft),
        right = chapter(row.release);
      if (left && right && sameHostedSource(left.target, right.target)) row.operation = 'replace';
    }
  }
}
