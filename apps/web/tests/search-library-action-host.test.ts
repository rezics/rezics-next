import { expect, test } from 'bun:test';
import { parseFilter } from '@rezics/filter';
import { useCollectionOwnerCurrent } from '../src/library/collections/collection-owner-current';
import { createLibrarySearchActionHost } from '../src/library/search-action-binding';
import { SaveQueryLink } from '../src/library/collections/editor/rules/save-query';
import { isolatedSearchLibraryActionHost } from '../src/search/library-action-port';
import { searchSavedQuerySelection } from '../src/search/saved-query-selection';

test('the same executed catalogue request admits the existing saved selection', () => {
  const host = createLibrarySearchActionHost();
  const state = {
    query: '',
    type: 'schema:Book',
    facets: { 'schema:keywords': ['space opera'] },
    ranges: {},
    cursor: undefined,
    sort: undefined,
  };
  const selection = host.selectionFromExecuted(state);
  expect(selection).toEqual(searchSavedQuerySelection(state));
  expect(selection).toEqual({
    state: 'admitted',
    filter: parseFilter({
      and: [{ type: { in: ['schema:Book'] } }, { statement: { property: 'schema:keywords', in: ['space opera'] } }],
    }),
    sort: 'id',
    source: { kind: 'catalogue' },
  });
});

test('the Library adapter installs save, follow and owner observation; isolated trees render none', () => {
  const installed = createLibrarySearchActionHost();
  expect(installed.SaveQuery).toBe(SaveQueryLink);
  expect(installed.useCollectionOwner).toBe(useCollectionOwnerCurrent);
  expect(installed.FollowTarget).not.toBe(isolatedSearchLibraryActionHost.FollowTarget);
  expect(isolatedSearchLibraryActionHost.SaveQuery).not.toBe(SaveQueryLink);
});
