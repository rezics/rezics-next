import { m } from '../../paraglide/messages.js';
import type { MangaRead } from './manga-profile';

export type MangaReady = Extract<MangaRead, { ok: true }>;

export function mangaGroupLabels(locale: string) {
  const o = { locale: locale as never };
  return {
    membership: m.manga_membership({}, o),
    creators: m.manga_creators({}, o),
    publication: m.manga_publication({}, o),
    classification: m.manga_classification({}, o),
    writing: m.authored_title({}, o),
  };
}
