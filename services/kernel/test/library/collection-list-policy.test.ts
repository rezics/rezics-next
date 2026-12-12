import { expect, test } from 'bun:test';
import { specializeCollectionListPolicy } from '../../src/library/collection-list-policy.ts';
import { peekLibraryDomain, unbindLibraryDomain, bindLibraryDomain } from '../../src/library/domain-binding.ts';

test('unbound Collection list policy treats a catalogue-less Access handle as unavailable', () => {
  const previous = peekLibraryDomain();
  unbindLibraryDomain();
  try {
    expect(specializeCollectionListPolicy({}, true)).toEqual({ status: 'unavailable' });
  } finally {
    if (previous) bindLibraryDomain(previous);
  }
});
