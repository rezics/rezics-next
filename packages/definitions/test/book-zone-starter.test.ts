import { expect, test } from 'bun:test';
import {
  PageContinuationError,
  planReads,
  platformRegistry,
  validateZoneStarter,
  walkStructuralContent,
} from '@rezics/composition';
import book from '../presentation/book/zone.json';
import { bundledRelease } from '../src/bundled.ts';

const page = (route: string) => book.pages.find((candidate) => candidate.route === route)!.document;

test('Books keeps its saved scopes, home preview and editable slots', () => {
  const filters = new Set(Object.keys(bundledRelease.filters ?? {}));
  expect(validateZoneStarter(platformRegistry, book, { filters })).toEqual([]);
  expect(book.scope).toEqual(['book/all', 'book/editions', 'book/before-2000']);
  for (const route of ['', 'editions']) {
    const nodes = [...walkStructuralContent(platformRegistry, page(route).content)];
    expect(nodes.filter(({ type }) => type === 'Slot').map(({ props }) => props.name)).toEqual([
      'hero',
      'entity',
      'aside',
      'footer',
    ]);
  }
  const home = planReads(platformRegistry, page(''), { subject: null });
  expect(home.reads[home.nodes.works!]).toEqual({
    kind: 'search',
    body: { filter: { type: { in: ['schema:Book'] } }, sort: 'name', limit: 6 },
  });
});

test.each([
  ['works', 'schema:Book', 'book/all', 'editions'],
  ['editions', 'bf:Instance', 'book/editions', 'works'],
])('%s continues only its own declared catalogue list', (route, type, scope, other) => {
  const document = page(route);
  const nodes = [...walkStructuralContent(platformRegistry, document.content)];
  expect(nodes.find(({ props }) => props.id === route)).toMatchObject({ type: 'TypeList', props: { paged: true } });
  const filter = { type: { in: [type] } };
  expect(bundledRelease.filters?.[scope]?.filter).toEqual(filter);
  const read = { kind: 'search' as const, body: { filter, sort: 'name' as const, limit: 12 } };
  const first = planReads(platformRegistry, document, { subject: null });
  expect(first.reads[first.nodes[route]!]).toEqual(read);
  const continuation = { node: route, cursor: 'next-page' };
  const next = planReads(platformRegistry, document, { subject: null, continuation });
  expect(next.reads[next.nodes[route]!]).toEqual({ ...read, cursor: continuation.cursor });
  expect(() =>
    planReads(platformRegistry, document, {
      subject: null,
      continuation: { ...continuation, node: other },
    }),
  ).toThrow(PageContinuationError);
});
