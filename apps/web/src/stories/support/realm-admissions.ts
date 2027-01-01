import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import type { AdmissionItem, MyAdmission } from '../../community/admissions/source';
import type { NativeRealmMember } from '../../community/members/native';
import {
  interfaceRealmHome,
  interfaceRealmId as realmId,
  interfaceRealmTitle as title,
  interfaceRealmAddress as address,
} from '../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../kernel/fake/realm-home-interface-settings';

export const applicant = '01a1a800-0000-7000-8000-000000000315';
export const nominee = '01a1a800-0000-7000-8000-000000000316';
const requestId = '01a1a800-0000-7000-8000-000000000317';
const base = '/v1/realms/' + realmId;
const named = '/v1/realmAddresses/' + address;
const introduction =
  'A reading circle for people who compare the same stories across languages. We meet on the last Saturday of each month.';
const message = 'I’m reading both the Korean and English editions. I’d love to compare the final chapter.';
const unavailable = { state: 'unavailable', reason: 'no_mounted_method' } as const;
const entry = {
  id: requestId,
  accountId: applicant,
  kind: 'request',
  state: 'pending',
  message,
  createdAt: '2026-12-20T15:00:00.000Z',
  expiresAt: '2027-01-19T15:00:00.000Z',
} as const;
function selected(accountId: string, member: boolean): NativeRealmMember {
  const displayName = accountId === applicant ? 'Mina Lee' : 'Ana García';
  return {
    accountId,
    episode: 'observed-account',
    membership: member ? 'member' : 'none',
    displayName,
    identity: {
      state: 'active',
      id: accountId,
      kind: 'actor',
      displayName,
      handle: accountId === applicant ? 'mina-books' : 'ana',
    },
    banState: 'clear',
    actions: {
      addMember: member
        ? { state: 'prohibited', reason: 'already_member' }
        : {
            state: 'available',
            method: 'POST',
            path: base + '/members',
            expectedStatus: 202,
            body: { accountId },
            outcome: 'Membership change queued.',
          },
      ban: unavailable,
      unban: unavailable,
      removeMember: unavailable,
      reviseRole: unavailable,
    },
  };
}

