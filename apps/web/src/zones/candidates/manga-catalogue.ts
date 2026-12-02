import type { CompositionDocument, CompositionNode } from '@rezics/composition';
import { slug } from '@rezics/definitions/slug';
import { mangaCandidateSubjects, mangaOngoingCatalogueRoute, type MangaWork } from './manga-discovery';

const all = { route: 'catalogue', label: 'All manga' };
const byGenre = { route: 'catalogue/genres', label: 'By genre' };

type CatalogueLink = { route: string; label: string };

function category(route: string, label: string, includes: (work: MangaWork) => boolean) {
  return { route, label, works: mangaCandidateSubjects.filter(includes) };
}

const statuses = [
  category(mangaOngoingCatalogueRoute, 'Ongoing', (work) => work.state === 'ongoing'),
  category('catalogue/completed', 'Completed', (work) => work.state !== 'ongoing'),
  category('catalogue/one-shots', 'One-shots', (work) => work.state === 'one-shot'),
];

const genreLabels = [...new Set(mangaCandidateSubjects.map((work) => work.genre))].sort((left, right) =>
  left.localeCompare(right, 'en'),
);
const genres = genreLabels.map((genre) =>
  category(`${byGenre.route}/${slug(genre)}`, genre, (work) => work.genre === genre),
);
const categories = new Map([...statuses, ...genres].map((view) => [view.route, view]));

export const mangaCatalogueLinkedRoutes = [byGenre.route, ...categories.keys()];

function heading(text: string): CompositionNode {
  return { type: 'Heading', props: { id: 'title', level: 1, text } };
}

function browseLinks(zone: string, choices: readonly CatalogueLink[]): CompositionNode {
  return {
    type: 'LinkGrid',
    props: {
      id: 'manga-catalogue-links',
      links: choices.map(({ route, label }) => ({ label, href: `/zones/${encodeURIComponent(zone)}/${route}` })),
    },
  };
}

function cataloguePage(title: string, links?: CompositionNode): CompositionDocument {
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      heading('Manga catalogue'),
      ...(links ? [links] : []),
      {
        type: 'TypeList',
        props: { id: 'works', title, types: ['schema:ComicSeries'], sort: 'name', limit: 24 },
      },
    ],
  };
}

export function mangaCatalogueDocument(zone: string, route: string, browse: boolean): CompositionDocument | undefined {
  if (route === all.route)
    return cataloguePage(all.label, browse ? browseLinks(zone, [...statuses, byGenre]) : undefined);
  if (!browse) return;
  if (route === byGenre.route)
    return { root: { props: {} }, content: [heading('Manga by genre'), browseLinks(zone, genres)] };

  const selected = categories.get(route);
  if (selected) return cataloguePage(selected.label, browseLinks(zone, [all, byGenre]));
}

export function mangaCatalogueRows(route: string): readonly MangaWork[] | undefined {
  return categories.get(route)?.works;
}
