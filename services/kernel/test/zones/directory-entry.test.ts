import { expect, test } from 'bun:test';
import {
  platformRegistry,
  validateZoneConfiguration,
  type CompositionDocument,
  type CompositionNode,
} from '@rezics/composition';
import { Compile } from 'typebox/compile';
import book from '../../../../packages/definitions/presentation/book/zone.json';
import { ZoneDirectorySchema } from '../../src/zones/contract.ts';
import { projectZoneDirectoryEntry } from '../../src/zones/directory-entry.ts';
import { projectZonePages } from '../../src/zones/resource-projection.ts';
import type { ZoneHead } from '../../src/zones/resource-head.ts';

const text = (value: string): CompositionNode => ({ type: 'Text', props: { id: 'body', text: value } });
const section = (route: string, title: string | Record<string, string>, id = route): CompositionNode => ({
  type: 'Section',
  props: {
    id,
    title,
    moreRoute: route,
    children: [{ type: 'Text', props: { id: `${id}-body`, text: 'Body of the section' } }],
  },
});
const document = (...content: CompositionNode[]) => ({ root: { props: {} }, content });
const configuration: NonNullable<ZoneHead['configuration']> = {
  labels: { en: 'Reading room', 'zh-Hant': '讀書室' },
  primaryLanguage: 'en',
  introductions: { en: 'Close reading of short works.', 'zh-Hant': '短篇細讀。' },
  pages: [
    {
      id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
      route: '',
      document: document(
        text('Arbitrary body words never leave the document'),
        section('private-source', 'Source section'),
        section('withdrawn', 'Withdrawn section'),
        section('guide', { en: 'Field notes', 'zh-Hant': '筆記' }),
        section('guide', 'Duplicate section', 'duplicate'),
        section('room', 'Workshop'),
        section('index', 'Reading index'),
        section('shelf', 'Fourth eligible section'),
      ),
    },
    { id: '5421feb7-637f-4000-872f-8c3dfd552708', route: 'guide', document: document(text('A note')) },
    {
      id: '2363b4bd-46a7-4864-8eb2-6b8e5067aeaa',
      route: 'index',
      document: document(text('A guide to the collection')),
    },
    {
      id: '4ea5f9f0-5ed4-4f1a-84f3-6ad5e5dc3394',
      route: 'private-source',
      document: book.pages[0]!.document as CompositionDocument,
    },
    { id: 'e9bb2cda-0bf8-4ada-98a5-fc4d145bfacc', route: 'room', document: document(text('A workshop')) },
    { id: 'fcd4db45-afb8-45f5-8b57-0b8f2c2ba87e', route: 'shelf', document: document(text('A shelf introduction')) },
    {
      id: '76f4ff18-5bc5-4573-a75c-682aa6bb69da',
      route: 'withdrawn',
      document: document(text('A withdrawn resource')),
    },
  ],
  scope: book.scope,
};

const head = {
  id: '0193c900-0000-7000-8000-000000000001',
  revision: '1',
  state: 'active',
  visibility: 'public',
  configuration,
  withholding: {},
  mounts: [],
} as unknown as ZoneHead;

test('the closed directory card excludes withheld, dynamic, duplicate and excess sections', () => {
  const row = projectZoneDirectoryEntry({
    ...head,
    withholding: {
      '/introductions/en': {},
      '/pages/0/document/content/3/props/title/en': {},
      '/pages/6/document': {},
    },
  } as ZoneHead);
  expect(row).toEqual({
    id: head.id,
    labels: configuration.labels,
    primaryLanguage: 'en',
    introductions: { 'zh-Hant': '短篇細讀。' },
    sections: [
      { route: 'guide', title: { 'zh-Hant': '筆記' } },
      { route: 'room', title: 'Workshop' },
      { route: 'index', title: 'Reading index' },
    ],
  });
  expect(Compile(ZoneDirectorySchema()).Check({ zones: [row], next: null })).toBe(true);
  expect(validateZoneConfiguration(platformRegistry, configuration, { filters: new Set(book.scope) })).toEqual([]);
});

test('section links follow an alias to its primary route and a hidden alias leaves sibling paths open', () => {
  const updated = structuredClone(configuration);
  const guide = updated.pages[1]!;
  guide.route = 'guide/start';
  guide.aliases = ['guide', 'tips'];
  const row = { ...head, configuration: updated };
  expect(projectZoneDirectoryEntry(row)?.sections.some(({ route }) => route === 'guide/start')).toBe(true);
  const hidden = { ...row, withholding: { '/pages/1/aliases/0': {} } } as ZoneHead;
  expect(() => projectZonePages(hidden).page({ path: 'guide' })).toThrow();
  expect(projectZoneDirectoryEntry(hidden)?.sections.some(({ route }) => route === 'guide/start')).toBe(false);
  expect(projectZonePages(hidden).page({ path: 'tips' })).toEqual(projectZonePages(hidden).page({ id: guide.id }));
});

test('a missing section destination leaves Home and sibling pages readable', () => {
  const hidden = {
    ...head,
    withholding: {
      '/pages/0/document/content/3/props/children/0/props/text': {},
      '/pages/0/document/content/3/props/title': {},
      '/pages/0/document/content/2/props/moreRoute': {},
      '/pages/1/document/content/0/props/id': {},
    },
  } as ZoneHead;
  const projected = projectZonePages(hidden);
  const home = projected.page({ path: '' }).document;
  expect(home.content[3]!.props).toMatchObject({
    title: { en: '', 'zh-Hant': '' },
    children: [{ props: { text: '' } }],
  });
  expect(home.content[3]!.props).not.toHaveProperty('moreRoute');
  expect(home.content[2]!.props).not.toHaveProperty('moreRoute');
  expect(projected.shell().navigation).not.toContainEqual({ route: 'guide' });
  expect(() => projected.page({ id: configuration.pages[1]!.id })).toThrow();
  expect(projected.page({ path: 'room' }).document).toEqual(configuration.pages[4]!.document);
  expect(projectZoneDirectoryEntry(hidden)?.sections.map(({ route }) => route)).toEqual(['room', 'index', 'shelf']);
  expect(projectZonePages(head).page({ path: '' }).document).toEqual(configuration.pages[0]!.document);
});

test('old configurations and withheld introduction maps still yield usable card metadata', () => {
  const { introductions: _introductions, ...withoutIntroduction } = configuration;
  expect(projectZoneDirectoryEntry({ ...head, configuration: withoutIntroduction })).not.toHaveProperty('introductions');
  const hidden = projectZoneDirectoryEntry({ ...head, withholding: { '/introductions': {} } } as ZoneHead);
  expect(hidden).not.toHaveProperty('introductions');
  expect(projectZoneDirectoryEntry({ ...head, visibility: 'private' })).toBeUndefined();
  expect(projectZoneDirectoryEntry({ ...head, withholding: { '/pages/0/document': {} } } as ZoneHead)).toBeUndefined();
});
