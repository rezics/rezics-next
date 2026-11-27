import { expect, test } from 'bun:test';
import {
  planReads,
  platformRegistry,
  validateComposition,
  walkStructuralContent,
  type CompositionDocument,
} from '@rezics/composition';
import {
  editions,
  readStaticEdition,
  zoneEditionDirectoryPath,
  zoneEditionPath,
} from '../src/kernel/fake/zone-static-editions';

test('the directory, each field study and its note are valid source-free documents with reachable static links', () => {
  const directory = zoneEditionDirectoryPath.split('/').at(-1)!;
  const sites = Object.entries(editions);
  expect(sites).toHaveLength(8);
  const destinations = new Set([
    zoneEditionDirectoryPath,
    ...sites.flatMap(([, edition]) => ['/zones/' + edition.id, '/zones/' + edition.id + '/guide']),
  ]);
  const visited = new Set<string>();
  for (const path of destinations) {
    const [, , id, route = ''] = path.split('/');
    const result = readStaticEdition(id!, route);
    if (!result) throw new Error('Missing ' + path);
    expect(result.template).toEqual({ scope: 'route', key: route });
    const doc = result.document as CompositionDocument;
    expect(validateComposition(platformRegistry, doc)).toEqual([]);
    expect(planReads(platformRegistry, doc, { subject: null }).reads).toEqual({});
    expect(result.reads).toEqual({});
    const title = [...walkStructuralContent(platformRegistry, doc.content)].filter(
      (node) => node.type === 'Heading' && node.props.level === 1,
    );
    expect(title).toHaveLength(1);
    for (const node of walkStructuralContent(platformRegistry, doc.content)) {
      if (node.type !== 'LinkGrid') continue;
      for (const link of node.props.links as { href: string }[]) {
        expect(destinations.has(link.href)).toBe(true);
        if (id === directory) visited.add(link.href);
      }
    }
  }
  expect(visited).toEqual(new Set(Object.keys(editions).map((key) => zoneEditionPath(key as keyof typeof editions))));
  expect(readStaticEdition(directory, 'unconfigured')).toBeNull();
  expect(readStaticEdition(editions.book.id, 'unconfigured')).toBeNull();
  expect(readStaticEdition('unrelated', '')).toBeUndefined();
});
