import type { InstalledRealmBanPage } from '../../community/realm-bans';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { interfaceCursors, interfaceInventory, interfaceRealmId, interfaceRealmTitle } from './realm-home-interface';
import { realmBanOperatorId } from './realm-home-interface-settings';

type Ban = InstalledRealmBanPage['items'][number];
const path = `/v1/realms/${interfaceRealmId}/bans`;
const next = 'reader-bans.next';
const id = (n: number) => `01a1a800-0000-7000-8000-${String(n).padStart(12, '0')}`;
const account = (accountId: string, name: string, handle: string): Ban['account'] => ({
  state: 'available',
  accountId,
  label: name,
  displayName: name,
  handle,
  destination: `/@${handle}`,
});
function episode(index: number): Ban {
  const accountId = id(index >= 3 ? 1000499 + index : 500 + index);
  const at = '2026-11-03T18:45:00Z';
  const actor = index === 2 ? null : realmBanOperatorId;
  const names = ['River 林', 'River 林', 'Cam Ríos', 'Emre Tan', 'Marin Cho'];
  return {
    accountId,
    actor,
    at,
    account:
      index === 2 || index === 3
        ? { state: 'concealed', accountId, label: 'Account', destination: null }
        : account(
            accountId,
            names[index % names.length]!,
            index === 0 ? 'river' : index === 1 ? 'river-east' : `reader-${index}`,
          ),
    moderator: actor ? account(actor, 'Maya Patel', 'mayap') : null,
    reason: [
      'Repeated advertising in reading groups',
      'Posted the ending after two spoiler warnings',
      'Impersonated another reader',
      '',
    ][index % 4]!,
    expiresAt: index === 0 ? '2030-01-10T15:30:00.000Z' : null,
    unban: {
      state: 'permitted',
      realmId: interfaceRealmId,
      accountId,
      episode: id(900 + index),
      observedAt: at,
      membershipRestored: false,
    },
    removal: { state: 'unavailable' },
  };
}

let visit: { items: Ban[]; original?: string } | null = null;

/** One operator, two windows and a lost response. Only an exact replay receives the acknowledgement. */
export function prepareBanReview() {
  visit = { items: Array.from({ length: 21 }, (_, i) => episode(i)) };
  return () => {
    visit = null;
  };
}

function operator(request: Request) {
  return (
    visit &&
    storyAccountId() === realmBanOperatorId &&
    request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/me/realms',
    story: ({ request, recordings }) => {
      if (!operator(request)) return;
      const member = interfaceInventory(interfaceCursors.member)!.items[0]!;
      member.current.actions.manage = { state: 'prohibited', reason: 'not_authorized' };
      const others = recordings['my-realms']?.items;
      return { status: 200, items: [...(Array.isArray(others) ? others : []), member], next: null };
    },
  },
  {
    method: 'GET',
    path,
    story: ({ request }) => {
      if (!operator(request) || !visit) return;
      const query = new URL(request.url).searchParams;
      const accountId = query.get('selectedAccountId');
      const selected = visit.items.find((item) => item.accountId === accountId);
      const offset = query.get('cursor') === next ? 20 : 0;
      const page: InstalledRealmBanPage = {
        items: visit.items.slice(offset, offset + 20),
        next: visit.items.length > offset + 20 ? next : null,
        context: { state: 'available', realmTitle: interfaceRealmTitle },
        viewer: {
          accountId: realmBanOperatorId,
          clientId: 'rezics-website',
          requestedBy: null,
          authnEpoch: 1,
          unban: {
            state: 'permitted',
            operationId: 'realm.unban',
            action: 'realm:ban',
            resource: { route: 1, id: interfaceRealmId },
            reauthorizes: true,
          },
        },
        selected: selected
          ? { state: 'current', ban: selected }
          : accountId
            ? {
                state: 'absent',
                accountId,
                account: { state: 'concealed', accountId, label: 'Account', destination: null },
              }
            : { state: 'not-requested' },
      };
      return { status: 200, ...page };
    },
  },
  {
    method: 'DELETE',
    path: new RegExp(`^${path}/([a-f0-9-]+)$`),
    story: ({ request, match }) => {
      if (!operator(request) || !visit) return;
      const key = request.headers.get('idempotency-key');
      const episodeId = new URL(request.url).searchParams.get('expectedEpisode');
      const row = visit.items.find((item) => item.accountId === match?.[1]);
      const intent = JSON.stringify([key, episodeId, match?.[1]]);
      if (!key || !row || row.unban.episode !== episodeId || (visit.original && visit.original !== intent))
        return { status: 409 };
      if (!visit.original) {
        visit.original = intent;
        return { status: 503 };
      }
      visit.items = visit.items.filter((item) => item !== row);
      delete visit.original;
      return { status: 204 };
    },
  },
];
