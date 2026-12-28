import type { CompositionDocument, CompositionNode } from '@rezics/composition';

export const mangaCandidateSubjectIds = {
  clockworkKites: '0193c100-0005-7000-8000-000000000001',
  moonlitPostcards: '0193c100-0005-7000-8000-000000000002',
} as const;

export const mangaCatalogueRoutes = {
  all: 'catalogue',
  ongoing: 'catalogue/ongoing',
  completed: 'catalogue/completed',
  oneShots: 'catalogue/one-shots',
  genres: 'catalogue/genres',
} as const;

export const mangaStatusLabels = {
  'one-shot': 'One-shot',
  ongoing: 'Ongoing',
  complete: 'Complete',
} as const;

type SerialState = keyof typeof mangaStatusLabels;

function manga(id: string, label: string, genre: string, chapters: number, state: SerialState) {
  return { id, label, type: 'schema:ComicSeries' as const, genre, chapters, state };
}

export const mangaCandidateSubjects = [
  manga(mangaCandidateSubjectIds.clockworkKites, 'Clockwork Kites', 'Adventure', 42, 'ongoing'),
  manga(mangaCandidateSubjectIds.moonlitPostcards, 'Moonlit Postcards', 'Drama', 1, 'one-shot'),
  manga('0193c100-0005-7000-8000-000000000003', 'Tea at Low Tide', 'Slice-of-life', 6, 'complete'),
  manga('0193c100-0005-7000-8000-000000000004', 'Station at the End of Rain', 'Mystery', 12, 'complete'),
  manga('0193c100-0005-7000-8000-000000000005', 'Paper Lantern Derby', 'Sports', 29, 'ongoing'),
  manga('0193c100-0005-7000-8000-000000000006', 'Under the Glass Orchard', 'Fantasy', 24, 'complete'),
  manga('0193c100-0005-7000-8000-000000000007', 'Sunday at the Dragon Clinic', 'Comedy', 35, 'ongoing'),
  manga('0193c100-0005-7000-8000-000000000008', 'The Brass Archivist', 'Mystery', 9, 'complete'),
  manga('0193c100-0005-7000-8000-000000000009', 'Mountain of Small Gods', 'Fantasy', 56, 'complete'),
];

export type MangaWork = (typeof mangaCandidateSubjects)[number];

function shelf(id: string, title: string, includes: (work: MangaWork) => boolean) {
  const works = mangaCandidateSubjects.filter(includes);
  const block: CompositionNode = {
    type: 'TypeList',
    props: { id, title, types: ['schema:ComicSeries'], sort: 'name', limit: works.length },
  };
  return { block, works };
}

// These shelves are curated for the local candidate fixture.
const shortReads = shelf('short-reads', 'Short reads', (work) => work.state !== 'ongoing' && work.chapters <= 12);
const fantasy = shelf('fantasy', 'Fantasy', (work) => work.genre === 'Fantasy');
const ongoing = shelf('ongoing', 'Ongoing series', (work) => work.state === 'ongoing');

export function mangaBrowseLinks(
  zone: string,
  choices: readonly { route: string; label: string }[],
  id = 'manga-catalogue-links',
): CompositionNode {
  return {
    type: 'LinkGrid',
    props: {
      id,
      links: choices.map(({ route, label }) => ({ label, href: `/zones/${encodeURIComponent(zone)}/${route}` })),
    },
  };
}

export function mangaDiscoveryHome(zone: string): CompositionDocument {
  const browse = mangaBrowseLinks(
    zone,
    [
      { label: 'One-shots', route: mangaCatalogueRoutes.oneShots },
      { label: 'Completed series', route: mangaCatalogueRoutes.completed },
      { label: 'Browse ongoing manga', route: mangaCatalogueRoutes.ongoing },
      { label: 'Browse by genre', route: mangaCatalogueRoutes.genres },
    ],
    'manga-browse-ongoing',
  );
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      {
        type: 'Stack',
        props: {
          id: 'manga-discovery',
          gap: 'lg',
          children: [
            { type: 'Heading', props: { id: 'title', level: 1, text: 'Discover manga' } },
            browse,
            shortReads.block,
            {
              type: 'Columns',
              props: {
                id: 'manga-shelves',
                split: 'end',
                start: [fantasy.block],
                end: [ongoing.block],
              },
            },
          ],
        },
      },
    ],
  };
}

const discoveryRows = new Map([shortReads, fantasy, ongoing].map(({ block, works }) => [block.props.id, works]));

export function mangaDiscoveryRows(node: string): readonly MangaWork[] {
  return discoveryRows.get(node) ?? [];
}
