import type { KernelClient } from '@rezics/client';
import { isPlatformClosedProblem } from '../../kernel/platform-closed';
import { validExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import { nativeMembershipEffect } from '../realm-leave-recovery.ts';
import type { MemberRemovalIntent, MemberRemovalResult } from './source';

type MembersGet = ReturnType<KernelClient['realms']>['members']['get'];
type MembersOptions = NonNullable<Parameters<MembersGet>[0]>;
type MembersQuery = NonNullable<MembersOptions['query']>;
type MembersResponse = NonNullable<Awaited<ReturnType<MembersGet>>['data']>;

/** Browser operands add a session subject assertion, never credentials or authority. */
export type RealmMembersReadInput = Parameters<KernelClient['realms']>[0] &
  MembersQuery & { realmId: MembersResponse['realmId']; viewerId: string };
export type NativeRealmMember = NonNullable<MembersResponse['selected']>;
export type NativeRealmMemberRow = MembersResponse['items'][number];
export type NativeRealmMemberAction = NativeRealmMember['actions'][keyof NativeRealmMember['actions']];

/** Correlations admitted at the HTTP boundary, refining the installed response without replacing it. */
export type NativeRealmMembersPage = MembersResponse &
  (
    | { state: 'preparing'; viewer: null; items: []; selected: null }
    | { state: 'ready'; viewer: NonNullable<MembersResponse['viewer']> }
  );
export type NativeRealmMembersRead =
  | { kind: 'ready'; page: NativeRealmMembersPage }
  | { kind: 'preparing' | 'denied' | 'concealed' | 'expired' | 'unavailable' | 'failed' };

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const id = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const keys = (v: Record<string, unknown>, allowed: string[]) =>
  Object.keys(v).every((key) => allowed.includes(key)) && allowed.every((key) => key in v);
const nullableText = (v: unknown, max: number) => v === null || text(v, max);

export function validateRealmMembersRead(input: unknown): RealmMembersReadInput {
  if (
    !record(input) ||
    !id(input.realmId) ||
    !id(input.viewerId) ||
    (input.cursor !== undefined && !text(input.cursor, 4096)) ||
    (input.accountId !== undefined && !id(input.accountId))
  )
    throw new Error('Invalid Realm member read');
  return {
    realmId: input.realmId,
    viewerId: input.viewerId,
    ...(input.cursor === undefined ? {} : { cursor: input.cursor as string }),
    ...(input.accountId === undefined ? {} : { accountId: input.accountId as string }),
  };
}

export type RealmMemberRemoveInput = MemberRemovalIntent & ExpectedReader;

export function validateRealmMemberRemove(input: unknown): RealmMemberRemoveInput {
  if (
    !record(input) ||
    !validExpectedReader(input) ||
    !id(input.expectedReader) ||
    !id(input.realmId) ||
    !id(input.accountId) ||
    !id(input.idempotencyKey) ||
    !text(input.episode, 64) ||
    !input.episode ||
    !text(input.authority, 64) ||
    !input.authority
  )
    throw new Error('Invalid Realm member removal');
  return {
    realmId: input.realmId,
    accountId: input.accountId,
    episode: input.episode,
    authority: input.authority,
    idempotencyKey: input.idempotencyKey,
    expectedReader: input.expectedReader,
    expectedCredential: input.expectedCredential,
  };
}

export async function removeNativeRealmMember(
  client: KernelClient,
  intent: MemberRemovalIntent,
  authorization: string,
): Promise<MemberRemovalResult> {
  const { realmId, accountId, episode, authority, idempotencyKey } = intent;
  try {
    const result = await client
      .realms({ realmId })
      .members({ accountId })
      .delete(
        { episode, authority },
        { headers: { authorization, 'idempotency-key': JSON.stringify(idempotencyKey) } },
      );
    const receipt: unknown = result.data;
    if (
      result.status === 202 &&
      !result.error &&
      record(receipt) &&
      keys(receipt, ['realmId', 'accountId', 'episode', 'workflowId']) &&
      receipt.realmId === realmId &&
      receipt.accountId === accountId &&
      receipt.episode === episode &&
      text(receipt.workflowId, 200) &&
      receipt.workflowId
    )
      return { kind: 'accepted', receipt: { realmId, accountId, episode, workflowId: receipt.workflowId } };
    if (result.status === 401 || result.status === 403 || result.status === 404) return { kind: 'denied' };
    if (result.status === 412) return { kind: 'changed' };
    const problem = result.error?.value;
    if (
      isPlatformClosedProblem(result.status, problem) ||
      nativeMembershipEffect(result.status, problem) === 'not-applied'
    )
      return { kind: 'rejected' };
  } catch {
    // A lost response does not establish that the native command failed.
  }
  return { kind: 'unknown' };
}

function identity(value: unknown, accountId: string): boolean {
  if (value === null) return true;
  if (!record(value) || value.id !== accountId || !['actor', 'organization'].includes(String(value.kind))) return false;
  return value.state === 'deleted'
    ? keys(value, ['id', 'kind', 'state'])
    : value.state === 'active' &&
        keys(value, ['id', 'kind', 'state', 'handle', 'displayName']) &&
        nullableText(value.handle, 64) &&
        nullableText(value.displayName, 4096);
}

const prohibitedReasons: Extract<NativeRealmMemberAction, { state: 'prohibited' }>['reason'][] = [
  'already_member',
  'already_banned',
  'not_banned',
  'not_authorized',
  'protected_owner_or_moderator',
  'deleted_account',
  'identity_unavailable',
];
function action(
  value: unknown,
  operation: keyof NativeRealmMember['actions'],
  realmId: string,
  accountId: string,
  currentEpisode: string | null,
): value is NativeRealmMemberAction {
  if (!record(value)) return false;
  if (value.state === 'prohibited')
    return keys(value, ['state', 'reason']) && prohibitedReasons.some((reason) => reason === value.reason);
  if (value.state === 'uncertain')
    return (
      keys(value, ['state', 'reason']) &&
      (value.reason === 'authority_unavailable' || value.reason === 'identity_unavailable')
    );
  if (value.state === 'unavailable') return keys(value, ['state', 'reason']) && value.reason === 'no_mounted_method';
  if (
    value.state !== 'available' ||
    !keys(value, ['state', 'method', 'path', 'body', 'expectedStatus', 'outcome']) ||
    !text(value.outcome, 160)
  )
    return false;
  // Advice cannot introduce a different target or an unmounted command.
  const base = `/v1/realms/${realmId}`;
  if (operation === 'addMember')
    return (
      value.method === 'POST' &&
      value.path === `${base}/members` &&
      value.expectedStatus === 202 &&
      record(value.body) &&
      value.body.accountId === accountId &&
      Object.keys(value.body).length === 1
    );
  if (operation === 'ban')
    return (
      value.method === 'PUT' &&
      value.path === `${base}/bans/${accountId}` &&
      value.expectedStatus === 200 &&
      record(value.body) &&
      text(value.body.reason, 1024) &&
      Object.keys(value.body).length === 1
    );
  if (operation === 'unban')
    return (
      value.method === 'DELETE' &&
      value.path === `${base}/bans/${accountId}` &&
      value.expectedStatus === 204 &&
      value.body === null
    );
  if (operation === 'removeMember')
    return (
      currentEpisode !== null &&
      value.method === 'DELETE' &&
      value.path === `${base}/members/${accountId}` &&
      value.expectedStatus === 202 &&
      record(value.body) &&
      keys(value.body, ['episode']) &&
      value.body.episode === currentEpisode
    );
  return false;
}
const actionNames = [
  'addMember',
  'ban',
  'unban',
  'removeMember',
  'reviseRole',
] as const satisfies readonly (keyof NativeRealmMember['actions'])[];

function member(value: unknown, realmId: string): value is NativeRealmMember {
  if (
    !record(value) ||
    !keys(value, ['accountId', 'episode', 'membership', 'identity', 'displayName', 'banState', 'actions']) ||
    !id(value.accountId) ||
    !text(value.episode, 64) ||
    !value.episode ||
    !['member', 'none'].includes(String(value.membership)) ||
    !identity(value.identity, value.accountId) ||
    !text(value.displayName, 4096) ||
    !value.displayName ||
    !['banned', 'clear', 'unknown'].includes(String(value.banState)) ||
    !record(value.actions)
  )
    return false;
  return (
    keys(value.actions, [...actionNames]) &&
    actionNames.every((name) =>
      action(
        (value.actions as Record<string, unknown>)[name],
        name,
        realmId,
        value.accountId as string,
        value.membership === 'member' ? (value.episode as string) : null,
      ),
    )
  );
}
function page(value: unknown, input: RealmMembersReadInput): value is NativeRealmMembersPage {
  if (
    !record(value) ||
    !keys(value, ['realmId', 'realmLabel', 'pageBound', 'state', 'viewer', 'items', 'next', 'selected']) ||
    value.realmId !== input.realmId ||
    !text(value.realmLabel, 4096) ||
    !value.realmLabel ||
    value.pageBound !== (20 satisfies MembersResponse['pageBound']) ||
    !['ready', 'preparing'].includes(String(value.state)) ||
    !Array.isArray(value.items) ||
    value.items.length > (value.pageBound as number) ||
    !nullableText(value.next, 4096)
  )
    return false;
  if (value.state === 'preparing') return value.items.length === 0 && value.selected === null && value.viewer === null;
  if (
    !record(value.viewer) ||
    !keys(value.viewer, ['accountId', 'authority']) ||
    value.viewer.accountId !== input.viewerId ||
    !text(value.viewer.authority, 64) ||
    !value.viewer.authority
  )
    return false;
  if (!value.items.every((row) => member(row, input.realmId) && row.membership === 'member')) return false;
  if (new Set(value.items.map((row) => row.accountId)).size !== value.items.length) return false;
  return (
    value.selected === null ||
    (input.accountId !== undefined &&
      member(value.selected, input.realmId) &&
      value.selected.accountId === input.accountId)
  );
}

/** One installed bounded GET, including exact selection. No hydration, refill, or identity fallback. */
export async function readNativeRealmMembers(
  client: KernelClient,
  input: RealmMembersReadInput,
  authorization: string,
): Promise<NativeRealmMembersRead> {
  const query: MembersQuery = {
    ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    ...(input.accountId === undefined ? {} : { accountId: input.accountId }),
  };
  let result: Awaited<ReturnType<MembersGet>>;
  try {
    result = await client.realms({ realmId: input.realmId }).members.get({
      query,
      headers: { authorization },
      fetch: { cache: 'no-store' },
    });
  } catch {
    return { kind: 'failed' };
  }
  if (result.status === 401 || result.status === 403) return { kind: 'denied' };
  if (result.status === 404) return { kind: 'concealed' };
  const error: unknown = record(result.error) && record(result.error.value) ? result.error.value : result.data;
  if (result.status === 400 && record(error) && error.code === 'invalid_cursor') return { kind: 'expired' };
  if (result.status === 429 || result.status === 503) return { kind: 'unavailable' };
  if (result.status !== 200 || result.error || !page(result.data, input)) return { kind: 'failed' };
  if (new TextEncoder().encode(JSON.stringify(result.data)).byteLength > 600_000) return { kind: 'failed' };
  return result.data.state === 'preparing' ? { kind: 'preparing' } : { kind: 'ready', page: result.data };
}
