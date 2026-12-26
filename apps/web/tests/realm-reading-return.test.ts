import { expect, test } from 'bun:test';
import { realmCataloguePageSearch } from '../src/community/realm-catalogue-entry';
import { realmVisit } from '../src/community/realm-community/views';
import {
  compareWorksHref,
  realmReadingReturn,
  realmReadingSelection,
  realmShelfReturn,
  subjectShelfReturn,
} from '../src/community/realm-reading-return';

const realm = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const subject = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const shelves = [
  ['characters', 'realm-characters-heading', 'character', 'categories'],
  ['works', 'realm-works-heading', 'work', 'categories'],
  ['concepts', 'realm-concepts-heading', 'concept', 'categories'],
  ['publications', 'realm-published-heading', 'publication', 'publications'],
] as const;

test('both Realm routes distinguish the category directory, a selected shelf and the supplied row', () => {
  for (const path of [`/fr/realms/${realm}`, '/fr/realms/by-address/reading']) {
    expect(realmVisit(`${path}?view=categories`)).toEqual({ path, view: 'categories', sourceHref: path });
    expect(realmReadingSelection(path)).toEqual({});
    for (const [node, heading, row, view] of shelves) {
      const cursor = 'next/+window=';
      expect(realmCataloguePageSearch({ node, cursor })).toEqual({ node, cursor });
      expect(realmVisit(`${path}?node=${node}`).view).toBe(view);
      expect(realmReadingSelection(`${path}?node=${node}`)).toEqual({ node });
      const start = `${path}?node=${node}#${heading}`;
      expect(realmShelfReturn({ href: path, locale: 'fr', node })).toBe(start);
      for (const href of [start, `${path}#${heading}`]) {
        expect(realmVisit(href)).toEqual({ path, view, sourceHref: href });
        expect(realmReadingSelection(href)).toEqual({ node, focus: heading });
      }
      const focus = `realm-${row}-${subject}`;
      const href = realmShelfReturn({ href: start, locale: 'fr', node, cursor, id: subject });
      expect(href).toBe(`${path}?node=${node}&cursor=next%2F%2Bwindow%3D#${focus}`);
      expect(realmReadingSelection(href)).toEqual({ node, cursor, focus });
      expect(realmReadingReturn(href, 'en')).toBeUndefined();
    }
  }
});

test('comparing a work preserves one independent window per Realm and only for that work', () => {
  const other = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
  const focus = `realm-work-${subject}`;
  const from = `/fr/realms/by-address/east?node=works&cursor=next%2F%2Bwindow%3D#${focus}`;
  const first = subjectShelfReturn(from, 'fr', subject, realm, 'east')!;
  expect(first).toBe(from.replace('by-address/east', realm));
  expect(subjectShelfReturn(from, 'fr', subject, realm)).toBeUndefined();
  expect(subjectShelfReturn(from, 'fr', subject, realm, 'west')).toBeUndefined();
  expect(subjectShelfReturn(first, 'fr', subject, other)).toBeUndefined();
  const next = compareWorksHref(first, 'fr', subject, other)!;
  expect(realmReadingSelection(next)).toEqual({ node: 'works', focus, compare: first });
  const supplying = { href: next, locale: 'fr', node: 'works' as const, cursor: 'west-window' };
  const second = realmShelfReturn({ ...supplying, id: subject });
  expect(realmReadingSelection(second)).toEqual({ node: 'works', focus, cursor: 'west-window', compare: first });
  expect(compareWorksHref(second, 'fr', subject, realm)).toBeUndefined();
  expect(realmReadingSelection(realmShelfReturn({ ...supplying, id: other })).compare).toBeUndefined();
  expect(realmReadingReturn(next.replace('#' + focus, '#realm-work-' + other))).toBeUndefined();
  expect(realmReadingReturn(next.replace('/fr/', '/en/'))).toBeUndefined();
  expect(realmReadingReturn(next.replace('%3Fnode', '%3Ftoken%3Dprivate%26node'))).toBeUndefined();
});

test('rows require their own shelf and cannot move focus or a continuation across categories', () => {
  const path = `/en/realms/${realm}`;
  for (const [node, heading, row] of shelves) {
    for (const [other] of shelves) {
      if (other === node) continue;
      for (const focus of [heading, `realm-${row}-${subject}`]) {
        const href = `${path}?node=${other}&cursor=next#${focus}`;
        expect(realmReadingReturn(href)).toBeUndefined();
        expect(realmReadingSelection(href)).toEqual({});
        expect(realmVisit(href).view).toBe('home');
      }
    }
    expect(realmReadingReturn(`${path}#realm-${row}-${subject}`)).toBeUndefined();
    expect(realmReadingReturn(`${path}?node=${node}#realm-${row}-invalid`)).toBeUndefined();
  }
  for (const suffix of [
    '?node=Works',
    '?node=work',
    '?node=constructor',
    '?node=works&node=concepts',
    '?node=concepts&cursor=a&cursor=b',
    '?node=works&cursor=%00',
    '?cursor=next#realm-works-heading',
    '?node=concepts&token=private',
    '?node=works#realm-reading-schedule',
  ])
    expect(realmReadingReturn(path + suffix)).toBeUndefined();

  const meeting = `realm-reading-schedule-${subject}`;
  const schedule = `${path}#${meeting}`;
  expect(realmVisit(schedule).view).toBe('about');
  expect(realmReadingSelection(schedule)).toEqual({ focus: meeting });
});
