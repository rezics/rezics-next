import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { isRealmContextId } from './realm-context';
import type {
  ContainerLifecycleAdapter,
  ContainerTarget,
  LifecycleIntent,
  LifecycleProblem,
} from './container-lifecycle';

const id = v.pipe(v.string(), v.uuid());
const version = v.pipe(
  v.string(),
  v.regex(/^(0|[1-9][0-9]{0,18})$/),
  v.check((value) => /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n),
);
export const containerLifecycleTargetSchema = v.strictObject({ kind: v.literal('realm'), id });
export const lifecycleRestoredRevisionSchema = v.strictObject({ head: id, version });
const target = containerLifecycleTargetSchema;
export const lifecycleReadSchema = v.strictObject({ target, contextId: v.optional(v.nullable(id)) });
export const lifecycleCommandSchema = v.strictObject({
  target,
  action: v.picklist(['remove', 'restore']),
  expectedHead: id,
  expectedVersion: version,
  idempotencyKey: id,
  reason: v.pipe(
    v.string(),
    v.check((value) => [...value].length <= 1024 && !value.includes('\0')),
  ),
  contextId: v.nullable(id),
});
export const lifecycleDestinationSchema = v.strictObject({ target, contextId: v.nullable(id) });

type RealmEndpoint = ReturnType<KernelClient['realms']>;
type NativeLifecycle = NonNullable<Awaited<ReturnType<RealmEndpoint['lifecycle']['get']>>['data']>['container'];
type Observation = {
  head: string;
  contextId: string | null;
  realmId: string;
  orphaned: boolean;
};
type Reply = { status: number; error: unknown };
function refused(reply: Reply): LifecycleProblem | { kind: 'unavailable' } {
  if (reply.status < 400 || reply.status >= 500) return { kind: 'unavailable' };
  const value = reply.error && typeof reply.error === 'object' && 'value' in reply.error ? reply.error.value : null;
  if (!value || typeof value !== 'object' || !('code' in value) || typeof value.code !== 'string')
    return { kind: 'unavailable' };
  return { kind: 'refused', status: reply.status, code: value.code };
}
function matches(container: NativeLifecycle, anchor: ContainerTarget) {
  return container.kind === anchor.kind && container.id === anchor.id;
}
function sameLifecycle(a: NativeLifecycle, b: NativeLifecycle) {
  return (
    a.kind === b.kind &&
    a.id === b.id &&
    a.headRevisionId === b.headRevisionId &&
    a.version === b.version &&
    a.state === b.state
  );
}

function readNativeLifecycle(client: KernelClient, anchor: ContainerTarget, authorization: string) {
  const auth = { headers: { authorization }, fetch: { cache: 'no-store' } } as const;
  return client.realms({ realmId: anchor.id }).lifecycle.get(auth);
}