/** Route fixtures stop at the native boundary, including the anonymous Home miss and bound invitation. */
export function prepareAdmissions(
  role: 'applicant' | 'manager' | 'invitee' | 'guest' | 'unlisted' | 'owner',
  interrupted?: { outcome: 'withdrawn' | 'unknown' | 'applied'; keys: string[]; checks: number },
) {
  return () => {
    const previous = globalThis.fetch;
    const hidden = role === 'invitee' || role === 'owner';
    const own: MyAdmission = {
      realmId,
      title,
      member: false,
      settlement: 'none',
      joinPolicy: hidden ? 'invite_only' : 'approval_required',
      entry: hidden
        ? {
            ...entry,
            accountId: role === 'owner' ? realmSettingsOwnerId : applicant,
            kind: 'invitation',
            message: '',
            createdAt: '2026-12-29T15:00:00.000Z',
            expiresAt: '2027-01-05T15:00:00.000Z',
          }
        : null,
    };
    let items: AdmissionItem[] = [{ ...entry, identity: { displayName: 'Mina Lee', handle: 'mina-books' } }];
    let member = false;
    let published = false;
    globalThis.fetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const path = url.pathname;
      if (url.origin !== storyKernelOrigin || (!path.startsWith(base) && !path.startsWith(named)))
        return previous(input, init);
      if (role === 'manager' && !path.startsWith(base + '/members') && !path.startsWith(base + '/admissions'))
        return previous(input, init);
      const request = new Request(input, init);
      const missing = () => new Response(null, { status: 404 });
      if (path === base || path === named || path === base + '/home') {
        if ((!own.member && role !== 'owner') || !request.headers.has('authorization')) return missing();
        const home = interfaceRealmHome(true);
        Object.assign(home.realm, { visibility: 'protected', discoverability: 'hidden', joinPolicy: 'invite_only' });
        if (role === 'owner' && !own.member && home.actions.state === 'current') {
          home.viewer = {
            readability: 'allowed',
            participation: 'allowed',
            membership: { state: 'none', since: null, reservationId: null, transactionId: null },
          };
          home.actions.leave = { state: 'prohibited', reason: 'not_authorized' };
          home.actions.manage = {
            state: 'available',
            method: 'GET',
            path: base + '/settings',
            body: null,
            expectedStatus: 200,
          };
        }
        if (path === base) return Response.json({ realm: home.realm });
        if (path === named) return Response.json({ realmId });
        return Response.json(home);
      }
      if (path === base + '/preview' || path === named + '/preview')
        return hidden
          ? missing()
          : Response.json({
              realmId,
              title,
              address,
              visibility: 'protected',
              publicDescription: introduction,
              discoverability: role === 'unlisted' ? 'unlisted' : 'listed',
              joinPolicy: 'approval_required',
            });
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return missing();
      if (path === base + '/members' && role === 'manager' && request.method === 'GET') {
        const accountId = url.searchParams.get('accountId');
        const visible = published;
        if (accountId === applicant && member) published = true;
        return Response.json({
          realmId,
          realmLabel: title,
          pageBound: 20,
          state: 'ready',
          viewer: { accountId: realmSettingsOwnerId, authority: 'review-window' },
          items: [],
          next: null,
          selected: accountId ? selected(accountId, visible && accountId === applicant) : null,
        });
      }
      const mine = path === base + '/admissions/me';
      if (!mine && path !== base + '/admissions') return previous(input, init);
      if (request.method === 'GET') {
        if (interrupted?.keys.length) interrupted.checks++;
        if (mine) {
          if (own.entry?.state === 'declined') return missing();
          const result = Response.json(own);
          if (own.settlement === 'processing') {
            own.member = true;
            own.settlement = 'joined';
          }
          return result;
        }
        if (!interrupted && items.length && !url.searchParams.has('cursor'))
          return Response.json({ realmId, title, joinPolicy: 'approval_required', items: [], next: 'review-page' });
        return Response.json({ realmId, title, joinPolicy: 'approval_required', items, next: null });
      }
      if (!request.headers.get('idempotency-key')) return new Response(null, { status: 400 });
      if (interrupted) {
        interrupted.keys.push(request.headers.get('idempotency-key')!);
        if (interrupted.keys.length === 1 && interrupted.outcome !== 'applied') {
          if (interrupted.outcome === 'withdrawn') items = [];
          return new Response(null, { status: 503 });
        }
      }
      const { action, id, accountId, message } = (await request.json()) as {
        action: string;
        id?: string;
        accountId?: string;
        message?: string;
      };
      if (mine) {
        if (action === 'request') own.entry = { ...entry, message: message ?? '' };
        else if (id && own.entry?.id === id) {
          own.entry = {
            ...own.entry,
            state: action === 'withdraw' ? 'withdrawn' : action === 'accept' ? 'accepted' : 'declined',
            message: '',
          };
          if (action === 'accept') own.settlement = 'processing';
        }
        if (interrupted?.outcome === 'applied' && interrupted.keys.length === 1)
          return new Response(null, { status: 503 });
        return Response.json({
          id: requestId,
          state: own.entry?.state,
          workflowId: action === 'accept' ? 'membership-1' : null,
        });
      }
      if (action === 'invite' && accountId === nominee)
        return Response.json({ id: requestId, state: 'pending', workflowId: null });
      if (role !== 'manager' || id !== requestId || accountId !== applicant) return missing();
      member = action === 'approve';
      items = [];
      return Response.json({ id, state: member ? 'approved' : 'rejected', workflowId: member ? 'membership-2' : null });
    }) as typeof fetch;
    return () => {
      globalThis.fetch = previous;
    };
  };
}
