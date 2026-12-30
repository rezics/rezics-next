import { expect, test } from 'bun:test';
import type { ReadingDayChange, ReadingDayPage, ReadingDayReceipt } from '@rezics/operations/reading-day';
import { createProfileEntryFixture, entryKey } from './support/profile-entry-fixture.ts';

const path = '/v1/libraryReadingDays';

test('check-ins use the reader’s local today and retain the original receipt across moves and recreation', async () => {
  const now = new Date();
  now.setUTCHours(0, 30, 0, 0);
  const date = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10);
  const native = await createProfileEntryFixture({
    clock: () => now,
    projectLinks: false,
    ownerScopes: ['account:read', 'account:update'],
  });
  try {
    expect((await native.send('steward', 'POST', '/v1/platform/exposure/reading_progress:open')).status).toBe(200);
    const page = async (as = 'owner'): Promise<ReadingDayPage> => {
      const response = await native.send(as, 'GET', path + '?source=checkins');
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      return response.json();
    };
    const change = async (body: ReadingDayChange, key = entryKey()): Promise<ReadingDayReceipt> => {
      const response = await native.send('owner', 'PUT', path, body, key);
      expect(response.status).toBe(200);
      return response.json();
    };
    const local = { from: null, to: date(0), zone: 'America/Los_Angeles', revision: null };
    expect((await native.send('owner', 'PUT', path, local)).status).toBe(400);
    const key = entryKey();
    const insert = { ...local, zone: 'UTC' };
    const added = await change(insert, key);
    expect(added).toEqual({ from: null, to: date(0), revision: expect.any(String) });
    const previous = await change({ ...local, to: date(1) });
    const before = await page();
    expect(before.rows).toEqual([
      { day: date(1), kind: 'checkin', revision: previous.revision },
      { day: date(0), kind: 'checkin', revision: added.revision },
    ]);
    const move = { from: date(0), to: date(1), revision: added.revision, zone: local.zone };
    expect((await native.send('owner', 'PUT', path, move)).status).toBe(409);
    expect((await page()).generation).toBe(before.generation);
    const moved = await change({ ...move, to: date(2) });
    expect(moved.revision).not.toBe(added.revision);
    expect(await change(insert, key)).toEqual(added);
    expect((await native.send('owner', 'PUT', path, { ...insert, to: date(3) }, key)).status).toBe(422);
    const remove = { from: date(2), to: null, zone: local.zone, revision: moved.revision };
    expect(await change(remove)).toEqual({ from: date(2), to: null, revision: null });
    const replacement = await change({ ...local, to: date(2) });
    expect(replacement.revision).not.toBe(moved.revision);
    expect((await native.send('owner', 'PUT', path, remove)).status).toBe(409);
    const current = await page();
    expect(current.generation).not.toBe(before.generation);
    expect(current).toMatchObject({
      canEdit: true,
      examined: 2,
      next: null,
      rows: [
        { day: date(2), kind: 'checkin', revision: replacement.revision },
        { day: date(1), kind: 'checkin', revision: previous.revision },
      ],
    });
    const trash = '/v1/accounts/' + native.owner.actor.accountId + '/trash';
    const response = await native.send('owner', 'GET', trash);
    expect(response.status).toBe(200);
    const tickets = (await response.json()).items;
    expect(tickets).toEqual([expect.objectContaining({ kind: 'library_reading_day' })]);
    const ticket = trash + '/' + tickets[0].ticket;
    expect((await native.send('owner', 'POST', ticket + '/restore')).status).toBe(409);
    expect(await (await native.send('owner', 'GET', ticket)).json()).toEqual({ title: date(2) });
    expect(await page()).toEqual(current);
    await change({ ...remove, revision: replacement.revision });
    expect((await native.send('owner', 'POST', ticket + '/restore')).status).toBe(200);
    const recovered = (await page()).rows[0]!;
    expect(recovered.day).toBe(date(2));
    expect(recovered.revision).not.toBe(replacement.revision);
    expect(recovered.revision).not.toBe(moved.revision);
    expect((await page('other')).rows).toEqual([]);
    const viewer = await native.identity(['progress_session:list']);
    expect((await page(viewer.bearer)).canEdit).toBe(false);
    expect((await native.send(viewer.bearer, 'PUT', path, insert)).status).toBe(403);
  } finally {
    await native.close();
  }
}, 120_000);
