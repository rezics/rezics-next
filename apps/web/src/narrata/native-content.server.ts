import type { DocumentSnapshot } from '@rezics/document';
import { bodySearch, hostedBookHref } from '../books/reader/address';
import { nativeBookSelection } from '../books/reader/languages';
import {
  chapterTargetInBook,
  sameHostedTarget,
  type HostedCatalogueApi,
  type HostedMetadata,
} from '../books/reader/native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from '../books/reader/native-mapper';
import type { Locale } from '../paraglide/runtime';
import type { NarrataEdition, NarrataLanguage } from './book';

export type NativeNarrataContent =
  | { status: 'unavailable' }
  | { status: 'document'; revision: string; document: DocumentSnapshot }
  | { status: 'ok'; revision: string; payload: { text: string }; href?: string };

function admittedChapter(
  value: HostedMetadata,
  binding: NarrataEdition,
  occurrenceId: string,
  sourceRevision: string | null,
) {
  const row = value.occurrence;
  return value.kind === 'publication' &&
    value.revisionId === binding.release &&
    value.catalogueId === binding.catalogueId &&
    value.sourceRevisionId === sourceRevision &&
    row.occurrenceId === occurrenceId &&
    row.kind === 'chapter' &&
    row.availability === 'available' &&
    chapterTargetInBook(row.target, binding.catalogueId)
    ? row
    : null;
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
    return metadata.state === 'ready' ? admittedChapter(metadata.value, binding, occurrenceId, sourceRevision) : null;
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
      const address = bookSelectionFromNative(row, catalogueId);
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
            ...bodySearch(address.body),
          }),
        };
      }
      if (!api.body) return unavailable;
      const body = await api.body(catalogueId, occurrenceId, {
        kind: 'publication',
        revisionId: release,
        ...nativeBookSelection(address),
      });
      if (body.state !== 'ready') return unavailable;
      const resolved = admittedChapter(body.value, binding, occurrenceId, sourceRevision);
      if (!resolved || !sameHostedTarget(target, resolved.target)) return unavailable;
      const document = await decodeHostedBookDocument(body.value, address);
      return document ? { status: 'document', revision: target.revisionId, document } : unavailable;
    },
  };
}
