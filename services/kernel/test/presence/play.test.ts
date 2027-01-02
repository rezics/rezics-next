import { expect, test } from 'bun:test';
import { playInvitation } from '../../src/presence/play.ts';
import type { InvitationStore } from '../../src/presence/store.ts';

const scope = { conversationId: 'room', membershipId: 'tenure' };
const details = { build: '1.1', mods: ['flora', 'weather'] };
function setup() {
  let raw = '';
  const store: InvitationStore = async (_, change) => {
    if (change) {
      if (raw !== change.expected) return ['', 0];
      raw = change.next;
    }
    return [raw, raw ? 2000 : 0];
  };
  const caller =
    (viewer: string, fence = 'first') =>
    async () => ({ viewer, fence });
  const offer = () =>
    playInvitation(
      store,
      { kind: 'offer', ...scope, ...details, game: 'Rail', slots: 2, server: 'host.invalid:1234' },
      caller('host'),
    );
  return {
    offer,
    caller,
    store,
    expire: () => {
      raw = '';
    },
  };
}
test('private server handoff is bound to the exact invite and both privacy revisions, consumed once', async () => {
  const { offer, caller, store } = setup();
  const open = await offer();
  if (open.state !== 'open') throw new Error('Expected a play invitation');
  expect(open).not.toHaveProperty('server');
  const join = { kind: 'join' as const, ...scope, ...details, invitationId: open.invitationId };
  expect(await playInvitation(store, { ...join, mods: ['flora'] }, caller('guest'))).toEqual({ state: 'different' });
  expect(await playInvitation(store, join, caller('guest', 'changed'))).toEqual({ state: 'ended' });
  const result = await Promise.all([1, 2].map(() => playInvitation(store, join, caller('guest'))));
  expect(result.filter((row) => 'server' in row)).toEqual([{ state: 'joined', server: 'host.invalid:1234' }]);
});
test('expiry, decline and full sessions leave no location or authority over a replacement', async () => {
  const { offer, caller, store, expire } = setup();
  for (const kind of ['full', 'close', 'expire'] as const) {
    const view = await offer();
    if (view.state !== 'open') throw new Error('Expected a play invitation');
    const invitationId = view.invitationId;
    if (kind === 'expire') expire();
    else await playInvitation(store, { kind, ...scope, invitationId }, caller(kind === 'full' ? 'host' : 'guest'));
    const response = await playInvitation(store, { kind: 'join', ...scope, ...details, invitationId }, caller('guest'));
    expect(response).toEqual({ state: kind === 'full' ? 'full' : 'ended' });
  }
});