/** Generated mounted methods only. Native flags decide role, remover, clock and platform eligibility. */
export function nativeContainerLifecycleAdapter(
  client: KernelClient,
  authorization: string,
  locale: string,
): ContainerLifecycleAdapter {
  const auth = { headers: { authorization } };
  const lifecycle = (anchor: ContainerTarget) => readNativeLifecycle(client, anchor, authorization);
  async function ordinary(anchor: ContainerTarget): Promise<Observation | null> {
    const read = await client.realms({ realmId: anchor.id }).get(auth);
    const realm = read.error ? undefined : read.data?.realm;
    if (
      !realm ||
      realm.realmId !== anchor.id ||
      realm.state !== 'active' ||
      (realm.contextId !== null && !isRealmContextId(realm.contextId))
    )
      return null;
    return {
      head: realm.headRevisionId,
      contextId: realm.contextId,
      realmId: realm.realmId,
      orphaned: realm.ownershipState === 'orphaned' || realm.governanceReadOnly,
    };
  }
  async function destinationBinding(anchor: ContainerTarget) {
    const current = await ordinary(anchor);
    if (!current) return null;
    const read = await lifecycle(anchor);
    const container = read.error ? undefined : read.data?.container;
    if (
      !container ||
      !matches(container, anchor) ||
      container.state !== 'active' ||
      container.headRevisionId !== current.head
    )
      return null;
    return { ...current, version: container.version };
  }
  return {
    async read(anchor, observedContextId = null) {
      const before = await lifecycle(anchor);
      if (before.error || !before.data) return refused(before);
      const container = before.data.container;
      if (!matches(container, anchor)) return { kind: 'unavailable' };
      if (container.state === 'removed') {
        // The ordinary reader intentionally withholds removed containers. A retained pointer is data only.
        return {
          kind: 'ready',
          snapshot: {
            target: anchor,
            head: container.headRevisionId,
            version: container.version,
            state: 'removed',
            contextId: observedContextId,
            actions: container.mayRestore ? ['restore'] : [],
          },
        };
      }
      const current = await ordinary(anchor);
      if (!current || current.head !== container.headRevisionId) return { kind: 'unavailable' };
      const admission = await client.viewerActions.post(
        { resources: [{ type: `community.${anchor.kind}`, id: anchor.id }] },
        auth,
      );
      if (admission.error || !admission.data) return refused(admission);
      const admitted = admission.data.resources.some(
        (resource) =>
          resource.type === `community.${anchor.kind}` &&
          resource.id === anchor.id &&
          'viewerActions' in resource &&
          resource.viewerActions.some(
            (entry) => entry.action === 'moderation:takedown' && entry.operations.includes('realm.remove'),
          ),
      );
      const final = await ordinary(anchor);
      const after = await lifecycle(anchor);
      if (
        !final ||
        JSON.stringify(final) !== JSON.stringify(current) ||
        after.error ||
        !after.data ||
        !sameLifecycle(container, after.data.container)
      )
        return { kind: 'unavailable' };
      return {
        kind: 'ready',
        snapshot: {
          target: anchor,
          head: container.headRevisionId,
          version: container.version,
          contextId: current.contextId,
          state: current.orphaned ? 'orphaned' : 'active',
          actions: !current.orphaned && admitted && after.data.container.mayRemove ? ['remove'] : [],
        },
      };
    },
    async change(intent: LifecycleIntent) {
      const parsed = v.safeParse(lifecycleCommandSchema, intent);
      if (!parsed.success || (intent.action === 'remove' && !intent.reason.trim()))
        return { kind: 'refused', status: 400, code: 'invalid_request' };
      const command = parsed.output;
      const endpoint = client.realms({ realmId: command.target.id });
      const headers = {
        authorization,
        'if-match': JSON.stringify(command.expectedHead),
        'idempotency-key': JSON.stringify(command.idempotencyKey),
      };
      const response =
        command.action === 'remove'
          ? await endpoint.removal.post(
              { expectedVersion: command.expectedVersion, reason: command.reason },
              { headers },
            )
          : await endpoint.restoration.post({ expectedVersion: command.expectedVersion }, { headers });
      if (response.error || !response.data) return refused(response);
      const result = response.data.container;
      if (
        result.kind !== command.target.kind ||
        result.id !== command.target.id ||
        result.state !== (command.action === 'remove' ? 'removed' : 'active') ||
        result.headRevisionId !== command.expectedHead ||
        BigInt(result.version) !== BigInt(command.expectedVersion) + 1n
      )
        return { kind: 'unavailable' };
      // This echoes the observed pointer; the acknowledgement supplies no Context or destination authority.
      return {
        kind: 'confirmed',
        target: command.target,
        action: command.action,
        head: result.headRevisionId,
        contextId: command.contextId,
      };
    },
    async destination(anchor, contextId) {
      const before = await destinationBinding(anchor);
      if (!before || before.contextId !== contextId) return { kind: 'unavailable' };
      if (contextId !== null) {
        const context = await client.contexts({ id: contextId }).get(auth);
        if (context.error || context.data?.context.id !== contextId) return { kind: 'unavailable' };
      }
      const final = await destinationBinding(anchor);
      if (!final || JSON.stringify(final) !== JSON.stringify(before)) return { kind: 'unavailable' };
      return {
        kind: 'available',
        target: anchor,
        contextId,
        href: `/${locale}/realms/${encodeURIComponent(final.realmId)}`,
      };
    },
  };
}

/** A fresh recovery visit carries only a target. Native advice and the exact command own authorization. */
export function nativeContainerRecoveryAdapter(
  client: KernelClient,
  authorization: string,
  locale: string,
): ContainerLifecycleAdapter {
  const auth = { headers: { authorization }, fetch: { cache: 'no-store' } } as const;
  const lifecycle = (anchor: ContainerTarget) => readNativeLifecycle(client, anchor, authorization);
  const commands = nativeContainerLifecycleAdapter(client, authorization, locale);
  async function ordinaryBinding(anchor: ContainerTarget, head: string) {
    const read = await client.realms({ realmId: anchor.id }).get(auth);
    const realm = read.error ? undefined : read.data?.realm;
    if (realm?.realmId !== anchor.id || realm.state !== 'active' || realm.headRevisionId !== head) return;
    if (realm.contextId === null || isRealmContextId(realm.contextId)) return realm.contextId;
  }
  return {
    async read(anchor) {
      const response = await lifecycle(anchor);
      if (response.error || !response.data || !matches(response.data.container, anchor)) return { kind: 'unavailable' };
      const container = response.data.container;
      return {
        kind: 'ready',
        snapshot: {
          target: anchor,
          head: container.headRevisionId,
          version: container.version,
          state: container.state,
          contextId: null,
          actions: container.state === 'removed' && container.mayRestore ? ['restore'] : [],
        },
      };
    },
    async change(intent) {
      if (intent.action !== 'restore' || intent.contextId !== null)
        return { kind: 'refused', status: 400, code: 'invalid_request' };
      return commands.change(intent);
    },
    async destination(anchor, contextId, restored) {
      if (contextId !== null || !restored) return { kind: 'unavailable' };
      const binding = await ordinaryBinding(anchor, restored.head);
      if (binding === undefined) return { kind: 'unavailable' };
      if (binding !== null) {
        const context = await client.contexts({ id: binding }).get(auth);
        if (context.error || context.data?.context.id !== binding) return { kind: 'unavailable' };
      }
      const final = await lifecycle(anchor);
      const container = final.error ? undefined : final.data?.container;
      if (
        !container ||
        !matches(container, anchor) ||
        container.state !== 'active' ||
        container.headRevisionId !== restored.head ||
        container.version !== restored.version
      )
        return { kind: 'unavailable' };
      if ((await ordinaryBinding(anchor, restored.head)) !== binding) return { kind: 'unavailable' };
      const href = `/${locale}/realms/${encodeURIComponent(anchor.id)}`;
      return { kind: 'available', target: anchor, contextId: null, href };
    },
  };
}
