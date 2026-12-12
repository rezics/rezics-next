import { expect, test } from 'bun:test';
import { shelfCursorBinding, shelfTypeCursorBinding } from '../services/kernel/src/library/contract/shelf-query.ts';

const owner = '00000000-0000-7000-8000-111100000001';
const other = '00000000-0000-7000-8000-111100000002';
const typeId = '00000000-0000-7000-8000-111100000010';
const query = { state: 'planned', typeId, orderBy: 'lastActivity', direction: 'desc', limit: 48 } as const;

test('shelf cursors bind the owner and effective query independently of the continuation token', () => {
  const binding = shelfCursorBinding(owner, query);
  expect(binding).toEqual({ route: 'GET /v1/libraryEntries', viewer: owner, query });
  expect(shelfCursorBinding(owner, { ...query, cursor: 'continuation' })).toEqual(binding);
  expect(shelfCursorBinding(other, query)).not.toEqual(binding);
  expect(shelfCursorBinding(owner, { ...query, limit: 1 })).not.toEqual(binding);
  expect(shelfCursorBinding(owner, { ...query, typeId: other })).not.toEqual(binding);
});

test('type facet binding is a different list with owner and page size', () => {
  const binding = shelfTypeCursorBinding(owner, 20);
  expect(binding).toEqual({ route: 'GET /v1/libraryShelfTypes', viewer: owner, query: { limit: 20 } });
  expect(shelfTypeCursorBinding(owner, 100)).not.toEqual(binding);
  expect(shelfTypeCursorBinding(other, 20)).not.toEqual(binding);
});
