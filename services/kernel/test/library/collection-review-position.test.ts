import { expect, test } from 'bun:test';
import { ProblemError } from '../../src/http/problem-error.ts';
import { collectionReview } from '../../src/library/collection-review-position.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';
import { decodeCursor } from '../../src/tokens/cursor.ts';
import { testTokens } from '../support/test-kernel.ts';

const actor: AccountActor = {
  kind: 'account',
  accountId: newId(0x5c31),
  authnEpoch: 1,
  clientId: 'review',
  scopes: ['collection:read'],
  requestedBy: null,
};
const parent = {
  id: newId(0x5c31),
  curatorAccountId: actor.accountId,
  membershipKind: 'curated',
  visibility: 'private',
  revision: 8,
  orderEpoch: 2,
  sourceGeneration: '3',
};
const filter = { filter: JSON.stringify({ type: { in: ['schema:Book'] } }), sort: 'id' };
const basis = {
  query: 'definition-and-query',
  epoch: 3,
  basis: 'source',
  capture: 'capture',
  revision: '7',
  fence: 'owner',
};
const start = Date.now();
const minute = 60_000;
const request = { reviewRevision: 8, reviewUntil: start + 9 * 60 * minute, view: 'BASIC', limit: 100 };

test('review seeks survive a 16-minute pause without renewing the initial ceiling on subsequent pages', () => {
  for (const filtered of [false, true]) {
    let now = start;
    const deps = { tokens: testTokens(), clock: () => new Date(now) };
    const options = filtered ? { ...request, ...filter } : request;
    const position = (cursor?: string) =>
      collectionReview(deps, actor, parent, { ...options, ...(cursor && { cursor }) }).position(
        filtered ? basis : undefined,
      );
    const key = filtered ? newId(0x5c31) : 'a0';
    const pageTwo = position().next(key);
    // A review address is private to the owner workflow, even on a public Collection.
    expect(
      decodeCursor(
        deps.tokens,
        { operation: 'library.collection.members', parameters: { collectionId: parent.id } },
        pageTwo,
        now,
      ).ok,
    ).toBe(false);
    now += 16 * minute;
    const second = position(pageTwo);
    expect(second.after).toBe(key);
    const nextKey = filtered ? newId(0x5c31) : 'a1';
    const pageThree = second.next(nextKey);
    now = start + 8 * 60 * minute - 1;
    expect(position(pageThree).after).toBe(nextKey);
    expect(position(pageTwo).after).toBe(key);
    now++;
    expect(() => position(pageThree)).toThrow(new ProblemError('invalid_cursor'));
  }
});

test('a shorter owner deadline and every native scope and filter dependency stay bound on reread', () => {
  let now = start;
  const deps = { tokens: testTokens(), clock: () => new Date(now) };
  const options = { ...request, ...filter, reviewUntil: start + 20 * minute };
  const cursor = collectionReview(deps, actor, parent, options).position(basis).next(newId(0x5c31));
  const resume = { ...options, cursor };
  const stale = new ProblemError('stale_cursor');
  const read = () => collectionReview(deps, actor, parent, resume);
  now += 16 * minute;
  for (const source of [
    { ...parent, id: newId(0x5c31) },
    { ...parent, visibility: 'public' },
    { ...parent, orderEpoch: 3 },
    { ...parent, sourceGeneration: '4' },
    { ...parent, revision: 9 },
  ])
    expect(() => collectionReview(deps, actor, source, resume).position(basis)).toThrow(stale);
  for (const viewer of [
    { ...actor, authnEpoch: 2 },
    { ...actor, clientId: 'another' },
    { ...actor, scopes: [...actor.scopes, 'collection:update'] },
  ])
    expect(() => collectionReview(deps, viewer, parent, resume).position(basis)).toThrow(stale);
  for (const binding of [
    { ...basis, query: 'different release' },
    { ...basis, basis: 'different source' },
    { ...basis, epoch: 4 },
    { ...basis, capture: 'replaced' },
    { ...basis, revision: '8' },
    { ...basis, fence: 'changed' },
  ])
    expect(() => read().position(binding)).toThrow(stale);
  expect(() => collectionReview(deps, actor, parent, { ...request, cursor }).position()).toThrow(stale);
  expect(() => collectionReview(deps, actor, parent, { ...resume, filter: '{}' }).position(basis)).toThrow(stale);
  expect(() =>
    collectionReview(deps, actor, parent, { ...resume, reviewUntil: request.reviewUntil }).position(basis),
  ).toThrow(stale);
  const review = read();
  review.position(basis);
  expect(() => review.check({ ...parent, curatorAccountId: null })).toThrow(new ProblemError('not_found'));
  now = options.reviewUntil;
  expect(() => read()).toThrow(new ProblemError('invalid_cursor'));
});
