import { expect, test } from 'bun:test';
import { sameOpeningEstimate } from './estimate-comparison';
import { rememberOpeningEstimate, selectedOpeningEstimate, type OpeningEstimate } from './opening-estimate';

const source: OpeningEstimate = {
  catalogueId: 'catalogue',
  revisionId: 'opening',
  release: 'publication',
  sourceRevisionId: 'structure',
  title: 'Serial',
  locale: 'en',
  reader: 'editor',
  observedAt: 10,
  estimates: { chapterCount: 2, characterCount: 0 },
};

test('A fresh observation may advance the time, but cannot borrow a release or hide a change on the same release', () => {
  const { release, sourceRevisionId, estimates } = source;
  const observation = { sourceRevisionId, estimates, observedAt: 20 };
  expect(sameOpeningEstimate(source, { release, observation })).toBe(true);
  expect(sameOpeningEstimate(source, null)).toBe(false);
  expect(sameOpeningEstimate(source, { unavailable: true })).toBe(false);
  expect(sameOpeningEstimate(source, { release })).toBe(false);
  expect(sameOpeningEstimate(source, { release: 'replacement', observation })).toBe(false);
  expect(sameOpeningEstimate(source, { release, observation: { ...observation, sourceRevisionId: 'other' } })).toBe(
    false,
  );
  for (const changed of [{ chapterCount: 2 }, { ...estimates, chapterCount: 1 }, { ...estimates, wordCount: 0 }]) {
    expect(sameOpeningEstimate(source, { release, observation: { ...observation, estimates: changed } })).toBe(false);
  }
});

test('An opening comparison needs an explicit target, available figure and the same live browser visit', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const page = new EventTarget();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: page });
  try {
    const target = { id: 'edition', label: 'Serial', lang: 'en' };
    const edition = { ...target, countType: 'bf:Instance' as const };
    const property = 'rezics:characterCount';
    let active = true;
    let onChange = () => {};
    const lease = {
      reader: source.reader,
      generation: 1,
      current: () => active,
      subscribe: (notify: () => void) => {
        onChange = notify;
        return () => {
          onChange = () => {};
        };
      },
    };
    const read = (key: string) => selectedOpeningEstimate(key, target.id, property, source.reader, source.locale);
    expect(read('untrusted-link')).toBeUndefined();
    expect(rememberOpeningEstimate(source, target, property, lease)).toBeUndefined();
    expect(rememberOpeningEstimate(source, edition, 'schema:wordCount', lease)).toBeUndefined();
    const key = rememberOpeningEstimate(source, edition, property, lease)!;
    expect(read(key)?.amount).toBe(0);
    expect(selectedOpeningEstimate(key, 'work', property, source.reader, source.locale)).toBeUndefined();
    expect(
      selectedOpeningEstimate(key, target.id, 'rezics:chapterCount', source.reader, source.locale),
    ).toBeUndefined();
    expect(selectedOpeningEstimate(key, target.id, property, 'other', source.locale)).toBeUndefined();
    expect(selectedOpeningEstimate(key, target.id, property, source.reader, 'ja')).toBeUndefined();
    active = false;
    onChange();
    active = true;
    expect(read(key)).toBeUndefined();
    const next = rememberOpeningEstimate(source, edition, property, lease)!;
    page.dispatchEvent(new Event('pagehide'));
    expect(read(next)).toBeUndefined();
  } finally {
    page.dispatchEvent(new Event('pagehide'));
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
