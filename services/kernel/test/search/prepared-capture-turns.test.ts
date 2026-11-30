import { expect, test } from 'bun:test';
import { createPreparedCaptureTurns, withSearchCaptureAdmission } from '../../src/search/prepared-capture-turns.ts';

test('prepared readers yield until the last owner hands off their exact definition', async () => {
  const acquire = createPreparedCaptureTurns();
  const deadline = Date.now() + 5000;
  const expired = () => new Error('capture deadline');
  const first = await acquire('same', deadline, expired);
  const events: string[] = [];
  const queued = withSearchCaptureAdmission(
    async (wait) => {
      events.push('yield');
      const value = await wait();
      events.push('reacquire');
      return value;
    },
    () => acquire('same', deadline, expired),
  );
  const competing = await acquire('other', deadline, expired);
  expect(events).toEqual(['yield']);
  competing();
  first();
  const second = await queued;
  expect(events).toEqual(['yield', 'reacquire']);
  second();
});

test('expired and revoked waiters cannot release or strand another reader’s prepared claim', async () => {
  const acquire = createPreparedCaptureTurns();
  const deadline = Date.now() + 5000;
  const expired = () => new Error('capture deadline');
  const first = await acquire('same', deadline, expired);
  const queued = acquire('same', Date.now() + 10, expired);
  const revoked = withSearchCaptureAdmission(
    async (wait) => {
      await wait();
      throw new Error('permit revoked');
    },
    () => acquire('same', deadline, expired),
  );
  let admitted = false;
  const last = acquire('same', deadline, expired).then((release) => {
    admitted = true;
    return release;
  });
  await expect(queued).rejects.toThrow('capture deadline');
  expect(admitted).toBe(false);
  first();
  await expect(revoked).rejects.toThrow('permit revoked');
  (await last)();
  (await acquire('same', deadline, expired))();
});
