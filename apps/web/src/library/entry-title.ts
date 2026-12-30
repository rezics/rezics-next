import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import {
  albumType,
  gameTypes,
  isScreenType,
  musicReleaseType,
  recordingType,
} from '../features/catalogue/contract/media-types';
import { isMangaReaderType } from '../features/catalogue/manga-reader/types';
import { softwareApplicationType, softwareReleaseType } from '../features/catalogue/software-releases/model';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

/** Use only the current Subject's disclosed clues. A status belongs to this exact target. */
export function entryTargetScope(
  subject: { id: string; type: string; detail?: string | undefined },
  editionFacts?: readonly string[],
) {
  const edition = subject.type === 'bf:Instance';
  if (!edition && subject.type !== 'schema:Book') return;
  const facts = [subject.detail, ...(edition ? (editionFacts ?? []) : [])].filter(Boolean);
  const kind = edition ? m.library_entry_target_edition() : m.library_entry_target_work();
  return [kind, ...(facts.length ? new Set(facts) : [shortenIdentifier(subject.id)])].join(' · ');
}

export function viewingSubject(type: string) {
  return isScreenType(type) || type === 'rezics:AnimeRelease' || type === 'rezics:VideoWork';
}

/** The subject type chooses the wording. Its released Library profile owns the available states. */
export function libraryEntryTitle(type: string, locale: string): string {
  const options = { locale: locale as Locale };
  if (BOOK_CATALOGUE_TYPES.some((id) => id === type) || isMangaReaderType(type))
    return m.library_entry_management_reading({}, options);
  if (gameTypes.some((id) => id === type)) return m.library_entry_management_playing({}, options);
  if (viewingSubject(type)) return m.library_entry_management_watching({}, options);
  if (type === albumType || type === recordingType || type === musicReleaseType)
    return m.library_entry_management_listening({}, options);
  if (type === softwareApplicationType || type === softwareReleaseType)
    return m.library_entry_management_using({}, options);
  return m.library_entry_management_generic({}, options);
}
