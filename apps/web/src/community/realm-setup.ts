import type { KernelClient } from '@rezics/client';
import { pickText } from '@rezics/composition';
import * as v from 'valibot';
import {
  realmPolicyFields,
  realmPolicyOf,
  realmPresets,
  sameRealmPolicy,
  validRealmPolicy,
  type RealmPolicy,
} from './realm-policy';

const id = v.pipe(v.string(), v.uuid());
const title = v.pipe(v.string(), v.minLength(1), v.maxLength(1024));
const summary = v.pipe(v.string(), v.maxLength(4096));
const publicDescription = v.pipe(
  v.string(),
  v.check((input) => [...input].length <= 1024),
);
const common = { key: id };
const contextId = v.exactOptional(id);
export const setupCommandSchema = v.pipe(
  v.variant('step', [
    v.strictObject({
      ...common,
      step: v.literal('address'),
      realmId: id,
      head: id,
      address: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
    }),
    v.strictObject({
      ...common,
      step: v.literal('realm'),
      title,
      summary,
      ...realmPolicyFields,
      publicDescription,
      contextId,
    }),
    v.strictObject({
      ...common,
      step: v.literal('settings'),
      realmId: id,
      head: id,
      title: v.exactOptional(title),
      summary: v.exactOptional(summary),
      visibility: v.exactOptional(realmPolicyFields.visibility),
      discoverability: v.exactOptional(realmPolicyFields.discoverability),
      joinPolicy: v.exactOptional(realmPolicyFields.joinPolicy),
      publicDescription: v.exactOptional(publicDescription),
      contextId,
    }),
  ]),
  v.check((command) => command.step !== 'realm' || validRealmPolicy(command)),
  v.check(
    (command) =>
      command.step !== 'settings' ||
      command.title !== undefined ||
      command.summary !== undefined ||
      command.visibility !== undefined ||
      command.discoverability !== undefined ||
      command.joinPolicy !== undefined ||
      command.publicDescription !== undefined ||
      command.contextId !== undefined,
  ),
);
export type SetupCommand = v.InferOutput<typeof setupCommandSchema>;
export type SetupDraftCommand = SetupCommand extends infer C
  ? C extends SetupCommand
    ? Omit<C, 'key'>
    : never
  : never;
export type SetupRealm = RealmPolicy & {
  id: string;
  head: string;
  title: string;
  summary: string;
  address: string | null;
  publicDescription: string;
  contextId: string | null;
  governanceReadOnly: boolean;
};

type SetupMetadata = RealmPolicy & Pick<SetupRealm, 'title' | 'summary' | 'publicDescription'>;

/** Compare with the head the organizer edited, before accepting a newer baseline. */
export function setupMetadataChanges(realm: SetupRealm | null, draft: SetupMetadata): Partial<SetupMetadata> {
  return {
    ...(draft.title !== (realm?.title ?? '') ? { title: draft.title } : {}),
    ...(draft.summary !== (realm?.summary ?? '') ? { summary: draft.summary } : {}),
    ...(draft.publicDescription !== (realm?.publicDescription ?? '')
      ? { publicDescription: draft.publicDescription }
      : {}),
    // The three choices form one valid policy. Sending only a changed visibility would select native defaults.
    ...(sameRealmPolicy(draft, realm ?? realmPresets.public) ? {} : realmPolicyOf(draft)),
  };
}

export type SetupFailure = {
  kind: 'failure';
  reason: 'conflict' | 'denied' | 'invalid' | 'unavailable';
  status: number;
  /** Actual reader from the same prepared request; absent on local and standalone results. */
  reader?: SetupReaderProvenance;
};
/** A browser may compare a server read with its current subject without receiving credentials. */
export type SetupReaderProvenance = { kind: 'session'; subject: string } | { kind: 'unbound' };
export function setupReaderMatches(reader: SetupReaderProvenance | undefined, expectedSubject: string | null): boolean {
  return reader?.kind === 'session' && !!expectedSubject && reader.subject === expectedSubject;
}
export type SetupResult = SetupFailure | { kind: 'realm'; realm: SetupRealm };
export type SetupSnapshot = {
  kind: 'ready';
  realm: SetupRealm | null;
  permitted: { address: boolean; settings: boolean };
  /** Additive, serializable provenance supplied by the setup server wrappers. */
  reader?: SetupReaderProvenance;
};

