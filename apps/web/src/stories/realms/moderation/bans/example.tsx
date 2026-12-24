import type { InspectRealmBanCurrent } from '../../../../community/realm-ban-current';
import type { ResolveBanTarget } from '../../../../community/realm-ban-target';
import { useMemo } from 'react';
import { RealmBansControl } from '../../../../community/realm-bans-control';
import type { BanReadState, BanWriteInput, BanWriteResult, RealmBanPage } from '../../../../community/realm-bans';

export const exampleRealmId = '01a1a000-0000-7000-8000-000000000002';
export const exampleAccountId = '01a1a000-0000-7000-8000-000000000081';
const existingAccount = '01a1a000-0000-7000-8000-000000000082';
const laterAccount = '01a1a000-0000-7000-8000-000000000083';
export const fullBanReason =
  'Repeated disruption across several public discussions continued after two moderator notices. The interruptions prevented other members from completing their topics, so this record preserves the complete reason used for the current restriction and its original review context.';
type Scenario =
  | 'current'
  | 'member'
  | 'empty'
  | 'loading'
  | 'unavailable'
  | 'forbidden'
  | 'closed'
  | 'invalid-cursor'
  | 'role-required'
  | 'revoked'
  | 'ambiguous'
  | 'saving';

/** DTO-shaped interaction fixtures, not native authorization or workflow completion evidence. */
export function RealmBansExample({ scenario = 'current' }: { scenario?: Scenario }) {
  const boundary = useMemo(() => {
    const existing = {
      accountId: existingAccount,
      reason: fullBanReason,
      actor: null,
      at: '2026-10-31T10:00:00Z',
    };
    const currentEpisode = (ban: RealmBanPage['items'][number], episode: string): RealmBanPage['items'][number] => ({
      ...ban,
      unban: {
        state: 'permitted',
        realmId: exampleRealmId,
        accountId: ban.accountId,
        episode,
        observedAt: ban.at,
        membershipRestored: false,
      },
    });
    let items: RealmBanPage['items'] =
      scenario === 'current' ? [currentEpisode(existing, '01a1a000-0000-7000-8000-000000190001')] : [];
    let failed = false;
    const initial: BanReadState = ['loading', 'unavailable', 'forbidden', 'closed', 'invalid-cursor'].includes(scenario)
      ? scenario === 'loading'
        ? { state: 'loading' }
        : scenario === 'forbidden'
          ? { state: 'forbidden' }
          : scenario === 'closed'
            ? { state: 'closed' }
            : scenario === 'invalid-cursor'
              ? { state: 'invalid-cursor' }
              : { state: 'unavailable' }
      : { state: 'ready', page: { items, next: scenario === 'current' ? 'more-bans' : null } };
    return {
      initial,
      member: {
        realmId: exampleRealmId,
        realmLabel: 'Readers Across Languages',
        accountId: exampleAccountId,
        reference: '@river-current',
        label: 'River 林',
        membershipInterval: 'current-reader',
        authority: 'selected-reader',
        advice: { ban: 'available', unban: 'unavailable' },
        current: () => true,
        subscribe: () => () => {},
      } as const,
      resolve: (async (handle) =>
        handle === 'river'
          ? {
              state: 'ready',
              target: {
                lookupHandle: handle,
                account: {
                  id: exampleAccountId,
                  kind: 'actor',
                  state: 'active',
                  handle: 'river-current',
                  displayName: 'River 林',
                  movedTo: 'river-current',
                  automated: false,
                  operatorId: null,
                },
              },
            }
          : { state: 'missing' }) satisfies ResolveBanTarget,
      read: async (cursor?: string): Promise<BanReadState> => {
        if (scenario === 'forbidden' || scenario === 'revoked') return { state: 'forbidden' };
        if (scenario === 'closed') return { state: 'closed' };
        if (scenario === 'unavailable') return { state: 'unavailable' };
        return {
          state: 'ready',
          page: {
            items: cursor
              ? [currentEpisode({ ...existing, accountId: laterAccount }, '01a1a000-0000-7000-8000-000000190002')]
              : items,
            next: scenario === 'current' && !cursor ? 'more-bans' : null,
          },
        };
      },
      inspect: (async (input) => {
        const ban = items.find((item) => item.accountId === input.accountId);
        if (ban) return { state: 'current', ban, input };
        return input.accountId === exampleAccountId ? { state: 'absent', input } : { state: 'unavailable' };
      }) satisfies InspectRealmBanCurrent,
      write: async (input: BanWriteInput): Promise<BanWriteResult> => {
        if (scenario === 'saving') return new Promise(() => {});
        if (scenario === 'role-required') return { ok: false, reason: 'role-required' };
        if (scenario === 'revoked') return { ok: false, reason: 'forbidden' };
        if (scenario === 'ambiguous' && !failed) {
          failed = true;
          throw new Error('Response lost');
        }
        if (input.action === 'unban') {
          items = items.filter((item) => item.accountId !== input.accountId);
          return { ok: true, action: 'unban', accountId: input.accountId };
        }
        const ban = {
          realmId: input.realmId,
          accountId: input.accountId,
          reason: input.reason,
          actor: existingAccount,
          at: existing.at,
          expiresAt: input.expiresAt ?? null,
          workflowId: 'queued-removal',
        };
        items = [
          ...items.filter((item) => item.accountId !== input.accountId),
          currentEpisode(
            {
              accountId: ban.accountId,
              account: {
                state: 'available',
                accountId: ban.accountId,
                label: 'River 林',
                displayName: 'River 林',
                handle: 'river-current',
                destination: '/@river-current',
              },
              reason: ban.reason,
              actor: ban.actor,
              at: ban.at,
              expiresAt: ban.expiresAt,
            },
            crypto.randomUUID(),
          ),
        ];
        return { ok: true, action: 'ban', ban };
      },
    };
  }, [scenario]);
  return (
    <RealmBansControl
      key={scenario}
      realmId={exampleRealmId}
      {...(scenario === 'member' ? { selectedMember: boundary.member } : {})}
      initial={boundary.initial}
      read={boundary.read}
      write={boundary.write}
      resolve={boundary.resolve}
      inspect={boundary.inspect}
      ready
    />
  );
}
