import { expect, test } from 'bun:test';
import type { Release, TypeDefinition } from '@rezics/definitions';
import { isCompletedBookState, readBookProfilePin } from '../../src/library/viewer-book-completion.ts';

const digest = 'sha256:' + 'a'.repeat(64);
const subjectType = (iri: string, profileId: string): TypeDefinition => ({
  iri,
  labels: { en: 'Book' },
  mappings: [],
  bases: [],
  properties: [],
  facets: [],
  library: { profileId },
});
const entryStateSet = {
  id: 'reading',
  states: [
    { id: 'finished', labels: { en: 'Finished' }, role: 'completed' as const },
    { id: 'completed', labels: { en: 'Reading' }, role: 'active' as const },
  ],
};
const release: Release = {
  format: 'https://rezics.com/definitions/release/1',
  catalogue: { id: 'test', version: '1' },
  generator: { name: 'test', version: '1' },
  prefixes: {},
  properties: {},
  types: {
    'schema:Book': subjectType('https://schema.org/Book', 'book.reading'),
    'bf:Instance': subjectType('http://id.loc.gov/ontologies/bibframe/Instance', 'book.edition'),
  },
  libraryProfiles: {
    'book.reading': { id: 'book.reading', entryStateSet },
    'book.edition': { id: 'book.edition', entryStateSet },
  },
};

test('Book and Edition completion uses the role in the exact accepted Definitions release', () => {
  for (const [acceptingType, profileId] of [
    ['schema:Book', 'book.reading'],
    ['bf:Instance', 'book.edition'],
  ] as const) {
    const raw = { provenance: 'profile', releaseDigest: digest, acceptingType, profileId } as const;
    const pin = readBookProfilePin(raw)!;
    expect(pin).toEqual(raw);
    expect(isCompletedBookState({ digest, release }, pin, 'finished')).toBe(true);
    expect(isCompletedBookState({ digest, release }, pin, 'completed')).toBe(false);
    expect(isCompletedBookState({ digest, release }, pin, 'unknown')).toBe(false);
    expect(isCompletedBookState({ digest: 'sha256:' + 'b'.repeat(64), release }, pin, 'finished')).toBe(false);
    expect(isCompletedBookState({ digest, release: { ...release, types: {} } }, pin, 'finished')).toBe(false);
  }
});

test('missing, malformed, legacy, or other-profile pins supply no Book completion evidence', () => {
  for (const value of [
    null,
    { provenance: 'profile' },
    { provenance: 'legacy', releaseDigest: digest, acceptingType: 'schema:Book', profileId: 'legacy-fixed-v1' },
    { provenance: 'profile', releaseDigest: digest, acceptingType: 'schema:Movie', profileId: 'book.reading' },
    { provenance: 'profile', releaseDigest: digest, acceptingType: 'schema:Book', profileId: 'book.edition' },
  ]) {
    expect(readBookProfilePin(value)).toBeNull();
  }
});
