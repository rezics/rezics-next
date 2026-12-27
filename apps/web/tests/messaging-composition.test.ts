import { expect, test } from 'bun:test';
import { MessagingCompositions } from '../src/messaging/composition';
import type { Conversation, PendingMessage } from '../src/messaging/model';

const thread: Conversation = {
  id: 'book-club',
  membershipId: 'original',
  kind: 'group',
  title: 'Tuesday readers',
  membership: 'active',
  ownerAccountId: 'owner',
  updatedAt: '2026-12-01T11:00:00Z',
  unreadCount: 1,
  readThroughMessageId: null,
  canReadHistory: true,
  canSend: true,
};
const attempt: PendingMessage = { clientMessageId: 'attempt', body: 'See page 37', status: 'failed' };

test('returning to one reader keeps its own draft and exact retry identity only in the mounted visit', () => {
  const visit = new MessagingCompositions();
  visit.save(thread.id, thread.membershipId, 'First line\nSecond line', [attempt]);
  visit.reconcile({ ...thread, unreadCount: 0 });
  expect(visit.status(thread)).toEqual({ draft: true, delivery: 'unconfirmed' });
  expect(visit.read(thread.id, thread.membershipId)).toEqual({
    draft: 'First line\nSecond line',
    membershipId: thread.membershipId,
    pending: [attempt],
  });
  expect(visit.read('another-conversation', thread.membershipId)).toBeUndefined();
  expect(visit.read(thread.id, 'replacement')).toBeUndefined();
  expect(new MessagingCompositions().read(thread.id, thread.membershipId)).toBeUndefined();
  visit.save(thread.id, thread.membershipId, '', []);
  expect(visit.read(thread.id, thread.membershipId)).toBeUndefined();
});

test('withdrawal, replacement and loss of either grant retire text even if the earlier membership reappears', () => {
  const visit = new MessagingCompositions();
  for (const change of [
    { membershipId: 'replacement' },
    { membership: 'invited' as const },
    { canReadHistory: false },
    { canSend: false },
  ]) {
    visit.save(thread.id, thread.membershipId, 'Private', [attempt]);
    // The directory renders the new grant before the layout effect retires the old composition.
    expect(visit.status({ ...thread, ...change })).toBeUndefined();
    visit.reconcile({ ...thread, ...change });
    visit.reconcile(thread);
    expect(visit.read(thread.id, thread.membershipId)).toBeUndefined();
  }
  visit.save(thread.id, thread.membershipId, 'Private', [attempt]);
  visit.forget(thread.id);
  expect(visit.read(thread.id, thread.membershipId)).toBeUndefined();
});
