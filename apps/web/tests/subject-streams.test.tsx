import { expect, test } from 'bun:test';
import { createElement } from 'react';
import {
  SubjectStreamDirectory,
  selectedStreamDocument,
  subjectStreamHref,
  type SubjectStreams,
} from '../src/features/pages/subject-streams';
import { renderSubject } from './helpers/subject-render';
import type { PageDocument } from '../src/features/pages/render';

const entries: SubjectStreams['entries'] = [
  { node: 'directors', property: 'schema:director', direction: 'forward' },
  { node: 'voice', property: 'wdt:P725', direction: 'forward' },
];
const document: PageDocument = {
  root: { props: {} },
  content: [
    {
      type: 'Stack',
      props: {
        id: 'roles',
        children: [
          { type: 'Heading', props: { id: 'heading', text: 'Credits', level: 2 } },
          {
            type: 'Credits',
            props: {
              id: 'directors',
              property: 'schema:director',
              direction: 'forward',
              title: { en: 'Directors', ja: '監督' },
              limit: 8,
              paged: true,
            },
          },
          {
            type: 'Credits',
            props: {
              id: 'voice',
              property: 'wdt:P725',
              direction: 'forward',
              title: { en: 'Voice actors', ja: '声優' },
              limit: 8,
              paged: true,
            },
          },
        ],
      },
    },
  ],
};

test('selecting a role retains population and return URLs and starts its first bounded window', () => {
  const href = subjectStreamHref(
    '/ja/subjects/work/title/credits?realm=r&via=%2Fja%2Fsearch%3Fq%3Dtest&node=directors&cursor=opaque&streamProperty=old&streamDirection=forward&history=old&focus=old',
    'voice',
  );
  const url = new URL(href, 'https://rezics.test');
  expect(url.pathname).toBe('/ja/subjects/work/title/credits');
  expect(url.searchParams.get('realm')).toBe('r');
  expect(url.searchParams.get('via')).toBe('/ja/search?q=test');
  expect(url.searchParams.get('node')).toBe('voice');
  for (const key of ['cursor', 'history', 'focus', 'streamProperty', 'streamDirection'])
    expect(url.searchParams.has(key)).toBe(false);
  expect(url.hash).toBe('#voice');
});

test('a selected native stream filters only rendering and leaves the immutable planning document intact', () => {
  const before = structuredClone(document);
  const selected = selectedStreamDocument(document, { entries, selected: 'voice' });
  const children = selected.content[0]!.props.children as PageDocument['content'];
  expect(children.map((node) => node.props.id)).toEqual(['heading', 'voice']);
  expect(document).toEqual(before);
  expect(selectedStreamDocument(document, undefined)).toBe(document);
  expect(selectedStreamDocument(document, { entries })).toBe(document);
});

test('the native role directory is localized, keyboard reachable and usable without JavaScript', async () => {
  const html = await renderSubject(
    createElement(SubjectStreamDirectory, { streams: { entries, selected: 'voice' }, document, locale: 'ja' }),
    '/ja/subjects/work/title/credits?node=voice&cursor=opaque&realm=r',
  );
  const links = [...html.matchAll(/<a\b([^>]*)>([^<]+)<\/a>/g)];
  expect(links.map(([, , label]) => label)).toEqual(['監督', '声優']);
  expect(links[0]![1]).not.toContain('aria-current');
  expect(links[1]![1]).toContain('aria-current="page"');
  for (const [index, [, attributes]] of links.entries()) {
    const node = entries[index]!.node;
    const href = attributes!.match(/href="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
    expect(href).toBe(`/ja/subjects/work/title/credits?node=${node}&realm=r#${node}`);
    expect(attributes).not.toContain('tabindex="-1"');
    // A 28px Mira control with a 1px border extends its pointer target 9px on each side.
    expect(attributes).toContain('min-h-7');
    expect(attributes).toContain('min-w-7');
    expect(attributes).toContain('hitbox-[9px]');
    expect(attributes).toContain('focus-visible:outline-2');
  }
});

test('a different relation group retires the exact source selection and preserves the opener', () => {
  const href = subjectStreamHref(
    '/en/subjects/work/title/relations?via=%2Fen%2Fsearch&node=cast&cursor=old&evidence=actor&evidenceKey=character&evidenceProperty=wdt%3AP725',
    'adaptations',
  );
  expect(href).toBe('/en/subjects/work/title/relations?via=%2Fen%2Fsearch&node=adaptations#adaptations');
});