export function applySetupResult(snapshot: SetupSnapshot, result: SetupResult): SetupSnapshot {
  if (result.kind !== 'realm') return snapshot;
  const { realm } = result;
  return {
    ...snapshot,
    realm,
    permitted: realm.governanceReadOnly ? { address: false, settings: false } : snapshot.permitted,
  };
}
export type SetupChoice = { id: string; label: string; reader?: SetupReaderProvenance };
export const setupReadSchema = v.strictObject({ realmId: v.optional(id) });
export const setupChoiceSchema = v.strictObject({ id, kind: v.literal('context') });
type Auth = { headers: { authorization: string } };
type Response<T> = { data: T | null; error: unknown; status: number };

function failure(status: number): SetupFailure {
  return {
    kind: 'failure',
    status,
    reason:
      status === 409 || status === 412
        ? 'conflict'
        : status === 401 || status === 403 || status === 404
          ? 'denied'
          : status >= 400 && status < 500
            ? 'invalid'
            : 'unavailable',
  };
}
function read<T>(result: Response<T>): T | SetupFailure {
  return result.error || !result.data || result.status >= 400 ? failure(result.status) : result.data;
}
function failed(value: unknown): value is SetupFailure {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'failure';
}
type RealmWire = NonNullable<Awaited<ReturnType<KernelClient['realms']['post']>>['data']>['realm'];
function realmOf(realm: RealmWire): SetupRealm {
  return {
    id: realm.realmId,
    head: realm.headRevisionId,
    title: realm.title,
    summary: realm.summary,
    address: realm.address,
    ...realmPolicyOf(realm),
    publicDescription: realm.publicDescription,
    contextId: realm.contextId,
    governanceReadOnly: realm.ownershipState === 'orphaned' || realm.governanceReadOnly === true,
  };
}

/** Receipt retries keep the complete original command, including its expected head. */
export function setupAttempt(previous: SetupCommand | null, draft: SetupDraftCommand, key: string): SetupCommand {
  return previous ?? Object.freeze({ ...draft, key });
}
/** A definite refusal permits editing; an ambiguous outcome must first replay the saved request. */
export function retainSetupAttempt(result: SetupResult): boolean {
  return result.kind === 'failure' && result.reason === 'unavailable';
}

export async function commandSetup(
  client: KernelClient,
  authorization: string,
  command: SetupCommand,
): Promise<SetupResult> {
  const headers = { authorization, 'idempotency-key': JSON.stringify(command.key) };
  const match = { headers: { ...headers, 'if-match': 'head' in command ? JSON.stringify(command.head) : '' } };
  switch (command.step) {
    case 'address': {
      const data = read(
        await client.realms({ realmId: command.realmId }).address.put({ address: command.address }, match),
      );
      return failed(data) ? data : { kind: 'realm', realm: realmOf(data.realm) };
    }
    case 'realm': {
      const { step, key, ...body } = command;
      const data = read(await client.realms.post(body, { headers }));
      return failed(data) ? data : { kind: 'realm', realm: realmOf(data.realm) };
    }
    case 'settings': {
      const { step, key, head, realmId, ...body } = command;
      const data = read(await client.realms({ realmId }).patch(body, match));
      return failed(data) ? data : { kind: 'realm', realm: realmOf(data.realm) };
    }
  }
}

/** One Realm point read and, for a writable Realm, one current-action batch. */
export async function readSetup(
  client: KernelClient,
  authorization: string,
  realmId?: string,
): Promise<SetupSnapshot | SetupFailure> {
  const auth: Auth = { headers: { authorization } };
  if (!realmId)
    return {
      kind: 'ready',
      realm: null,
      permitted: { address: false, settings: false },
    };
  const realmData = read(await client.realms({ realmId }).get(auth));
  if (failed(realmData)) return realmData;
  const realm = realmOf(realmData.realm);
  if (realm.id !== realmId) return failure(503);
  if (realm.governanceReadOnly) return { kind: 'ready', realm, permitted: { address: false, settings: false } };
  const data = read(await client.viewerActions.post({ resources: [{ type: 'community.realm', id: realmId }] }, auth));
  if (failed(data)) return data;
  const permits = (operation: string) =>
    data.resources.some(
      (resource) =>
        resource.id === realmId &&
        'viewerActions' in resource &&
        resource.viewerActions.some((action) => action.operations.includes(operation)),
    );
  return {
    kind: 'ready',
    realm,
    permitted: { address: permits('realm_address.change'), settings: permits('realm.update') },
  };
}

/** Resolve one existing selection. The write revalidates current readability. */
export async function readSetupChoice(
  client: KernelClient,
  authorization: string,
  input: v.InferOutput<typeof setupChoiceSchema>,
  locale = 'en',
): Promise<SetupChoice | SetupFailure> {
  const auth: Auth = { headers: { authorization } };
  const data = read(await client.contexts({ id: input.id }).get(auth));
  return failed(data)
    ? data
    : { id: data.context.id, label: pickText(data.context.labels, locale).text || data.context.id };
}
