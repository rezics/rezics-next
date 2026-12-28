import type { RelatedBook } from './hosted-checkpoint-books-read';
import { hostedBookHref, hostedBookSearch } from '../../books/reader/address';
import { checkpointBody, type CheckpointView } from '../../books/reader/checkpoint-api';
import { readCurrentPlacement, type CurrentPlacement } from '../../books/reader/current-placement';
import { nativeBookPreference } from '../../books/reader/languages';
import type { HostedCatalogueApi, HostedFailure } from '../../books/reader/native-api';
import { bookPublicationFromNative, mapHostedBookNavigation } from '../../books/reader/native-mapper';
import { sameBookBody } from '../../books/reader/source';
import type { Locale } from '../../paraglide/runtime.js';
import { chapterMarkTarget } from './chapter-marks';

export type CheckpointUpdate =
  | HostedFailure
  | { state: 'stale' | 'language' }
  | {
      state: 'ready';
      follow?: { kind: 'book' | 'edition' | 'series'; edition?: string; title: string; language: string };
      chapter: { state: 'current' } | { state: 'same' | 'revised'; href: string; title: string };
      next:
        | { state: 'end'; books?: RelatedBook[] }
        | { state: 'unavailable' }
        | {
            state: 'available';
            title: string;
            href: string;
            change: 'appended' | 'different' | 'revised' | null;
            target: ReturnType<typeof chapterMarkTarget>;
          };
    };

/** Compare one still-disclosed save by stable occurrence. Never transfer a block offset to another release. */
export async function compareHostedCheckpoint(
  api: Pick<HostedCatalogueApi, 'metadata' | 'navigate' | 'catalogue'>,
  saved: CheckpointView,
  revision: string,
  locale: Locale,
): Promise<CheckpointUpdate> {
  if (saved.state !== 'saved' || saved.revision !== revision) return { state: 'stale' };
  if (saved.resume.availability !== 'available') return { state: 'denied' };
  const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage } = saved.address;
  const language = bodyLanguage ?? saved.resume.canonicalLanguage;
  const preference = language ? { language, preferredLanguages: [] } : undefined;
  const current = await readCurrentPlacement(api, {
    catalogueId,
    occurrenceId,
    includeNext: true,
    ...(preference ? { preference } : {}),
  });
  if (current.state !== 'ready') return current;
  const { address, next } = current;
  if (address.selection.bodyLanguage !== language) return { state: 'language' };
  const sameRelease = publicationRevisionId === address.publication.releaseRevisionId;
  const sameBody = sameBookBody(checkpointBody(saved.address), address.selection.body);
  if (sameRelease && !sameBody) return { state: 'changed' };
  const href = ({ address, parentOccurrenceId }: CurrentPlacement) =>
    hostedBookHref(address.publication.id, locale, {
      ...hostedBookSearch(address, { ...address, kind: 'contents', parentOccurrenceId, cursor: null }),
      subject: saved.subjectId,
      start: 'chapter',
    });
  const chapter = sameRelease
    ? { state: 'current' as const }
    : { state: sameBody ? ('same' as const) : ('revised' as const), href: href(current), title: current.title };
  if (next?.state !== 'available' || next.address.selection.bodyLanguage !== language) {
    return { state: 'ready', chapter, next: { state: next?.state === 'end' ? 'end' : 'unavailable' } };
  }

  let change: 'appended' | 'different' | 'revised' | null = null;
  if (!sameRelease) {
    // Only a disclosed end on the saved release proves that the new successor extends the book.
    const prior = await api.navigate(catalogueId, occurrenceId, {
      kind: 'publication',
      revisionId: publicationRevisionId,
      ...nativeBookPreference(preference),
      direction: 'next',
      limit: '1',
    });
    if (prior.state === 'ready') {
      const publication = bookPublicationFromNative(prior.value);
      if (publication?.id !== catalogueId || publication.releaseRevisionId !== publicationRevisionId)
        return { state: 'changed' };
      const before = mapHostedBookNavigation(prior.value, publication, occurrenceId, preference);
      if (before.state === 'end') change = 'appended';
      else if (before.state === 'available' && before.address.selection.bodyLanguage === language) {
        if (before.address.selection.occurrenceId !== next.address.selection.occurrenceId) change = 'different';
        else if (!sameBookBody(before.address.selection.body, next.address.selection.body)) change = 'revised';
      }
    }
  }
  return {
    state: 'ready',
    chapter,
    next: {
      state: 'available',
      title: next.title,
      href: href(next),
      change,
      target: chapterMarkTarget(next.address.selection),
    },
  };
}
