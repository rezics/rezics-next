import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import type { DownloadedChapter } from './download-selection';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { bodySearch, hostedBookHref } from './address';
import { hostedByline, hostedId, hostedTargetSchema } from './native-api';
import {
  bookPublicationFromNative,
  bookSelectionFromNative,
  decodeHostedBookDocument,
  nativeBookRequestWithinBounds,
} from './native-mapper';
import {
  bookPageMatches,
  sameBookAddress,
  type BookChapterAddress,
  type BookChapterPage,
  type BookSourceObservation,
  type HostedBookSource,
} from './source';

const digest = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const language = v.pipe(
  v.string(),
  v.check((value) => canonicalLanguageKey(value) === value),
);
const optionalLanguage = v.exactOptional(v.nullable(language));
const manifestSchema = v.strictObject({
  version: v.literal(1),
  permission: v.literal('retain-offline'),
  locale: v.picklist(locales),
  publicationTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
  resolution: v.strictObject({
    kind: v.literal('publication'),
    catalogueId: hostedId,
    revisionId: hostedId,
    sourceRevisionId: hostedId,
    selectedLanguage: optionalLanguage,
    occurrence: v.strictObject({
      kind: v.literal('chapter'),
      availability: v.literal('available'),
      occurrenceId: hostedId,
      parentId: v.nullable(hostedId),
      position: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
      title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
      selectedLanguage: optionalLanguage,
      target: hostedTargetSchema,
    }),
    document: v.strictObject({
      encoding: v.literal('base64'),
      canonicalBytes: v.pipe(v.string(), v.minLength(1), v.maxLength(Math.ceil(2_097_152 / 3) * 4)),
      sha256: digest,
      authorId: hostedId,
      byline: v.exactOptional(hostedByline),
      licence: v.literal('CC0-1.0'),
    }),
  }),
});

/** An exact, text-only download issued with explicit Content permission for local retention. */
export type OfflineHostedBookManifest = v.InferOutput<typeof manifestSchema>;

export type OfflineHostedBook = Readonly<{
  address: BookChapterAddress;
  locale: Locale;
  source: HostedBookSource;
  download: Readonly<DownloadedChapter>;
  retire: () => void;
}>;

export function offlineBookHref(address: BookChapterAddress, locale: Locale): string {
  const { publication, selection } = address;
  return hostedBookHref(publication.id, locale, {
    view: 'chapter',
    release: publication.releaseRevisionId,
    occurrence: selection.occurrenceId,
    ...bodySearch(selection.body),
    ...(selection.bodyLanguage ? { bodyLanguage: selection.bodyLanguage } : {}),
  });
}

/**
 * The native download owner supplies the authorized record. This adapter checks its wire and document
 * and supplies one chapter to the shared reader. It never obtains a grant from the live reading path.
 */
export async function createOfflineHostedBookSource(value: unknown): Promise<OfflineHostedBook | null> {
  const parsed = v.safeParse(manifestSchema, value, { abortEarly: true, abortPipeEarly: true });
  if (!parsed.success) return null;
  const { locale, publicationTitle, resolution } = parsed.output;
  const publication = bookPublicationFromNative(resolution);
  const selection = bookSelectionFromNative(resolution.occurrence, resolution.catalogueId);
  if (!publication || !selection) return null;
  const document = await decodeHostedBookDocument(resolution, selection);
  if (document?.profile !== 'text') return null;

  Object.freeze(publication);
  Object.freeze(selection.body);
  Object.freeze(selection);
  const address: BookChapterAddress = Object.freeze({ kind: 'chapter', publication, selection });
  let chapter: BookChapterPage | null = {
    kind: 'chapter',
    address,
    publicationTitle,
    title: resolution.occurrence.title,
    ...(resolution.document.byline ? { byline: resolution.document.byline } : {}),
    currentStructureRevisionId: publication.structureRevisionId,
    ancestors: [],
    contents: { kind: 'contents', publication, selection, parentOccurrenceId: null, cursor: null },
    direction: 'auto',
    language: selection.bodyLanguage ?? null,
    body: { document },
    previous: { state: 'unavailable' },
    next: { state: 'unavailable' },
  };
  let observation: BookSourceObservation = { state: 'current' };
  const listeners = new Set<() => void>();
  const source: HostedBookSource = {
    getSnapshot: () => observation,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async read(request, signal) {
      if (signal.aborted || !chapter || !nativeBookRequestWithinBounds(request)) return { state: 'unavailable' };
      if (request.locale !== locale || !sameBookAddress(request.address, address) || !bookPageMatches(request, chapter))
        return { state: 'not-found' };
      return { state: 'ready', page: chapter };
    },
  };
  return {
    address,
    locale,
    source,
    download: { href: offlineBookHref(address, locale), publicationTitle, chapterTitle: resolution.occurrence.title },
    retire() {
      if (chapter === null) return;
      chapter = null;
      observation = { state: 'unavailable' };
      for (const listener of [...listeners]) listener();
      listeners.clear();
    },
  };
}
