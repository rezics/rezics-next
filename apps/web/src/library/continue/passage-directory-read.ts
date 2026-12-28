import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { comparisonKey, passageKey as target } from './comparison-key';
import { studyOffset } from './study-window';
import { studyPassage, type PassageSteps, type StudySection } from './study-passage';
import { passageAccess, resolvePassage } from '../../books/reader/passage-resolution';
import { createHostedCatalogueApi, hostedId } from '../../books/reader/native-api';
import { passageBookmarkName, type PassageBookmarkAddress } from '../../books/reader/passage-bookmarks';
import { hasKernelOrigin } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { matchesExpectedReader, prepareExpectedReader } from '../../session/expected-reader';
import { viewerCredential } from '../../session/request';

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const release = { catalogueId: hostedId, publicationRevisionId: hostedId };
const group = v.strictObject({
  ...release,
  rows: v.pipe(
    v.array(v.strictObject({ id: hostedId, name: passageBookmarkName })),
    v.minLength(1),
    v.maxLength(32),
    v.check((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
  ),
});
const page = v.strictObject({
  items: v.pipe(
    v.array(group),
    v.maxLength(4),
    v.check(
      (items) =>
        new Set(items.map((item) => item.catalogueId + '/' + item.publicationRevisionId)).size === items.length,
    ),
  ),
  nextCursor: v.nullable(cursor),
});
const requestSchema = v.strictObject({
  expectedReader: hostedId,
  expectedCredential: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  locale: v.picklist(locales),
  action: v.variant('kind', [
    v.strictObject({ kind: v.literal('list'), cursor: v.exactOptional(cursor) }),
    v.strictObject({ kind: v.literal('inspect'), target }),
    v.strictObject({ kind: v.literal('study'), target, start: v.exactOptional(studyOffset) }),
    v.strictObject({ kind: v.picklist(['open', 'compare']), target: comparisonKey }),
  ]),
});
export type PassageKey = v.InferOutput<typeof target>;
export type PassagePage = v.InferOutput<typeof page>;
export type PassageRead = v.InferOutput<typeof requestSchema>;
export type PassageResult =
  | { state: 'listed'; page: PassagePage }
  | { state: 'inspected'; address: PassageBookmarkAddress; title: string; book?: string; language?: string }
  | {
      state: 'answer';
      excerpt: string;
      section?: StudySection;
      steps?: PassageSteps;
      title: string;
      book?: string;
      language?: string;
    }
  | {
      state: 'open';
      address: PassageBookmarkAddress;
      position?: { title: string; book?: string; index: number; total: number; bookmark: string };
    }
  | { state: 'denied' | 'stale' | 'missing' | 'withheld' | 'unavailable' };

/** Neither a page nor a preview grants permission to jump. Resolve the ID afresh on every activation. */
export const readPassageDirectory = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(requestSchema, value))
  .handler(async ({ data }): Promise<PassageResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    const { signal } = request;
    try {
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
      if (!authorization) return { state: 'denied' };
      const current = () =>
        !signal.aborted && matchesExpectedReader(request, data) && viewerCredential(request) === authorization;
      if (!hasKernelOrigin()) return { state: 'unavailable' };
      const access = passageAccess(authorization, data.locale, signal);
      const { client, fetch } = access;
      const { action } = data;
      if (action.kind === 'list') {
        const result = await client.libraryPassageBookmarks.directory.get({
          query: action.cursor ? { cursor: action.cursor } : {},
          fetch,
        });
        if (!current() || result.status === 401 || result.status === 403) return { state: 'denied' };
        if (result.status === 409 || result.status === 400) return { state: 'stale' };
        if (result.status !== 200 || result.error) return { state: 'unavailable' };
        const parsed = v.safeParse(page, result.data);
        return parsed.success && parsed.output.nextCursor !== action.cursor
          ? { state: 'listed', page: parsed.output }
          : { state: 'unavailable' };
      }
      const { catalogueId, publicationRevisionId, id } = action.target;
      const admitted = await resolvePassage(action.target, id, access, current);
      if (admitted.state !== 'ready') return { state: admitted.state };
      const { row, publication: book, address } = admitted;
      if (action.kind === 'open' && !action.target.blockId) return { state: 'open', address };
      const api = createHostedCatalogueApi(client, authorization, signal);
      const publication = { kind: 'publication', revisionId: publicationRevisionId } as const;
      // The title describes today's opening, even when this chapter is from an earlier publication.
      const description = await api.catalogue(catalogueId, { ...publication, includeTitle: '1' });
      if (!current()) return { state: 'denied' };
      if (description.state !== 'ready' && description.state !== 'unavailable') return { state: 'withheld' };
      const snapshot = description.state === 'ready' ? description.value : undefined;
      if (
        snapshot &&
        (snapshot.catalogueId !== catalogueId ||
          snapshot.kind !== 'publication' ||
          snapshot.revisionId !== publicationRevisionId ||
          snapshot.sourceRevisionId !== book.structureRevisionId)
      )
        return { state: 'withheld' };
      const source = {
        title: row.title,
        ...(snapshot?.title && { book: snapshot.title }),
        ...(row.selectedLanguage && { language: row.selectedLanguage }),
      };
      if (action.kind === 'inspect') return { state: 'inspected', address, ...source };
      const preview = await studyPassage(
        api,
        admitted,
        action.kind === 'compare' || action.kind === 'open' ? action.target : undefined,
        action.kind === 'study' ? action.start : undefined,
      );
      if (!current()) return { state: 'denied' };
      if (!preview) return { state: 'withheld' };
      if (!preview.excerpt) return { state: 'stale' };
      if (action.kind === 'open') {
        const blockId = action.target.blockId;
        if (!blockId || !preview.steps) return { state: 'withheld' };
        const { index, total, bookmark } = preview.steps;
        return {
          state: 'open',
          position: { title: row.title, ...(source.book && { book: source.book }), index, total, bookmark },
          address: { ...address, documentPosition: { blockId, offset: 0 } },
        };
      }
      return { state: 'answer', ...preview, ...source };
    } catch {
      return { state: 'unavailable' };
    }
  });
