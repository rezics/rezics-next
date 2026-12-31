import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { UI_LOCALES, platformRegistry, validateZoneStarter } from '@rezics/composition';
import { gameGenreFilter } from '@rezics/filter';
import { bundledRelease } from '../src/bundled.ts';

const homeTypes: Record<string, string[]> = {
  book: ['schema:Book'],
  recipe: ['schema:Recipe'],
  'visual-novel': ['schema:VideoGame'],
  game: ['schema:VideoGame'],
  anime: ['schema:Movie', 'schema:TVSeries'],
  manga: ['schema:ComicSeries'],
  character: ['wd:Q95074'],
  series: ['wd:Q7725310', 'schema:BookSeries'],
};

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function expectLocales(record: Record<string, string>) {
  expect(Object.keys(record).sort()).toEqual([...UI_LOCALES].sort());
  for (const locale of UI_LOCALES) {
    expect(record[locale]?.trim().length).toBeGreaterThan(0);
  }
}

type TypeListProps = { types?: unknown; filter?: unknown };

function typeLists(value: unknown, found: TypeListProps[] = []): TypeListProps[] {
  if (Array.isArray(value)) {
    for (const entry of value) typeLists(entry, found);
    return found;
  }
  if (value !== null && typeof value === 'object') {
    const node = value as { type?: unknown; props?: TypeListProps };
    if (node.type === 'TypeList' && node.props) found.push(node.props);
    for (const entry of Object.values(value)) typeLists(entry, found);
  }
  return found;
}

test('only the launch verticals contribute Context defaults', () => {
  expect(Object.keys(bundledRelease.contexts ?? {}).sort()).toEqual(Object.keys(homeTypes).sort());
});

const filterIds = new Set(Object.keys(bundledRelease.filters ?? {}));
for (const [group, types] of Object.entries(homeTypes)) {
  test(`${group} supplies a localized Zone starter with the released scope and home filter`, () => {
    const context = bundledRelease.contexts![group]!;
    expect(context.defaults).toEqual({});
    expectLocales(context.labels);
    const scope = [...filterIds].filter((id) => id.startsWith(`${group}/`)).sort();
    for (const id of scope) expectLocales(bundledRelease.filters![id]!.labels);
    const genre = group === 'visual-novel';
    const homeFilter = genre ? gameGenreFilter('all') : { type: { in: types } };
    expect(bundledRelease.filters![`${group}/all`]!.filter).toEqual(homeFilter);

    const starter = JSON.parse(read(`presentation/${group}/zone.json`)) as {
      labels: Record<string, string>;
      scope: string[];
      pages: { route: string; document: unknown }[];
    };
    expect(validateZoneStarter(platformRegistry, starter, { filters: filterIds })).toEqual([]);
    expectLocales(starter.labels);
    expect(starter.scope.toSorted()).toEqual(scope);
    const home = starter.pages.filter((page) => page.route === '');
    expect(home).toHaveLength(1);
    const lists = typeLists(home[0]!.document);
    expect(lists.map((list) => list.types)).toEqual([types]);
    if (genre) {
      expect(lists[0]!.filter).toEqual({ saved: 'visual-novel/all' });
      for (const key of ['releases', 'before-2000'] as const)
        expect(bundledRelease.filters![`visual-novel/${key}`]!.filter).toEqual(gameGenreFilter(key));
      const releases = starter.pages.find((page) => page.route === 'releases')!;
      expect(typeLists(releases.document)).toMatchObject([
        { types: ['wd:Q20631656'], filter: { saved: 'visual-novel/releases' } },
      ]);
    }
  });
}
