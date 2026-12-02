import type { Pool } from 'pg';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { admitGroup } from '../access/gates/admission.ts';
import { resourceAuthorization } from '../access/resource-authorization.ts';
import { authoritativeTimeValue, commandTime, runCommand, type CommandTransaction } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { realmGovernanceAuthorization } from '../community/realm-governance.ts';
import { readRealm, readRealmSettingsHead } from '../community/realm-read.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import {
  SPATIAL_BINDING_LIMIT,
  SPATIAL_PAGE_LIMIT,
  type SpatialAnnotation,
  type SpatialBinding,
  type SpatialBindingFilter,
  type SpatialCommandContext,
  type SpatialAnchor,
  type SpatialFrame,
  type SpatialReadContext,
  type SpatialReference,
  type SpatialScope,
  type SpatialScopeInput,
  type SpatialSource,
  type SpatialSourceReader,
} from './spatial-contract.ts';
import {
  describeSpatialSelector,
  SpatialGeometryError,
  validateSpatialFrameDefinition,
  validateSpatialSelector,
} from './spatial-geometry.ts';
import { createSpatialStore, type SpatialStore } from './spatial-store.ts';

type Dependencies = {
  pool: Pool;
  access: Access;
  clock?: () => Date;
  cursorKeys: KeyRing;
  readSource: SpatialSourceReader;
};
type FrameInput = { scope?: SpatialScopeInput; definition: unknown; revise?: SpatialReference };
type AnchorInput = { frame: SpatialReference; selector: unknown; revise?: SpatialReference };
type BindingInput = { anchor: SpatialReference; source: SpatialSource; revise?: SpatialReference };
type RemoveInput = SpatialReference & { kind: 'frame' | 'anchor' | 'binding' };
type ListInput = { filter: SpatialBindingFilter; limit?: number; cursor?: string };
type ReferenceChain = { binding: SpatialBinding; anchor: SpatialAnchor; frame: SpatialFrame };

const GATE = 'geo_read';
const CURSOR_DOMAIN = 'geo.spatial-annotations';
const CURSOR_LIFETIME_MS = 15 * 60 * 1000;

function invalid(): never {
  throw new ProblemError('invalid_request');
}

function missing(): never {
  throw new ProblemError('not_found');
}

function conflict(): never {
  throw new ProblemError('conflict');
}

function route(id: string): number {
  return routeOf(id) ?? invalid();
}

function reference(input: SpatialReference) {
  route(input.id);
  route(input.versionId);
}

function pin({ id, versionId }: SpatialReference): SpatialReference {
  return { id, versionId };
}

function validateGeometry<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (error instanceof SpatialGeometryError) invalid();
    throw error;
  }
}

function checkedSource(source: SpatialSource) {
  if (source.kind !== 'post' && source.kind !== 'discussion') invalid();
  const sourceRoute = route(source.threadId);
  if (route(source.postId) !== sourceRoute || route(source.revisionId) !== sourceRoute) invalid();
  return { kind: source.kind, threadId: source.threadId, postId: source.postId, revisionId: source.revisionId };
}

function owner(scope: SpatialScope): string {
  return scope.kind === 'realm' ? scope.realmId : scope.accountId;
}

function isDirectAccount(actor: Actor, accountId: string): boolean {
  return actor.kind === 'account' && actor.accountId === accountId && actor.requestedBy === null;
}

function makeScope(input: SpatialScopeInput | undefined, actor: Actor): SpatialScope {
  if (input?.kind === 'realm') {
    route(input.realmId);
    return { kind: 'realm', realmId: input.realmId };
  }
  if (input?.kind !== 'public' && input?.kind !== 'private') invalid();
  if (actor.kind !== 'account' || actor.requestedBy !== null) throw new ProblemError('forbidden');
  return { kind: input.kind, accountId: actor.accountId };
}

function sourceOptions(scope: SpatialScope) {
  if (scope.kind === 'realm') return { realmId: scope.realmId };
  return { requirePublic: scope.kind === 'public' };
}

async function loadChain(store: SpatialStore, binding: SpatialBinding): Promise<ReferenceChain | null> {
  const anchor = await store.readAnchor(binding.anchor.id, binding.anchor.versionId);
  if (!anchor) return null;
  const frame = await store.readFrame(anchor.frame.id, anchor.frame.versionId);
  return frame ? { binding, anchor, frame } : null;
}

