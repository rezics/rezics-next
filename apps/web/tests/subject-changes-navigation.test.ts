import { expect, test } from 'bun:test';
import {
  firstChangePage,
  saveSubjectChangesReturn,
  subjectChangesReturnForCorrection,
  subjectChangesReturnForReview,
  takeSubjectChangesReturn,
  type CurrentCorrectionAddress,
} from '../src/features/catalogue/subject-changes-navigation';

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
