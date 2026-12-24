import type { FakeRoute } from '../../kernel/fake-modules';
import type { Detail, Inventory } from './data';

// Illustrative API responses for page review. These are not native authority or served-journey evidence.
export const human = {
  id: '01a1a000-0000-7000-8000-000000000101',
  kind: 'actor' as const,
  handle: 'avery',
  displayName: 'Avery Reader',
};
export const organization = {
  id: '01a1a000-0000-7000-8000-000000000102',
  kind: 'organization' as const,
  handle: 'atlas-editors',
  displayName: 'Atlas Editors',
};
export const automation = {
  id: '01a1a000-0000-7000-8000-000000000103',
  kind: 'actor' as const,
  handle: 'atlas-indexer',
  displayName: 'Atlas Indexer',
};
export const readingGroup = {
  ...organization,
  id: '01a1a000-0000-7000-8000-000000000107',
  handle: 'night-train',
  displayName: 'Night Train Reading Group',
};
export const archive = {
  ...automation,
  id: '01a1a000-0000-7000-8000-000000000108',
  handle: 'night-train-archive',
  displayName: 'Night Train Archive',
};
export const publisher = {
  ...automation,
  id: '01a1a000-0000-7000-8000-000000000111',
  handle: 'atlas-publisher',
  displayName: 'Atlas Publisher',
};
export const handlelessGroup = {
  ...organization,
  id: '01a1a000-0000-7000-8000-000000000115',
  displayName: null,
  handle: null,
};
const unnamedGroups = Array.from({ length: 5 }, (_, index) => ({
  ...handlelessGroup,
  id: handlelessGroup.id.slice(0, -1) + (5 + index),
}));
const admitted = { state: 'admitted' as const };
function operated(account: typeof automation, operator: typeof human | typeof organization, reservationId: string) {
  return {
    operator,
    responsibility: { account, accountId: account.id, reservationId, state: 'current' as const, navigation: admitted },
  };
}
const indexerHold = operated(automation, human, '01a1a000-0000-7000-8000-000000000104');
const archiveHold = operated(archive, human, '01a1a000-0000-7000-8000-000000000109');
const publisherHold = operated(publisher, organization, '01a1a000-0000-7000-8000-000000000112');
const concealed = { state: 'concealed' as const };
type Mode =
  | 'populated'
  | 'unnamed'
  | 'loading'
  | 'paged'
  | 'transfer'
  | 'empty'
  | 'long'
  | 'preparing'
  | 'denied'
  | 'unavailable'
  | 'member'
  | 'missing'
  | 'handleless';
let mode: Mode = 'populated';
export function selectManagementStory(next: Mode) {
  mode = next;
}
export function inventoryExample(): Inventory {
  return {
    account: human,
    viewer: { state: 'current', account: human },
    organizations: {
      state: 'ready',
      items: [{ account: organization, role: 'owner', navigation: admitted }],
      next: null,
    },
    responsibilities: {
      items: [
        { ...indexerHold.responsibility },
        {
          account: null,
          accountId: '01a1a000-0000-7000-8000-000000000105',
          reservationId: '01a1a000-0000-7000-8000-000000000106',
          state: 'reconciling',
          navigation: concealed,
        },
      ],
      next: null,
    },
  };
}
export function detailExample(accountId: string): Detail {
  const group = [organization, readingGroup, ...unnamedGroups].find((group) => group.id === accountId);
  const hold = [indexerHold, archiveHold, publisherHold].find((item) => item.responsibility.accountId === accountId);
  const isOrganization = !!group;
  const self = accountId === human.id;
  return {
    account: group ?? hold?.responsibility.account ?? human,
    self,
    role: isOrganization ? 'owner' : null,
    operator: hold?.operator ?? null,
    relation: hold
      ? { operatorAccountId: hold.operator.id, reservationId: hold.responsibility.reservationId, version: '2' }
      : null,
    members: {
      state: 'ready',
      items: isOrganization ? [{ accountId: human.id, account: human, role: 'owner' }] : [],
      next: null,
    },
    responsibilities: self
      ? inventoryExample().responsibilities
      : group === organization
        ? {
            items: [{ ...publisherHold.responsibility }],
            next: null,
          }
        : null,
  };
}
function refusal() {
  if (mode === 'denied') return { status: 403, code: 'forbidden' };
  if (mode === 'unavailable') return { status: 503, code: 'dependency_unavailable' };
  if (mode === 'missing') return { status: 404, code: 'not_found' };
}
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/me/managedAccounts',
    story: ({ request }) => {
      if (mode === 'loading') return new Promise(() => {});
      const error = refusal();
      if (error) return error;
      const value = inventoryExample();
      if (mode === 'unnamed') {
        value.organizations.items = unnamedGroups.map((account) => ({ account, role: 'owner', navigation: admitted }));
        value.responsibilities.items = [];
      }
      if (mode === 'empty' || mode === 'preparing') {
        value.organizations = { state: mode === 'preparing' ? 'preparing' : 'ready', items: [], next: null };
        value.responsibilities = { items: [], next: null };
      }
      if (mode === 'member') {
        value.organizations.items = [{ account: readingGroup, role: 'member', navigation: { state: 'unavailable' } }];
        value.responsibilities.items = [];
      }
      if (mode === 'transfer') {
        value.responsibilities.items = [
          {
            account: archive,
            accountId: archive.id,
            reservationId: archiveHold.responsibility.reservationId,
            state: 'reconciling',
            navigation: { state: 'unavailable' },
          },
        ];
      }
      if (mode === 'paged') {
        const query = new URL(request.url).searchParams;
        if (query.get('organizationsCursor') === 'groups-2') {
          value.organizations.items = [{ account: readingGroup, role: 'member', navigation: admitted }];
        } else value.organizations.next = 'groups-2';
        if (query.get('operatorsCursor') === 'operators-2') {
          value.responsibilities.items = [{ ...archiveHold.responsibility }];
        } else value.responsibilities.next = 'operators-2';
      }
      if (mode === 'long') {
        value.organizations.items = [
          {
            account: {
              ...organization,
              displayName:
                'The International Association for Carefully Maintained Independent Bibliographic Archives and Editorial Collections',
            },
            role: 'owner',
            navigation: admitted,
          },
        ];
        value.organizations.next = 'illustrative-organization-continuation';
      }
      return { status: 200, ...value };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/management$/,
    story: ({ match }) => {
      const error = refusal();
      if (error) return error;
      const value = detailExample(match![1]!);
      if ((mode === 'member' && value.account.kind === 'organization') || value.account.id === readingGroup.id) {
        value.role = 'member';
        value.members = { state: 'denied', items: [], next: null };
        value.responsibilities = null;
      }
      if (mode === 'handleless') {
        value.account = { ...value.account, handle: null, displayName: null };
      }
      if (mode === 'long') {
        value.account = {
          ...value.account,
          displayName:
            'The International Association for Carefully Maintained Independent Bibliographic Archives and Editorial Collections',
        };
      }
      if (mode === 'empty') {
        value.members.items = [];
        value.responsibilities = { items: [], next: null };
      }
      return { status: 200, ...value };
    },
  },
];
