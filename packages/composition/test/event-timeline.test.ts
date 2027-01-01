// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  ListSelectionError,
  PROFILE_FORMAT,
  planReads,
  platformRegistry,
  selectListPage,
  validateComposition,
  validateProfile,
  validateZoneConfiguration,
  type CompositionDocument,
  type EventTimelineProps,
} from '../src/index.ts';

const work = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
const actor = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e12';
const props: EventTimelineProps = {
  id: 'events',
  source: 'scope',
  limit: 10,
  scope: { axis: 'story', work, maxThrough: 4, relations: [{ property: 'wdt:P710', in: [actor] }] },
};
function page(overrides: Partial<EventTimelineProps> = {}): CompositionDocument {
  return {
    root: { props: {} },
    content: [
      {
        type: 'Section',
        props: {
          id: 'intro',
          title: 'In the story',
          children: [{ type: 'EventTimeline', props: { ...props, ...overrides } }],
        },
      },
    ],
  };
}

test('a nested timeline requires its own Zone source even when another source is available', () => {
  const admit = (source: EventTimelineProps['source'], scope: string[], mountCount: number) =>
    validateZoneConfiguration(
      platformRegistry,
      {
        labels: { en: 'Series' },
        primaryLanguage: 'en',
        scope,
        pages: [{ id: '26f1587b-31c5-4736-b0be-be89f8ab7e05', route: '', document: page({ source }) }],
      },
      { filters: new Set(['event/all']), mountCount },
    );
  expect(admit('scope', [], 1)).toContainEqual({ pointer: '/scope', code: 'invalid' });
  expect(admit('scope', ['event/all'], 1)).toEqual([]);
  for (const count of [0, 2])
    expect(admit('collection', ['event/all'], count)).toContainEqual({ pointer: '/pages/0/document', code: 'invalid' });
  expect(admit('collection', [], 1)).toEqual([]);
  expect(
    validateProfile(platformRegistry, { format: PROFILE_FORMAT, generic: page(), bases: [], types: [], routes: [] }),
  ).toContainEqual({ pointer: '/generic', code: 'invalid' });
});

test('a route owns one timeline cursor and keeps fixed work, disclosure ceiling and required relations', () => {
  const document = page();
  const selection = { events: { through: 4, relations: [{ property: 'rezics:eventWork', in: [work] }] } };
  const selected = selectListPage(document, selection);
  const plan = planReads(platformRegistry, selected, { subject: null });
  expect(plan.reads[plan.nodes.events!]).toEqual({
    kind: 'eventTimeline',
    source: 'scope',
    limit: 10,
    scope: props.scope,
  });
  expect(selected).toEqual(page());
  for (const invalid of [
    { events: { through: 5 } },
    { events: { work: actor } },
    { events: { range: { gte: '1800' } } },
    { events: {}, tabs: {} },
  ])
    expect(() => selectListPage(document, invalid)).toThrow(ListSelectionError);
  document.content.push({ type: 'EventTimeline', props: { ...props, id: 'other' } });
  expect(validateComposition(platformRegistry, document)).toContainEqual({ pointer: '/content', code: 'limit' });
});
