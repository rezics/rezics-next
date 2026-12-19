import * as v from 'valibot';
import { authManagementPageHref, type AuthManagementPagePath } from '../../session/auth-page-routes';

const id = v.pipe(v.string(), v.uuid());
const resourceId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type AuthActionName = 'rename' | 'members' | 'apps' | 'transfer' | 'delete';
type Availability = { state: 'denied' } | { state: 'unavailable'; owner: string };
type AuthAvailability = Availability | { state: 'available'; href: string };
export type ManagedAuthNavigation = {
  accountId: string;
  viewerId: string;
  actions: Record<AuthActionName, AuthAvailability>;
};
export type ManagedAuthTarget = {
  account: { id: string; kind: 'actor' | 'organization' };
  self: boolean;
  role: 'owner' | 'member' | null;
  operator: { id: string } | null;
  relation: { operatorAccountId: string } | null;
};
type AuthManagementEnv = Readonly<{ AUTH_ISSUER?: string; AUTH_MANAGEMENT_PAGE_ROUTES?: string }>;

const authActionsSchema = v.variant('state', [
  v.strictObject({ state: v.literal('unavailable') }),
  v.strictObject({
    state: v.literal('ready'),
    operations: v.pipe(
      v.array(
        v.strictObject({
          operationId: v.picklist([
            'auth.account.rename',
            'auth.organization.membership',
            'auth.organization.apps',
            'auth.operator.transfer',
            'auth.organization.delete',
          ]),
          action: v.string(),
          resource: v.strictObject({
            route: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535)),
            id,
          }),
        }),
      ),
      v.maxLength(5),
      v.check((entries) => new Set(entries.map((entry) => entry.operationId)).size === entries.length),
    ),
  }),
]);
const authBindings = [
  { operationId: 'auth.account.rename', name: 'rename', action: 'account:update', path: '/account/rename' },
  {
    operationId: 'auth.organization.membership',
    name: 'members',
    action: 'organization:membership',
    path: '/organizations/members',
  },
  { operationId: 'auth.organization.apps', name: 'apps', action: 'account:manage', path: '/developers' },
  { operationId: 'auth.operator.transfer', name: 'transfer', action: 'account:manage', path: '/operators/transfer' },
  { operationId: 'auth.organization.delete', name: 'delete', action: 'account:delete', path: '/organizations/delete' },
] as const satisfies readonly {
  operationId:
    | 'auth.account.rename'
    | 'auth.organization.membership'
    | 'auth.organization.apps'
    | 'auth.operator.transfer'
    | 'auth.organization.delete';
  name: AuthActionName;
  action: string;
  path: AuthManagementPagePath;
}[];

function unavailable(owner: string): Extract<Availability, { state: 'unavailable' }> {
  return { state: 'unavailable', owner };
}

/** Settings query selector for the current management target; not an admission check. */
export function managedAccountHref(settingsHref: string, accountId: string): string {
  const url = new URL(settingsHref, 'https://rezics.local');
  url.searchParams.set('managedAccount', accountId);
  url.hash = 'account';
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Project only the real native observation, on the server, through this deployment allowlist. */
export function projectManagedAuthNavigation(
  native: unknown,
  detail: ManagedAuthTarget,
  viewerId: string,
  env: AuthManagementEnv,
): ManagedAuthNavigation {
  const closed = (): ManagedAuthNavigation => ({
    accountId: detail.account.id,
    viewerId,
    actions: {
      rename: unavailable('Accounts authActions'),
      members: unavailable('Accounts authActions'),
      apps: unavailable('Accounts authActions'),
      transfer: unavailable('Accounts authActions'),
      delete: unavailable('Accounts authActions'),
    },
  });
  const parsed = v.safeParse(authActionsSchema, native);
  if (!parsed.success || parsed.output.state !== 'ready') return closed();
  const navigation = closed();
  for (const binding of authBindings) {
    const entry = parsed.output.operations.find((entry) => entry.operationId === binding.operationId);
    const sourceId = binding.name === 'transfer' ? detail.relation?.operatorAccountId : detail.account.id;
    if (entry) {
      if (
        entry.action !== binding.action ||
        entry.resource.id !== sourceId ||
        !resourceId.test(entry.resource.id) ||
        entry.resource.route !== Number.parseInt(entry.resource.id.slice(24, 28), 16) ||
        (binding.name === 'transfer' && detail.operator !== null && detail.operator.id !== sourceId)
      )
        return closed();
    }
    const applicable =
      binding.name === 'rename'
        ? detail.self && detail.account.id === viewerId && detail.account.kind === 'actor' && detail.relation === null
        : binding.name === 'transfer'
          ? detail.account.kind === 'actor' && detail.relation !== null && sourceId !== detail.account.id
          : detail.account.kind === 'organization' &&
            (binding.name !== 'apps' ||
              (detail.role === 'owner' && !detail.self && detail.account.id !== viewerId && resourceId.test(viewerId)));
    if (!entry || !applicable) {
      navigation.actions[binding.name] = { state: 'denied' };
      continue;
    }
    const href = authManagementPageHref(env, binding.path, binding.name === 'rename' ? undefined : detail.account.id);
    navigation.actions[binding.name] = href
      ? { state: 'available', href }
      : unavailable('accounts/management/auth-navigation.ts');
  }
  return navigation;
}
