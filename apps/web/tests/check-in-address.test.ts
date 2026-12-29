import { expect, test } from 'bun:test';
import { checkInSubjectFromInput } from '../src/features/check-in/address';
import { checkInRealmId, checkInSearch } from '../src/features/check-in/scope-address';
import { parseSearch } from '../src/router-search';

const origin = 'https://rezics.test';
const subject = '0351eac8-865a-7cb0-b5c6-001000000001';

test('a Realm hint accepts only one routed UUID', () => {
  const realm = '0351eac8-865a-8cb0-b5c6-001000000001';
  const repeated = parseSearch(`?realm=${realm}&realm=${realm}`);
  const merged = { ...repeated, ...checkInSearch(repeated) };
  expect(merged.realm).toBeUndefined();
  expect(checkInSearch({ realm: realm.toUpperCase() }).realm).toBe(realm);
  for (const input of [undefined, [realm], `/realms/${realm}`, ` ${realm}`, realm.replace('-8cb0-', '-4cb0-')]) {
    expect(checkInRealmId(input)).toBeUndefined();
  }
});

test('a native UUID and normal catalogue links identify the same Subject', () => {
  for (const input of [
    ` ${subject.toUpperCase()} `,
    `/subjects/${subject}`,
    `/zh-Hant/subjects/${subject}/科幻小說`,
    `${origin}/en/subjects/${subject.toUpperCase()}/novel`,
    `${origin}/ja/subjects/${subject}/novel/changes?realm=other#revision`,
  ]) {
    expect(checkInSubjectFromInput(input, origin)).toBe(subject);
  }
});

test('a pasted URL must use the current site and an unambiguous Subject path', () => {
  for (const input of [
    `https://foreign.test/en/subjects/${subject}/novel`,
    `http://rezics.test/en/subjects/${subject}/novel`,
    `//rezics.test/en/subjects/${subject}/novel`,
    `https://reader@rezics.test/en/subjects/${subject}/novel`,
    `/zz/subjects/${subject}/novel`,
    `/en/library/${subject}`,
    `/en/unknown/../subjects/${subject}/novel`,
    `/en/subjects/${subject}/%2enovel%2Fchanges`,
    '/en/subjects/0351eac8-865a-4cb0-b5c6-001000000001/novel',
    `/en/subjects/${subject}/${'x'.repeat(2_048)}`,
  ]) {
    expect(checkInSubjectFromInput(input, origin)).toBeNull();
  }
});
