import type { DocumentSnapshot } from '@rezics/document';
import { hostedBookHref } from '../books/reader/address';
import type { HostedCatalogueApi, HostedMetadata } from '../books/reader/native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from '../books/reader/native-mapper';
import type { Locale } from '../paraglide/runtime';
import type { NarrataEdition, NarrataLanguage } from './book';

export type NativeNarrataContent =
  | { status: 'unavailable' }
  | { status: 'document'; revision: string; document: DocumentSnapshot }
  | { status: 'ok'; revision: string; payload: { text: string }; href?: string };

function matchingChapter(
  value: HostedMetadata,
  binding: NarrataEdition,
  occurrenceId: string,
  sourceRevision: string | null,
) {
  const row = value.occurrence;
  return (
    value.kind === 'publication' &&
    value.revisionId === binding.release &&
    value.catalogueId === binding.catalogueId &&
    value.sourceRevisionId === sourceRevision &&
    row.occurrenceId === occurrenceId &&
    row.kind === 'chapter' &&
    row.availability === 'available'
  );
}

export function nativeNarrataContent(
  api: HostedCatalogueApi,
  binding: NarrataEdition,
  sourceRevision: string | null,
  locale: Locale,
  language: NarrataLanguage,
) {
  const { catalogueId, release } = binding;
  const selection = { kind: 'publication', revisionId: release, language } as const;
  const chapters = new Map(Object.entries(binding.chapters));
  const labels = new Map(Object.entries(binding.labels));
  const unavailable = { status: 'unavailable' } as const;

  async function readChapter(key: string) {
    const occurrenceId = chapters.get(key);
    if (!occurrenceId) return null;
    const metadata = await api.metadata(catalogueId, occurrenceId, selection);
    if (metadata.state !== 'ready' || !matchingChapter(metadata.value, binding, occurrenceId, sourceRevision))
      return null;
    const row = metadata.value.occurrence;
    return row.kind === 'chapter' && row.availability === 'available' ? row : null;
  }

  return {
    async allChaptersAvailable() {
      const rows = await Promise.all([...chapters.keys()].map(readChapter));
      return rows.length > 0 && rows.every((row) => row !== null);
    },
    async item(kind: 'body' | 'label', key: string): Promise<NativeNarrataContent> {
      if (kind === 'label' && !key.startsWith('chapter.')) {
        const text = labels.get(key)?.[language];
        return text ? { status: 'ok', revision: release, payload: { text } } : unavailable;
      }
      const row = await readChapter(kind === 'body' ? key : key.slice('chapter.'.length));
      if (!row) return unavailable;
      const address = bookSelectionFromNative(row);
      if (!address) return unavailable;
      const { occurrenceId, target, selectedLanguage } = row;
      if (kind === 'label') {
        return {
          status: 'ok',
          revision: target.revisionId,
          payload: { text: row.title },
          href: hostedBookHref(catalogueId, locale, {
            view: 'chapter',
            release,
            occurrence: occurrenceId,
            language,
            bodyLanguage: selectedLanguage ?? undefined,
            bodyPost: target.postId,
            bodyRevision: target.revisionId,
            bodySha256: target.sha256,
          }),
        };
      }
      if (!api.body) return unavailable;
      const body = await api.body(catalogueId, occurrenceId, {
        ...selection,
        ...(selectedLanguage ? { language: selectedLanguage } : {}),
        targetPostId: target.postId,
        targetRevisionId: target.revisionId,
        targetSha256: target.sha256,
      });
      if (body.state !== 'ready' || !matchingChapter(body.value, binding, occurrenceId, sourceRevision))
        return unavailable;
      const document = await decodeHostedBookDocument(body.value, address);
      return document ? { status: 'document', revision: target.revisionId, document } : unavailable;
    },
  };
}
