import { expect, test } from 'bun:test';
import {
  firstChangePage,
  saveSubjectChangesReturn,
  subjectRevisionHref,
  subjectRevisionNumber,
  subjectChangesReturnForCorrection,
  subjectChangesReturnForReview,
  takeSubjectChangesReturn,
  type CurrentCorrectionAddress,
} from '../src/features/catalogue/subject-changes-navigation';
import { parseSearch, stringifySearch } from '../src/router-search';

test('a shared change contains only its localized Subject and a single positive safe revision', () => {
  const id = crypto.randomUUID();
  const href = `/fr/subjects/${id}/le-petit-prince`;
  const page = { id, href, title: { text: 'Le Petit Prince', lang: undefined } };
  const address = { id, revision: 23 };
  const target = subjectRevisionHref(page, 'fr', address);
  expect(target).toBe(`${href}/changes?revision=23`);
  const query = new URL(target!, 'https://site.test').search;
  expect(stringifySearch(parseSearch(query))).toBe(query);
  expect(subjectRevisionNumber(parseSearch(query).revision)).toBe(23);
  expect(subjectRevisionNumber(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
  for (const input of [
    parseSearch('?revision=23&revision=24').revision,
    undefined,
    null,
    true,
    '',
    '0',
    '01',
    ' 1',
    '+2',
    '-2',
    '1.5',
    '1e3',
    '0x10',
    '9007199254740992',
    0,
    -1,
    1.1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    expect(subjectRevisionNumber(input)).toBeUndefined();
  }
  expect(subjectRevisionHref(page, 'en', address)).toBeUndefined();
  expect(subjectRevisionHref(page, 'fr', { ...address, id: crypto.randomUUID() })).toBeUndefined();
  expect(subjectRevisionHref(page, 'fr', { ...address, revision: -1 })).toBeUndefined();
  for (const other of [`${href}?via=/private`, `${href}#detail`, `${href}/other`, `https://site.test${href}`]) {
    expect(subjectRevisionHref({ ...page, href: other }, 'fr', address)).toBeUndefined();
  }
});

function returnVisit() {
  const subject = crypto.randomUUID();
  const address = {
    kind: 'property',
    subject,
    property: 'schema:datePublished',
    context: crypto.randomUUID(),
  } satisfies CurrentCorrectionAddress;
  const lease = { reader: 'reader-a', generation: 1, current: () => true, subscribe: () => () => {} };
  return {
    id: subject,
    subject,
    locale: 'en',
    href: `/en/subjects/${subject}/the-little-prince/changes`,
    revision: 5,
    history: firstChangePage(),
    address,
    lease,
  };
}

test('a Changes correction restores the matching current field and revision once for its reader and locale', () => {
  const visit = returnVisit();
  const { address, lease, locale, subject } = visit;
  expect(saveSubjectChangesReturn(visit)).toBe(true);
  expect(
    subjectChangesReturnForCorrection({ ...address, property: 'schema:inLanguage' }, lease.reader, locale),
  ).toBeUndefined();
  expect(
    subjectChangesReturnForCorrection({ ...address, context: crypto.randomUUID() }, lease.reader, locale),
  ).toBeUndefined();
  expect(subjectChangesReturnForCorrection(address, lease.reader, locale)?.href).toBe(visit.href);
  expect(takeSubjectChangesReturn(subject, lease.reader, locale)?.revision).toBe(5);
  expect(takeSubjectChangesReturn(subject, lease.reader, locale)).toBeUndefined();

  expect(saveSubjectChangesReturn(visit)).toBe(true);
  expect(subjectChangesReturnForCorrection(address, lease.reader, 'fr')).toBeUndefined();
  expect(takeSubjectChangesReturn(subject, lease.reader, locale)).toBeUndefined();
});

test('a locale or reader change retires a saved review and cannot resurrect a Terms return', () => {
  const visit = returnVisit();
  const { subject, lease, locale } = visit;
  const address = {
    subject,
    property: visit.address.property,
    context: visit.address.context,
    candidate: crypto.randomUUID(),
  };
  expect(saveSubjectChangesReturn({ ...visit, address })).toBe(true);
  expect(subjectChangesReturnForReview(address, lease.reader, locale)?.revision).toBe(5);
  expect(subjectChangesReturnForReview(address, lease.reader, 'de')).toBeUndefined();
  expect(subjectChangesReturnForReview(address, lease.reader, locale)).toBeUndefined();
  for (const [reader, nextLocale] of [
    [lease.reader, 'fr'],
    ['reader-b', locale],
  ] as const) {
    expect(saveSubjectChangesReturn({ ...visit, address: { kind: 'terms', subject } })).toBe(true);
    expect(takeSubjectChangesReturn(subject, reader, nextLocale)).toBeUndefined();
    expect(takeSubjectChangesReturn(subject, lease.reader, locale)).toBeUndefined();
  }
});
