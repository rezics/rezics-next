import { randomUUID } from 'node:crypto';
import { playDifferences, type PlayInvitation, type PlayInvitationView } from '@rezics/operations/presence';
import { ProblemError } from '../http/problem-error.ts';
import type { InvitationStore } from './store.ts';

type Offer = Extract<PlayInvitation, { kind: 'offer' }>;
type Stored = { invitationId: string; host: string; fence: string; offer: Offer };
export type PlayPair = { viewer: string; fence: string };

function checkedMods(mods: string[]) {
  const names = mods.map((mod) => mod.trim());
  if (names.some((mod) => !mod || mod.includes(',')) || new Set(names).size !== names.length)
    throw new ProblemError('invalid_request');
  return names;
}

/** Only a matching guest can redeem once. No address in an inspect, offer, terminal status or notification. */
export async function playInvitation(
  store: InvitationStore,
  input: PlayInvitation,
  authorize: () => Promise<PlayPair>,
): Promise<PlayInvitationView> {
  const { viewer, fence } = await authorize();
  const { conversationId } = input;
  const [raw, ttl] = await store(conversationId);
  const previous = raw && raw !== 'full' && raw !== 'ended' ? (JSON.parse(raw) as Stored) : undefined;
  const current = previous?.fence === fence && ttl > 0 ? previous : undefined;
  if (input.kind === 'offer') {
    if (current) throw new ProblemError('conflict');
    const offer = { ...input, game: input.game.trim(), build: input.build.trim(), mods: checkedMods(input.mods) };
    if (!offer.game || !offer.build) throw new ProblemError('invalid_request');
    const invitationId = randomUUID();
    const next = JSON.stringify({ host: viewer, fence, offer, invitationId } satisfies Stored);
    const [, remainingMs] = await store(conversationId, { expected: raw, next, kind: 'offer' });
    if (remainingMs <= 0) throw new ProblemError('conflict');
    return {
      state: 'open',
      host: true,
      invitationId,
      remainingMs,
      game: offer.game,
      build: offer.build,
      mods: offer.mods,
      slots: offer.slots,
    };
  }
  if (!current) return { state: raw === 'full' ? 'full' : !raw && input.kind === 'inspect' ? 'empty' : 'ended' };
  const { offer, invitationId } = current;
  const host = current.host === viewer;
  if (input.kind === 'inspect')
    return {
      state: 'open',
      host,
      invitationId,
      remainingMs: ttl,
      game: offer.game,
      build: offer.build,
      mods: offer.mods,
      slots: offer.slots,
    };
  if (invitationId !== input.invitationId) return { state: 'ended' };
  if (input.kind === 'join') {
    if (host) throw new ProblemError('forbidden');
    const diff = playDifferences(offer, { build: input.build, mods: checkedMods(input.mods) });
    if (diff.build || diff.missing.length || diff.extra.length) return { state: 'different' };
  }
  if (input.kind === 'full' && !host) throw new ProblemError('forbidden');
  const next = input.kind === 'full' ? 'full' : 'ended';
  const [committed, remaining] = await store(conversationId, { expected: raw, next, kind: 'end' });
  if (committed !== next || remaining <= 0) return { state: 'ended' };
  if (input.kind !== 'join') return { state: next };
  const final = await authorize();
  if (final.viewer !== viewer || final.fence !== fence) return { state: 'ended' };
  return { state: 'joined', server: offer.server };
}
