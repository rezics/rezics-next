import type { CompositionDocument, ZoneConfiguration } from '@rezics/composition';
import mangaStarter from '@rezics/definitions/presentation/manga/zone.json';
import type { ZonePublic } from '../../../zones/appearance';
import { mangaCatalogueDocument, mangaCatalogueLinkedRoutes } from './manga-catalogue';
import { mangaBrowseLinks, mangaCatalogueRoutes, mangaDiscoveryHome } from './manga-discovery';
import { copyStarterIntro } from './starter-document';

export { mangaCandidateSubjectIds, mangaCandidateSubjects } from './manga-discovery';

/** Choice: Manga stays a synthetic, gated/deferred preview until Web and Semantic approve an official instance mapping. */
const starter = mangaStarter as unknown as ZoneConfiguration;

export const mangaCandidateIds = {
  preview: '0193c000-0005-7000-8000-000000000000',
  empty: '0193c000-0005-7000-8000-000000000001',
  sparse: '0193c000-0005-7000-8000-000000000002',
  closed: '0193c000-0005-7000-8000-000000000003',
  unavailable: '0193c000-0005-7000-8000-000000000004',
  concealed: '0193c000-0005-7000-8000-000000000005',
} as const;

const homeCopy = 'Browse manga by title and compare chapter counts.';
const volumesCopy =
  'A volume collects chapters of a series. Editions can group chapters differently, so check where the next volume starts. For a story you can finish in one sitting, try a one-shot.';

function withIntro(document: CompositionDocument, copy: string): CompositionDocument {
  const authored = copyStarterIntro(document, 'Manga');
  authored.intro.props['text'] = copy;
  return authored.document;
}

export const mangaCandidateConfiguration: ZoneConfiguration = {
  ...starter,
  pages: starter.pages.map((page) => {
    const copy = page.route === '' ? homeCopy : page.route === 'volumes' ? volumesCopy : undefined;
    return copy ? { ...page, document: withIntro(page.document, copy) } : page;
  }),
};

export function mangaCandidateShell(id: string): ZonePublic {
  return {
    id,
    revision: '1',
    labels: mangaCandidateConfiguration.labels,
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: {},
    navigation: [
      { route: '' },
      { route: mangaCatalogueRoutes.all },
      ...(id === mangaCandidateIds.preview ? mangaCatalogueLinkedRoutes.map((route) => ({ route })) : []),
      { route: 'volumes' },
    ],
  };
}

export function mangaCandidateDocument(
  route: string,
  state: keyof typeof mangaCandidateIds,
): CompositionDocument | undefined {
  if (route === '' && state === 'preview') return mangaDiscoveryHome(mangaCandidateIds.preview);
  const page = mangaCandidateConfiguration.pages.find((page) => page.route === route);
  if (page && route === 'volumes' && state === 'preview') {
    const guide = copyStarterIntro(page.document, 'Manga');
    const links = mangaBrowseLinks(mangaCandidateIds.preview, [
      { label: 'One-shots', route: mangaCatalogueRoutes.oneShots },
      { label: 'Completed series', route: mangaCatalogueRoutes.completed },
    ]);
    guide.siblings.splice(guide.siblings.indexOf(guide.intro) + 1, 0, links);
    return guide.document;
  }
  return mangaCatalogueDocument(mangaCandidateIds[state], route, state === 'preview') ?? page?.document;
}
