import { describe, expect, test } from 'bun:test';
import { deLocalizeUrl, locales, localizeUrl } from '../src/paraglide/runtime.js';
import { saveLink } from '../src/library/save-link';
import { subjectSlotReturnTo } from '../src/library/subject-slot-return-context';
import { subjectHref } from '../src/subject/subject-href';
import recording from '../src/kernel/recorded/subject.json';
import realmRecording from '../src/kernel/recorded/realm.json';

const subject = { id: recording.subject.id, label: recording.subject.labels.en, type: recording.subject.type };
const realm = realmRecording.realm.realmId;
const canonical = subjectHref(subject, 'en').href;

describe('Library sign-in returns only to the validated local Subject reader', () => {
  test('only the current subject reader is eligible; absent, unrelated and invalid locations use the canonical subject', () => {
    for (const current of [
      undefined,
      '',
      '/',
      '/en/search?q=book',
      '/en/settings',
      '/en/subjects/other/book',
      `${canonical}/edit`,
      `${canonical}/overview`,
    ]) {
      expect(subjectSlotReturnTo(current, subject, 'en')).toBe(canonical);
    }
    const collections = `${canonical}?realm=${realm}&slot=collections`;
    expect(subjectSlotReturnTo(collections, subject, 'en')).toBe(collections);
    const selectedTitle = `/en/subjects/${subject.id}/current-realm-title?realm=${realm}`;
    expect(subjectSlotReturnTo(selectedTitle, subject, 'en')).toBe(selectedTitle);
    const edition = { ...subject, id: '00000000-0000-8000-8000-000000000010' };
    const editionView = `/en/subjects/${edition.id}/selected-edition/contents?realm=${realm}`;
    expect(subjectSlotReturnTo(editionView, edition, 'en')).toBe(editionView);
  });

  test('a Zone save resumes the same book and its one same-site list, never a foreign or unrelated return', () => {
    const zone = '/en/zones/0193c000-0002-7000-8000-000000000000';
    const work = { id: '0193c100-0002-7000-8000-000000000003', label: 'The Mapmaker’s Winter', type: 'schema:Book' };
    const reader = zone + '/subjects/' + work.id;
    const list = zone + '/works?cursor=page-2&focus=works.' + work.id;
    const via = '?' + new URLSearchParams({ via: list });
    for (const href of [reader, reader + via]) expect(subjectSlotReturnTo(href, work, 'en')).toBe(href);
    for (const href of [
      'https://example.org' + reader,
      reader.replace(work.id, subject.id),
      reader + '?via=https://example.org',
      reader + via + '&via=' + encodeURIComponent(list),
      reader + via + '&code=private',
      reader + via.replace('0193c000', '0193c001'),
      reader + '?via=' + encodeURIComponent(reader),
      reader + '?via=' + encodeURIComponent(list + '&redirect=elsewhere'),
    ])
      expect(subjectSlotReturnTo(href, work, 'en')).toBe(subjectHref(work, 'en').href);
  });

  test('a publisher can select a public Subject but cannot supply its title, status or sign-in destination', () => {
    const origin = 'https://rezics.test';
    const pasted = `${origin}/en/subjects/${subject.id}/publisher-title`;
    const link = saveLink(pasted, origin, 'ja');
    expect(link?.href).toBe(`${origin}/ja/subjects/${subject.id}?slot=save`);
    expect(link?.html).not.toContain('publisher-title');
    expect(link?.html).toContain('rel="noopener noreferrer"');
    expect(saveLink(subject.id.toUpperCase(), origin, 'ja')).toEqual(link);
    for (const invalid of [
      pasted.replace(origin, 'https://publisher.test'),
      `${pasted}?return_to=https://publisher.test`,
      `${pasted}#private`,
      `${pasted}/edit`,
      `${subject.id}?state=completed`,
    ]) {
      expect(saveLink(invalid, origin, 'en')).toBeUndefined();
    }
    const extra = 'return_to=https://publisher.test&state=completed&token=private';
    expect(subjectSlotReturnTo(`${canonical}?slot=save&${extra}#extra`, subject, 'en')).toBe(`${canonical}?slot=save`);
    expect(subjectSlotReturnTo(`${canonical}?slot=save&slot=collections`, subject, 'en')).toBe(canonical);
  });

  test('rejects external, protocol-relative, backslash, encoded and malformed path tricks', () => {
    for (const current of [
      `https://evil.test${canonical}`,
      `https://rezics.invalid${canonical}`,
      `//evil.test${canonical}`,
      `/\\evil.test${canonical}`,
      `\\\\evil.test${canonical}`,
      `javascript:alert(1)`,
      `/%2f%2fevil.test${canonical}`,
      `/%252f%252fevil.test${canonical}`,
      `/%5cevil.test${canonical}`,
      `${canonical}%2fextra`,
      `${canonical}%255cevil`,
      `${canonical}%0d%0aLocation:evil`,
      `${canonical}%`,
      `${canonical}\n`,
    ]) {
      expect(subjectSlotReturnTo(current, subject, 'en')).toBe(canonical);
    }
  });

  test('preserves current reader selectors and their bytes while excluding credentials and arbitrary redirect input', () => {
    const view = `${canonical}/editions`;
    const query = `realm=${realm}&node=editions&cursor=opaque%2B%2F%3D%20next`;
    const privateQuery = 'code=private-code&csrf_token=private-csrf&access_token=private-token&undoKey=private-key';
    const redirects = 'return_to=https%3A%2F%2Fevil.test&next=%2F%2Fevil.test&redirect_uri=%5C%5Cevil.test';
    expect(
      subjectSlotReturnTo(`${view}?${privateQuery}&${query}&${redirects}#access_token=secret`, subject, 'en'),
    ).toBe(`${view}?${query}`);
    expect(subjectSlotReturnTo(`${canonical}?slot=collections&cursor=unowned&node=unowned`, subject, 'en')).toBe(
      `${canonical}?slot=collections`,
    );
    for (const query of [`realm=https%3A%2F%2Fevil.test`, `realm=${realm}&realm=${realm}`, 'node=../bad', 'cursor=']) {
      expect(subjectSlotReturnTo(`${view}?${query}`, subject, 'en')).toBe(canonical);
    }
  });

  test('uses the existing locale helpers for all eight locales and never duplicates a public locale prefix', () => {
    for (const locale of locales) {
      const localized = subjectHref({ ...subject, label: recording.subject.labels[locale] }, locale).href;
      const view = `${localized}/editions?realm=${realm}&node=editions`;
      const encoded = new URL(view, 'https://rezics.invalid');
      expect(subjectSlotReturnTo(view, subject, locale)).toBe(encoded.pathname + encoded.search);
      expect(subjectSlotReturnTo(deLocalizeUrl(encoded).pathname + encoded.search, subject, locale)).toBe(
        encoded.pathname + encoded.search,
      );
      expect(subjectSlotReturnTo(undefined, subject, locale)).toBe(subjectHref(subject, locale).href);
    }
  });
});
