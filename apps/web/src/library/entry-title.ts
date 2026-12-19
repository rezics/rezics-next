import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { albumType } from '../features/catalogue/album-profile';
import { gameTypes } from '../features/catalogue/game-profile';
import { isMangaType } from '../features/catalogue/manga-profile';
import { musicReleaseType } from '../features/catalogue/music-release-reader/model';
import { recordingType } from '../features/catalogue/recording-reader/model';
import { isScreenType } from '../features/catalogue/screen-profile';
import { softwareApplicationType, softwareReleaseType } from '../features/catalogue/software-releases/model';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

/** The subject type chooses the wording. Its released Library profile owns the available states. */
export function libraryEntryTitle(type: string, locale: string): string {
  const options = { locale: locale as Locale };
  if (BOOK_CATALOGUE_TYPES.some((id) => id === type) || isMangaType(type))
    return m.library_entry_management_reading({}, options);
  if (gameTypes.some((id) => id === type)) return m.library_entry_management_playing({}, options);
  if (isScreenType(type) || type === 'rezics:AnimeRelease') return m.library_entry_management_watching({}, options);
  if (type === albumType || type === recordingType || type === musicReleaseType)
    return m.library_entry_management_listening({}, options);
  if (type === softwareApplicationType || type === softwareReleaseType)
    return m.library_entry_management_using({}, options);
  return m.library_entry_management_generic({}, options);
}
