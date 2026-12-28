import type { DocumentSnapshot } from '@rezics/document';
import type { Locale } from '../paraglide/runtime.js';
import type { StudioResult } from './contract';
import {
  hostedBookNative,
  hostedOutlineWindowNative,
  hostedPublicationPointNative,
  readHostedDraftBody,
  readHostedDraftLanguages,
} from './hosted-actions';
import { sameHostedTarget, type HostedOwnerViewer, type HostedTarget } from './hosted-contract';
import { outlineChapters, type DraftChapter, type OutlinePosition } from './outline-chapters';
import { manuscriptNative } from './manuscript-actions';
import type { ChoiceOutline } from './narrata-choice';

export class DraftIssue extends Error {
  constructor(readonly kind: 'missing' | 'retired' | 'unavailable' | 'invalid') {
    super(kind);
  }
}

export type { DraftChapter } from './outline-chapters';
export type DraftPage = { items: DraftChapter[]; nextCursor: string | null };
export type DraftSource = ReturnType<typeof createDraftSource>;

export type DraftBinding = {
  outline: ChoiceOutline;
  viewer: HostedOwnerViewer;
  current: () => boolean;
  locale: Locale;
};

/** The current release supplies only the optional entry. Every body is read by exact private placement. */
export function createDraftSource(
  { outline, viewer, current, locale }: DraftBinding,
  onPage?: (items: DraftChapter[]) => void,
) {
  const { catalogueId, revision: revisionId } = outline;
  const address = { catalogueId, revisionId, expectedViewer: viewer, locale };
  const native = 'native' in outline ? outline.native : hostedOutlineWindowNative;
  function check(signal: AbortSignal) {
    signal.throwIfAborted();
    if (!current()) throw new DraftIssue('retired');
  }

  async function request<T>(signal: AbortSignal, run: () => Promise<StudioResult<T>>) {
    check(signal);
    const result = await run().catch(() => null);
    check(signal);
    if (result?.ok) return result.value;
    if (result?.error.kind === 'denied') throw new DraftIssue('retired');
    if (result?.error.kind === 'invalid') throw new DraftIssue('invalid');
    throw new DraftIssue(result?.error.notFound ? 'missing' : 'unavailable');
  }

  async function publishedEntry(publicationId: string, signal: AbortSignal) {
    const publication = await request(signal, () =>
      hostedPublicationPointNative.readMetadata(
        { catalogueId, kind: 'publication', revisionId: publicationId },
        signal,
      ),
    );
    return publication.gamebookEntryId;
  }

  async function page(cursor: string | null, signal: AbortSignal, position?: OutlinePosition) {
    await request(signal, () => hostedBookNative.readOwn(viewer.accountId, catalogueId, signal, viewer));
    const revision = { kind: 'structure' as const, catalogueId, revisionId, sourceRevisionId: null };
    const result = await request(signal, () => native.readOutlineWindow({ revision, cursor }, signal));
    if (result.nextCursor && result.nextCursor === cursor) throw new DraftIssue('invalid');
    return outlineChapters(outline, result, position);
  }

  async function chapter(occurrenceId: string, language: string | null, signal: AbortSignal): Promise<DraftChapter> {
    const data = { ...address, occurrenceId, frozen: true as const, query: { language } };
    const result = await request(signal, () => readHostedDraftLanguages({ data, signal }));
    if (!('occurrence' in result)) throw new DraftIssue('invalid');
    const { title, target, selectedLanguage } = result.occurrence;
    return { occurrenceId, number: 0, path: '', title, target, language: selectedLanguage ?? null };
  }

  async function languages(
    { occurrenceId, number, path }: DraftChapter,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<DraftPage> {
    const data = { ...address, occurrenceId, frozen: true as const, query: { cursor } };
    const result = await request(signal, () => readHostedDraftLanguages({ data, signal }));
    if (!('items' in result)) throw new DraftIssue('invalid');
    return {
      items: result.items.map(({ title, target, language }) => ({
        occurrenceId,
        number,
        path,
        title,
        target,
        language,
      })),
      nextCursor: result.nextCursor,
    };
  }

  async function read(
    placement: DraftChapter,
    signal: AbortSignal,
    latest = false,
  ): Promise<{ body: DocumentSnapshot; target: HostedTarget }> {
    const { target, occurrenceId, language } = placement;
    if (latest && 'documentId' in target) {
      const row = await chapter(occurrenceId, language, signal);
      if (!sameHostedTarget(row.target, target)) throw new DraftIssue('missing');
      const { documentId } = target;
      const result = await request(signal, () =>
        manuscriptNative.readDocument({ expectedViewer: viewer, locale, catalogueId, documentId }, signal),
      );
      const { body, revisionId, sha256 } = result;
      return { body, target: { catalogueId, documentId, revisionId, sha256 } };
    }
    const data = { ...address, occurrenceId, language, target };
    const body = await request(signal, () => readHostedDraftBody({ data, signal }));
    return { body, target };
  }
  const observe = onPage && (({ items }: DraftPage) => onPage(items));
  return { page, chapter, languages, read, publishedEntry, observe };
}