function scopeOfActor({ actor }: SpatialReadContext) {
  return actor.kind === 'account' ? [actor.accountId, actor.clientId, actor.requestedBy] : [];
}

export function createSpatialAnnotations(dependencies: Dependencies) {
  const { pool, access, cursorKeys, readSource } = dependencies;
  const clock = dependencies.clock ?? (() => new Date());

  function admission(context: SpatialReadContext, clientAction: 'geo:read' | 'geo:annotate') {
    return admitGroup({
      pool,
      access: () => access,
      actor: context.actor,
      group: GATE,
      clientAction,
      deadline: context.deadline,
      clock,
    });
  }

  function readStore<T>(context: SpatialReadContext, read: (store: SpatialStore) => Promise<T>) {
    return withBoundedReadOnlyTransaction(pool, context.deadline, (client) => read(createSpatialStore(client)));
  }

  async function mayReadScope(scope: SpatialScope, context: SpatialReadContext) {
    if (scope.kind === 'realm') return !!(await readRealm({ pool, access }, context.actor, scope.realmId, context));
    if (scope.kind === 'private' && !isDirectAccount(context.actor, scope.accountId)) return false;
    return withBoundedReadConnection(pool, context.deadline, async (client) => {
      const [state] = await readNativeAccountStates(client, [scope.accountId]);
      return state?.state === 'active' && !state.fenced;
    });
  }

  async function requireWriteScope(scope: SpatialScope, context: SpatialReadContext) {
    if (scope.kind === 'realm') {
      if (!(await mayReadScope(scope, context))) missing();
    } else if (!isDirectAccount(context.actor, scope.accountId)) missing();
  }

  async function write(
    context: SpatialCommandContext,
    scope: SpatialScope,
    subjectRoute: number,
    kind: 'frame' | 'anchor' | 'binding',
    input: FrameInput | AnchorInput | BindingInput | RemoveInput,
    body: (tx: CommandTransaction) => Promise<SpatialReference>,
    source?: SpatialSource,
  ) {
    const { actor, key, deadline } = context;
    if (actor.kind !== 'account') throw new ProblemError('forbidden');
    const id = owner(scope);
    if (scope.kind !== 'realm' && !isDirectAccount(actor, id)) missing();
    const resource = { id, route: route(id) };
    const partition = partitionOf(subjectRoute);
    const native = resourceAuthorization({
      access,
      actor,
      action: scope.kind === 'realm' ? 'realm:manage' : 'account:update',
      anchor: {
        resource,
        async validate(client, time) {
          if (scope.kind === 'realm') return !!(await readRealmSettingsHead(client, id, authoritativeTimeValue(time)));
          const [state] = await readNativeAccountStates(client, [id]);
          return state?.state === 'active' && !state.fenced;
        },
      },
      context: { pool, partition, deadline },
    });
    const scoped = scope.kind === 'realm' ? realmGovernanceAuthorization(native, resource) : native;
    const verb = 'kind' in input ? 'delete' : input.revise ? 'revise' : 'create';
    const operation = `geo.spatial.${kind}.${verb}`;
    const adopted = new WeakSet<object>();
    const result = await runCommand(
      pool,
      {
        partition,
        basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
        deadline,
        clock: dependencies.clock,
        receipt: {
          actorAccountId: actor.accountId,
          kind: operation,
          key,
          digest: requestDigest(operation, actor, input),
        },
        authorization: {
          ...scoped,
          async prepare(attempt) {
            await admission(context, 'geo:annotate');
            const proof = await scoped.prepare!(attempt);
            if (source) {
              const options = sourceOptions(scope);
              if (await readSource(source, context, { ...options, write: true })) adopted.add(attempt.time);
              // Replaying an already applied bind still checks current edit authority and its retained source.
              else if (!(await readSource(source, context, { ...options, write: 'retained' }))) missing();
            }
            return proof;
          },
        },
      },
      async (tx) => {
        if (source && !adopted.has(commandTime(tx)!)) missing();
        return {
          value: await body(tx),
          events: [{ type: `com.rezics.geo.spatial.${kind}.${verb}.v1`, data: {} }],
        };
      },
    );
    return result.value;
  }

  async function putFrame(input: FrameInput, context: SpatialCommandContext) {
    await admission(context, 'geo:annotate');
    const { revise } = input;
    if (revise && input.scope !== undefined) invalid();
    if (revise) reference(revise);
    const current = revise ? await readStore(context, (store) => store.readFrame(revise.id)) : null;
    if (revise && !current) missing();
    const scope = current?.scope ?? makeScope(input.scope, context.actor);
    await requireWriteScope(scope, context);
    const definition = validateGeometry(() => validateSpatialFrameDefinition(input.definition));
    const previous = current?.definition;
    if (scope.kind === 'public' && definition.kind !== 'earth') invalid();
    if (previous && previous.kind !== definition.kind) invalid();
    if (previous?.kind === 'cartesian' && definition.kind === 'cartesian' && previous.spaceId !== definition.spaceId)
      invalid();
    const targetRoute = route(owner(scope));
    const frame = { id: current?.id ?? newId(targetRoute), versionId: newId(targetRoute), definition, scope };
    return write(context, scope, targetRoute, 'frame', input, async (tx) => {
      if (!(await createSpatialStore(tx).appendFrame(frame, revise?.versionId ?? null))) conflict();
      return pin(frame);
    });
  }

  async function putAnchor(input: AnchorInput, context: SpatialCommandContext) {
    await admission(context, 'geo:annotate');
    reference(input.frame);
    const { revise } = input;
    if (revise) reference(revise);
    const frame = await readStore(context, (store) => store.readFrame(input.frame.id, input.frame.versionId));
    if (!frame) missing();
    await requireWriteScope(frame.scope, context);
    const selector = validateGeometry(() => validateSpatialSelector(frame.definition, input.selector));
    const targetRoute = route(frame.id);
    const anchor = { id: revise?.id ?? newId(targetRoute), versionId: newId(targetRoute), frame: pin(frame), selector };
    return write(context, frame.scope, targetRoute, 'anchor', input, async (tx) => {
      const store = createSpatialStore(tx);
      if (!(await store.readFrame(frame.id, frame.versionId, true))) missing();
      if (revise) {
        const current = await store.readAnchor(revise.id);
        if (!current || current.frame.id !== frame.id) missing();
      }
      if (!(await store.appendAnchor(anchor, revise?.versionId ?? null))) conflict();
      return pin(anchor);
    });
  }

  async function putBinding(input: BindingInput, context: SpatialCommandContext) {
    await admission(context, 'geo:annotate');
    reference(input.anchor);
    const { revise } = input;
    if (revise) reference(revise);
    const source = checkedSource(input.source);
    const ancestry = await readStore(context, async (store) => {
      const anchor = await store.readAnchor(input.anchor.id, input.anchor.versionId);
      const frame = anchor && (await store.readFrame(anchor.frame.id, anchor.frame.versionId));
      return anchor && frame ? { anchor, frame } : null;
    });
    if (!ancestry) missing();
    const { anchor, frame } = ancestry;
    await requireWriteScope(frame.scope, context);
    const targetRoute = route(frame.id);
    const binding = {
      id: revise?.id ?? newId(targetRoute),
      versionId: newId(targetRoute),
      anchor: pin(anchor),
      source,
    };
    return write(
      context,
      frame.scope,
      targetRoute,
      'binding',
      input,
      async (tx) => {
        const store = createSpatialStore(tx);
        if (!(await store.readFrame(frame.id, frame.versionId, true))) missing();
        if (!(await store.readAnchor(anchor.id, anchor.versionId, true))) missing();
        if (revise) {
          const current = await store.readBinding(revise.id);
          if (!current || current.anchor.id !== anchor.id) missing();
          if (
            current.source.kind !== source.kind ||
            current.source.postId !== source.postId ||
            current.source.threadId !== source.threadId
          )
            invalid();
        }
        const result = await store.appendBinding(binding, revise?.versionId ?? null);
        if (result === 'capacity') throw new ProblemError('conflict', { detail: 'This annotation list is full.' });
        if (result !== 'written') conflict();
        return pin(binding);
      },
      source,
    );
  }

  async function remove(input: RemoveInput, context: SpatialCommandContext) {
    await admission(context, 'geo:annotate');
    reference(input);
    const scope = await readStore(context, (store) => store.readScope(input.kind, input.id));
    if (!scope) missing();
    await requireWriteScope(scope, context);
    return write(context, scope, route(owner(scope)), input.kind, input, async (tx) => {
      const store = createSpatialStore(tx);
      const { id, versionId } = input;
      const deleted =
        input.kind === 'frame'
          ? await store.deleteFrame(id, versionId)
          : input.kind === 'anchor'
            ? await store.deleteAnchor(id, versionId)
            : await store.deleteBinding(id, versionId);
      if (!deleted) conflict();
      return pin(input);
    });
  }

  async function present(chain: ReferenceChain, context: SpatialReadContext, scopes: Map<string, boolean>) {
    const { binding, frame, anchor } = chain;
    const key = `${frame.scope.kind}:${owner(frame.scope)}`;
    const visible = scopes.get(key) ?? (await mayReadScope(frame.scope, context));
    scopes.set(key, visible);
    if (!visible) return null;
    const source = await readSource(binding.source, context, sourceOptions(frame.scope));
    if (!source) return null;
    return {
      binding: pin(binding),
      frame: { ...pin(frame), scope: frame.scope.kind, definition: frame.definition },
      anchor: {
        ...pin(anchor),
        selector: anchor.selector,
        description: describeSpatialSelector(frame.definition, anchor.selector),
      },
      source: { ...binding.source, ...source },
    } satisfies SpatialAnnotation;
  }

  async function read(id: string, versionId: string | undefined, context: SpatialReadContext) {
    await admission(context, 'geo:read');
    route(id);
    if (versionId !== undefined) route(versionId);
    const chain = await readStore(context, async (store) => {
      const binding = await store.readBinding(id, versionId);
      return binding && loadChain(store, binding);
    });
    if (!chain) missing();
    const item = await present(chain, context, new Map());
    if (!item) missing();
    await admission(context, 'geo:read');
    return item;
  }

  async function list(input: ListInput, context: SpatialReadContext) {
    await admission(context, 'geo:read');
    const filter = input.filter;
    const filterKey = 'frameId' in filter ? ['frame', filter.frameId] : [filter.source.kind, filter.source.postId];
    route(filterKey[1]!);
    if ('source' in filter && filter.source.kind !== 'post' && filter.source.kind !== 'discussion') invalid();
    const limit = input.limit ?? 10;
    if (!Number.isInteger(limit) || limit < 1 || limit > SPATIAL_PAGE_LIMIT) invalid();
    const cursorScope = JSON.stringify([scopeOfActor(context), filterKey]);
    const now = clock().getTime();
    let after: string | null = null;
    if (input.cursor !== undefined) {
      const value = unseal(cursorKeys, CURSOR_DOMAIN, input.cursor);
      if (
        !Array.isArray(value) ||
        value.length !== 3 ||
        value[0] !== cursorScope ||
        typeof value[1] !== 'string' ||
        routeOf(value[1]) === null ||
        typeof value[2] !== 'number' ||
        value[2] <= now ||
        value[2] > now + CURSOR_LIFETIME_MS
      )
        throw new ProblemError('invalid_cursor');
      after = value[1];
    }
    const candidates = await readStore(context, async (store) => {
      const rows = await store.listBindings(filter, after, SPATIAL_BINDING_LIMIT);
      const chains: ReferenceChain[] = [];
      for (const row of rows) {
        const chain = await loadChain(store, row);
        if (chain) chains.push(chain);
      }
      return chains;
    });
    const items: SpatialAnnotation[] = [];
    const scopes = new Map<string, boolean>();
    let next: string | null = null;
    for (const candidate of candidates) {
      const item = await present(candidate, context, scopes);
      if (!item) continue;
      if (items.length === limit) {
        next = seal(cursorKeys, CURSOR_DOMAIN, [
          cursorScope,
          items[items.length - 1]!.binding.id,
          now + CURSOR_LIFETIME_MS,
        ]);
        break;
      }
      items.push(item);
    }
    await admission(context, 'geo:read');
    return { items, next };
  }

  return { list, read, putFrame, putAnchor, putBinding, remove };
}

export type SpatialAnnotations = ReturnType<typeof createSpatialAnnotations>;
