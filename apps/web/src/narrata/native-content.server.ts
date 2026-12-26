import { bodySearch, hostedBookHref } from '../books/reader/address';
import { nativeBookPreference, nativeBookSelection, type BookLanguagePreference } from '../books/reader/languages';
import {
  chapterTargetInBook,
  sameHostedTarget,
  type HostedCatalogueApi,
  type HostedMetadata,
} from '../books/reader/native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from '../books/reader/native-mapper';
import type { Locale } from '../paraglide/runtime';
import type { ChapterData, Edition, LanguagePage } from './contract';

export function nativeNarrataContent(
  api: HostedCatalogueApi,
  { catalogueId, release }: Edition,
  sourceRevision: string,
  locale: Locale,
) {
  const edition = { kind: 'publication', revisionId: release } as const;
  function matches(value: Omit<HostedMetadata, 'occurrence'>) {
    return (
      value.kind === 'publication' &&
      value.revisionId === release &&
      value.catalogueId === catalogueId &&
      value.sourceRevisionId === sourceRevision
    );
  }
  function admitted(value: HostedMetadata, occurrenceId: string) {
    const row = value.occurrence;
    return matches(value) &&
      row.occurrenceId === occurrenceId &&
      row.kind === 'chapter' &&
      row.availability === 'available' &&
      chapterTargetInBook(row.target, catalogueId)
      ? row
      : null;
  }
  return {
    async languages(occurrenceId: string, cursor?: string): Promise<LanguagePage | null> {
      const page = await api.languages?.(catalogueId, occurrenceId, { ...edition, ...(cursor && { cursor }) });
      if (
        page?.state !== 'ready' ||
        !matches(page.value) ||
        page.value.occurrenceId !== occurrenceId ||
        page.value.items.some((item) => !chapterTargetInBook(item.target, catalogueId))
      )
        return null;
      return { items: page.value.items.map((i) => i.language), nextCursor: page.value.nextCursor };
    },
    async chapter(occurrenceId: string, preference?: BookLanguagePreference): Promise<ChapterData | null> {
      const metadata = await api.metadata(catalogueId, occurrenceId, {
        ...edition,
        ...nativeBookPreference(preference),
      });
      const row = metadata.state === 'ready' && admitted(metadata.value, occurrenceId);
      if (!row || !api.body) return null;
      const address = bookSelectionFromNative(row, catalogueId);
      if (!address) return null;
      const body = await api.body(catalogueId, occurrenceId, { ...edition, ...nativeBookSelection(address) });
      if (body.state !== 'ready') return null;
      const resolved = admitted(body.value, occurrenceId);
      if (
        !resolved ||
        !sameHostedTarget(row.target, resolved.target) ||
        body.value.selectedLanguage !== (row.selectedLanguage ?? null)
      )
        return null;
      const document = await decodeHostedBookDocument(body.value, address);
      if (!document) return null;
      return {
        occurrenceId,
        title: row.title,
        language: body.value.selectedLanguage,
        document,
        href: hostedBookHref(catalogueId, locale, {
          view: 'chapter',
          release,
          occurrence: occurrenceId,
          ...(preference && {
            language: preference.language ?? 'automatic',
            ...(preference.preferredLanguages.length && { preferred: preference.preferredLanguages.join(',') }),
          }),
          bodyLanguage: row.selectedLanguage ?? undefined,
          ...bodySearch(address.body),
        }),
      };
    },
  };
}
