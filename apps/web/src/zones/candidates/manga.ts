import type { CompositionDocument, ZoneConfiguration } from '@rezics/composition';
import mangaStarter from '@rezics/definitions/presentation/manga/zone.json';
import type { ZonePublic } from '../appearance';
import { mangaCatalogueDocument } from './manga-catalogue';
import { mangaDiscoveryHome } from './manga-discovery';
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

const previewCopy =
  'Fictional examples for a gated development preview. No adopted official Manga site or public dynamic release is claimed.';
const volumesCopy = 'This is a static guide route; it does not list individual volumes or read Manga source data.';

function appendIntroCopy(document: CompositionDocument, copy: string): CompositionDocument {
  const authored = copyStarterIntro(document, 'Manga');
  authored.intro.props['text'] = `${authored.intro.props['text']} ${copy}`;
  return authored.document;
}

export const mangaCandidateConfiguration: ZoneConfiguration = {
  ...starter,
  pages: starter.pages.map((page) => {
    const copy = page.route === '' ? previewCopy : page.route === 'volumes' ? volumesCopy : undefined;
    return copy ? { ...page, document: appendIntroCopy(page.document, copy) } : page;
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
    navigation: [{ route: '' }, { route: 'catalogue' }, { route: 'volumes' }],
  };
}

export function mangaCandidateDocument(
  route: string,
  state: keyof typeof mangaCandidateIds,
): CompositionDocument | undefined {
  if (route === '' && state === 'preview') return mangaDiscoveryHome(mangaCandidateIds.preview);
  return (
    mangaCatalogueDocument(mangaCandidateIds[state], route, state === 'preview') ??
    mangaCandidateConfiguration.pages.find((page) => page.route === route)?.document
  );
}
