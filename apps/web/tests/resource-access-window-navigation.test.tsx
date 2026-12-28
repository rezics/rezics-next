import { expect, test } from 'bun:test';
import { AccessRecovery } from '../src/accounts/resource-access/recovery';
import type { AccessIO } from '../src/accounts/resource-access/data';
import type { AccessSnapshot, AccessState } from '../src/accounts/resource-access/model';
import { snapshot } from '../src/stories/account/account-access/fixtures';

function page(next: string | null) {
  return { ...structuredClone(snapshot), next };
}

function controller(initial: AccessSnapshot, read: AccessIO['read']) {
  return new AccessRecovery(
    { status: 'ready', page: initial },
    { read, save: async () => ({ status: 'saved' }), lookup: async () => null },
  );
}

test('three windows branch from the admitted predecessor and First deliberately reads without a cursor', async () => {
  const reads: (string | undefined)[] = [];
  const opaqueCursor = 'native cursor: /?+%2F Ω';
  const next = new Map<string | undefined, string | null>([
    [undefined, 'cursor-a'],
    ['cursor-a', opaqueCursor],
    [opaqueCursor, 'cursor-c'],
    ['cursor-c', null],
  ]);
  const recovery = controller(page('cursor-a'), async (cursor) => {
    reads.push(cursor);
    const result = page(next.get(cursor) ?? null);
    result.identities[1]!.displayName = cursor ?? 'First';
    return { status: 'ready', page: result };
  });

  await recovery.next();
  await recovery.next();
  await recovery.next();
  expect(recovery.snapshot().page).toMatchObject({
    status: 'ready',
    page: { identities: [{}, { displayName: 'cursor-c' }] },
  });
  next.set(opaqueCursor, 'branch');
  await recovery.previous();
  await recovery.next();
  await recovery.previous();
  await recovery.next();
  await recovery.first();

  expect(reads).toEqual([
    'cursor-a',
    opaqueCursor,
    'cursor-c',
    opaqueCursor,
    'branch',
    opaqueCursor,
    'branch',
    undefined,
  ]);
  expect(recovery.snapshot()).toMatchObject({ position: { number: 1, previous: 0 } });
  expect(await recovery.previous()).toBe(false);
});

test('Previous and First keep their exact staged target through preparing, denial and thrown reads', async () => {
  const reads: (string | undefined)[] = [];
  const preparing = Promise.withResolvers<AccessState>();
  let deferPrevious = false;
  let retryingPrevious = false;
  let previousRetries = 0;
  let firstRetry = false;
  const recovery = controller(page('cursor-a'), async (cursor) => {
    reads.push(cursor);
    if (cursor === 'cursor-a' && deferPrevious) {
      deferPrevious = false;
      return preparing.promise;
    }
    if (cursor === 'cursor-a' && retryingPrevious && previousRetries++ === 0) return { status: 'denied' };
    if (cursor === 'cursor-a' && retryingPrevious && previousRetries === 2) throw new Error('Read failed');
    if (cursor === undefined && !firstRetry) {
      firstRetry = true;
      return { status: 'unavailable' };
    }
    return { status: 'ready', page: page(cursor === 'cursor-a' ? 'cursor-b' : 'cursor-a') };
  });

  await recovery.next();
  await recovery.next();
  deferPrevious = true;
  const movingBack = recovery.previous();
  expect(recovery.snapshot().busy).toBe(true);
  expect(await recovery.previous()).toBe(false);
  preparing.resolve({ status: 'preparing' });
  expect(await movingBack).toBe(false);
  expect(recovery.snapshot()).toMatchObject({
    position: { number: 3, previous: 2, canRestart: true },
    page: { status: 'preparing' },
  });

  retryingPrevious = true;
  await recovery.retryPage();
  expect(recovery.snapshot().page.status).toBe('denied');
  await recovery.retryPage();
  expect(recovery.snapshot().page.status).toBe('unavailable');
  await recovery.retryPage();
  expect(recovery.snapshot()).toMatchObject({
    position: { number: 2, previous: 1, canRestart: false },
    page: { status: 'ready' },
  });

  await recovery.first();
  expect(recovery.snapshot().page.status).toBe('unavailable');
  await recovery.retryPage();
  expect(recovery.snapshot()).toMatchObject({ position: { number: 1, previous: 0 }, page: { status: 'ready' } });
  expect(reads).toEqual(['cursor-a', 'cursor-b', 'cursor-a', 'cursor-a', 'cursor-a', 'cursor-a', undefined, undefined]);
});

test('the retained predecessor stack is bounded to eight admitted coordinates', async () => {
  const reads: (string | undefined)[] = [];
  const recovery = controller(page('cursor-1'), async (cursor) => {
    reads.push(cursor);
    const index = cursor ? Number(cursor.slice('cursor-'.length)) : 0;
    return { status: 'ready', page: page(index < 10 ? `cursor-${index + 1}` : null) };
  });

  for (let index = 0; index < 10; index++) await recovery.next();
  for (let index = 0; index < 8; index++) await recovery.previous();
  expect(recovery.snapshot().position).toMatchObject({ number: 3, previous: 0 });
  expect(reads.slice(-8)).toEqual(Array.from({ length: 8 }, (_, index) => `cursor-${9 - index}`));
});

test('a numbered jump reads just the chosen coordinate, then branches from its new continuation', async () => {
  const reads: (string | undefined)[] = [];
  const recovery = controller(page('a'), async (cursor) => {
    reads.push(cursor);
    const next = cursor === 'a' ? (reads.length === 1 ? 'b' : 'replacement') : cursor === 'b' ? 'c' : null;
    return { status: 'ready', page: page(next) };
  });
  await recovery.next();
  await recovery.next();
  await recovery.next();
  expect(await recovery.previous(4)).toBe(false);
  await recovery.previous(2);
  expect(recovery.snapshot().position).toMatchObject({ number: 2, previous: 1 });
  await recovery.next();
  expect(reads).toEqual(['a', 'b', 'c', 'a', 'replacement']);
});

test('First escapes a rejected continuation even when no other page was admitted', async () => {
  const reads: (string | undefined)[] = [];
  const recovery = controller(page('expired'), async (cursor) => {
    reads.push(cursor);
    return cursor ? { status: 'denied' } : { status: 'ready', page: page(null) };
  });
  await recovery.next();
  expect(recovery.snapshot().position).toMatchObject({ number: 1, canRestart: true });
  await recovery.retryPage();
  await recovery.first();
  expect(reads).toEqual(['expired', 'expired', undefined]);
  expect(recovery.snapshot().position).toMatchObject({ number: 1, previous: 0, canRestart: false });
});
