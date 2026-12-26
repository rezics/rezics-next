import { expect, test } from 'bun:test';
import platform from '../profiles/platform.json' with { type: 'json' };
import {
  planReads,
  platformRegistry,
  publicRelatedWorkStatement,
  rankRelatedWorks,
  resolveView,
  type PresentationProfile,
} from '../src/index.ts';

const book = { type: 'schema:Book', bases: ['schema:CreativeWork'] };
const subject = '0193b000-0000-7000-8000-000000000001';
const profile = platform as unknown as PresentationProfile;

test('a zero spoiler qualifier stays visible while missing and positive amounts stay gated', () => {
  function admitted(amount?: string) {
    const value = { type: 'value', content: { amount, unit: '1' } };
    return publicRelatedWorkStatement({
      rank: 'normal',
      qualifiers: [{ property: { id: 'rezics:spoilerLevel' }, value }],
    });
  }
  expect(admitted('+0')).toBe(true);
  expect(admitted('+1')).toBe(false);
  expect(admitted()).toBe(false);
});

test('a Book directory continuation cannot also execute or replace an assertion stream', () => {
  const overview = resolveView(profile, book, 'overview')!.document;
  const directory = resolveView(profile, book, 'relations')!.document;
  const preview = planReads(platformRegistry, overview, { subject });
  expect(preview.reads[preview.nodes['related-works']!]).toEqual({
    kind: 'relatedWorks',
    id: subject,
    limit: 12,
    preview: true,
  });
  expect(preview.nodes['side-stories']).toBeUndefined();
  expect(preview.nodes['out-side-stories']).toBeDefined();
  const continued = planReads(platformRegistry, directory, {
    subject,
    continuation: { node: 'related-works', cursor: 'next' },
  });
  expect(Object.values(continued.reads)).toEqual([
    { kind: 'relatedWorks', id: subject, limit: 12, preview: false, cursor: 'next' },
  ]);
  const assertion = planReads(platformRegistry, directory, { subject, stream: 'side-stories' });
  expect(Object.values(assertion.reads)).toEqual([
    { kind: 'links', id: subject, limit: 12, property: 'rezics:sideStoryOf' },
  ]);
  const other = resolveView(profile, { ...book, type: 'schema:Movie' }, 'overview')!.document;
  const film = planReads(platformRegistry, other, { subject });
  expect(film.nodes['side-stories']).toBeDefined();
  expect(film.nodes['related-works']).toBeUndefined();
});

test('collapse aliases and preserve every disclosed holder before reserving one spot per reason', () => {
  function row(id: string, property: string, holder: string, type = 'schema:Book', title: string | null = 'One title') {
    return {
      summary: { id, type, creativeWork: true, label: title === null ? null : { value: title } },
      reason: {
        property,
        holder,
        direction: holder === subject ? ('out' as const) : ('in' as const),
        statement: property + holder,
      },
    };
  }
  const ranked = rankRelatedWorks(
    subject,
    [
      row('a', 'rezics:bangumiRelatedTo', subject),
      row('a', 'rezics:sideStoryOf', 'before-merge'),
      row('b', 'rezics:sideStoryOf', 'b'),
      row('c', 'rezics:crossMediaCounterpart', 'c'),
      row('chapter', 'wdt:P155', 'chapter', 'schema:Chapter'),
      row('unlabelled', 'wdt:P155', 'unlabelled', 'schema:Book', null),
      row('blank', 'wdt:P155', 'blank', 'schema:Book', '  '),
      row('d', 'wdt:P155', 'd'),
      row('edition', 'rezics:sameSetting', subject, 'bf:Instance'),
      row('parent', 'rezics:sideStoryOf', subject),
    ],
    new Set(['parent']),
  );
  expect(ranked.map(({ target }) => target)).toEqual(['d', 'a', 'c', 'b']);
  expect(ranked[1]?.reason.holder).toBe('before-merge');
  expect(ranked[1]?.additional?.map((reason) => reason.holder)).toEqual([subject]);
});
