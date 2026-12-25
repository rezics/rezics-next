import { platformRegistry, walkStructuralContent, type CompositionDocument } from '@rezics/composition';
import type { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { authoritativeTimeValue, mintReadTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type {
  ZoneConfigurationResponse,
  ZoneMetadataResponse,
  ZoneOwned,
  ZonePageRequest,
  ZonePublic,
} from './contract.ts';
import { zoneReadEligibility } from './eligibility.ts';
import { publicDocument, zonePublic, zoneReadable, zoneWithheld } from './resource-projection.ts';
import { hasWithholding } from './takedown.ts';
import {
  hasZoneOwnerRole,
  isCurrentZoneOwner,
  ownerZoneKeys,
  readZoneHead,
  type ZoneHead,
  zoneOwnerIsActive,
} from './resource-store.ts';
import { zoneImages } from './adapters/presentation-media.ts';
import {
  zoneResourceAccess,
  type ZoneAccessHandle,
  type ZoneAccountActor,
  type ZoneActor,
  type ZoneQueryClient,
  type ZoneResourceAccessPort,
  type ZoneResourceRuntimeDependencies,
} from './resource-access-port.ts';

export { zonePublic } from './resource-projection.ts';

export function requireZoneAccount(actor: ZoneActor): asserts actor is ZoneAccountActor {
  if (actor.kind !== 'account') throw zoneResourceAccess().authenticationRequired();
}
export function zoneIdentity(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('not_found');
  return { route, id };
}
export function zoneOwned(row: ZoneHead): ZoneOwned {
  if (!row.ownerId) throw new ProblemError('not_found');
  return {
    ...zonePublic(row),
    ownerId: row.ownerId,
    deletedAt: row.deletedAt === null ? null : new Date(row.deletedAt).toISOString(),
    restoreUntil: row.restoreUntil === null ? null : new Date(row.restoreUntil).toISOString(),
  };
}

// Compare the disclosed, saved lists before any request refinements. Only the link identity leaves this read.
function bookContinuation(
  row: ZoneHead,
  zone: ZonePublic,
  document: CompositionDocument,
  route: string,
  selection?: ZonePageRequest['selection'],
) {
  const nodes = [...walkStructuralContent(platformRegistry, document.content)];
  const [preview, duplicate] = nodes.filter(({ props }) => props.id === 'works');
  if (
    duplicate ||
    preview?.type !== 'TypeList' ||
    (!preview.props.statisticLabel && !selection?.filters?.some(({ node }) => node === 'works')) ||
    preview.props.paged === true ||
    preview.props.geo !== undefined ||
    !isDeepStrictEqual(preview.props.types, ['schema:Book'])
  )
    return;
  const section = nodes.find(
    ({ type, props }) =>
      type === 'Section' &&
      Array.isArray(props.children) &&
      props.children.length === 1 &&
      props.children[0] === preview,
  );
  const moreRoute = section?.props.moreRoute;
  if (
    !section?.props.id ||
    typeof moreRoute !== 'string' ||
    !moreRoute ||
    moreRoute === route ||
    moreRoute.split('/')[0] === 'subjects' ||
    !zone.navigation.some((item) => item.route === moreRoute)
  )
    return;

  const index = row.configuration!.pages.findIndex((page) => page.route === moreRoute);
  if (index < 0 || zoneWithheld(row, `/pages/${index}/document`)) return;
  let target: CompositionDocument;
  try {
    target = publicDocument(row, index);
  } catch (error) {
    // A withheld subtree can conceal a destination even when its route is in navigation.
    if (error instanceof ProblemError && error.code === 'not_found') return;
    throw error;
  }
  const destination = [...walkStructuralContent(platformRegistry, target.content)];
  const paged = destination.filter(({ type, props }) => type === 'TypeList' && props.paged === true);
  const [list] = paged;
  if (
    paged.length !== 1 ||
    !list ||
    list.props.id !== preview.props.id ||
    list.props.geo !== undefined ||
    !isDeepStrictEqual(list.props.types, preview.props.types) ||
    !isDeepStrictEqual(list.props.filter, preview.props.filter) ||
    list.props.sort !== preview.props.sort ||
    destination.some(
      ({ type, props }) =>
        type === 'BookTabs' &&
        Array.isArray(props.children) &&
        props.children.includes(list) &&
        props.active !== list.props.id,
    )
  )
    return;
  return { section: section.props.id, node: preview.props.id, route: moreRoute };
}

export type ZoneCollectionBasis = {
  mounts: string[];
  revision: string;
  lifecycleRevision: string;
  visibility: ZoneHead['visibility'];
  ownerId: string | null;
};

export async function zoneReadTransaction<T>(
  pool: Pool,
  work: (client: ZoneQueryClient) => Promise<T>,
  deadline?: number,
  ports: ZoneResourceAccessPort = zoneResourceAccess(),
): Promise<T> {
  return ports.withReadTransaction(pool, work, deadline);
}

export type ZoneReadDependencies = ZoneResourceRuntimeDependencies & {
  ports?: ZoneResourceAccessPort;
};

/** Current metadata, configuration, owner listing and authorized page descriptors. Access is the bound port. */
export function createZoneReads(dependencies: ZoneReadDependencies) {
  const { pool, access, tokens, clock } = dependencies;
  const ports = dependencies.ports ?? zoneResourceAccess();
  /** A primary name affects every authored page. A delegated editor needs the current owner role too. */
  async function canName(actor: ZoneActor, id: string, deadline: number): Promise<boolean> {
    const route = routeOf(id);
    if (actor.kind !== 'account' || route === null) return false;
    const configure = await ports.checkAction(access, actor, 'zone:configure', { route, id }, { pool, deadline });
    return zoneReadTransaction(
      pool,
      async (client) => {
        const time = await mintReadTime(client, clock);
        return (await isCurrentZoneOwner(client, actor, id, authoritativeTimeValue(time))) && configure(client, time);
      },
      deadline,
      ports,
    );
  }
  async function withPublicZone<T>(
    actor: ZoneActor,
    id: string,
    deadline: number,
    project: (client: ZoneQueryClient, row: ZoneHead) => T | Promise<T>,
  ): Promise<T> {
    const identity = zoneIdentity(id);
    const resource = { ...identity, eligibility: zoneReadEligibility(identity) };
    const readCheck = await ports.checkAction(access, actor, 'zone:read', resource, { pool, deadline });
    return zoneReadTransaction(
      pool,
      async (client) => {
        const time = await mintReadTime(client, clock);
        const row = await readZoneHead(client, identity.route, id);
        if (!row || !row.configuration || !row.mounts || row.state === 'purged' || !zoneReadable(row))
          throw new ProblemError('not_found');
        if (!(await zoneOwnerIsActive(client, row))) throw new ProblemError('not_found');
        if (!(await readCheck(client, time))) {
          if (actor.kind === 'account') {
            const account = await ports.readAccount(client, routeOf(actor.accountId)!, actor.accountId);
            if (!account || account.state !== 'active' || account.fenced) throw new ProblemError('forbidden');
          }
          throw new ProblemError('not_found');
        }
        return project(client, row);
      },
      undefined,
      ports,
    );
  }
  function read(actor: ZoneActor, id: string, configuration: false, deadline: number): Promise<ZoneMetadataResponse>;
  function read(
    actor: ZoneActor,
    id: string,
    configuration: true,
    deadline: number,
  ): Promise<ZoneConfigurationResponse>;
  async function read(actor: ZoneActor, id: string, configuration: boolean, deadline: number) {
    if (configuration) requireZoneAccount(actor);
    if (!configuration)
      return withPublicZone(actor, id, deadline, async (client, row) => ({
        zone: { ...zonePublic(row), ...(await zoneImages(client, row)) },
      }));
    const identity = zoneIdentity(id);
    const resource = { ...identity, eligibility: zoneReadEligibility(identity) };
    const context = { pool, deadline };
    const readCheck = await ports.checkAction(access, actor, 'zone:read', resource, context);
    const configureCheck = configuration
      ? await ports.checkAction(access, actor, 'zone:configure', identity, context)
      : null;
    return zoneReadTransaction(
      pool,
      async (client) => {
        const time = await mintReadTime(client, clock);
        const at = authoritativeTimeValue(time);
        const row = await readZoneHead(client, identity.route, id);
        if (!row || !row.configuration || !row.mounts || row.state === 'purged') throw new ProblemError('not_found');
        if (!(await zoneOwnerIsActive(client, row))) throw new ProblemError('not_found');
        const allowed = await readCheck(client, time);
        requireZoneAccount(actor);
        const owner = await hasZoneOwnerRole(client, identity.route, id, actor.accountId, at);
        const editable = await configureCheck!(client, time);
        if (row.state === 'deleted') {
          if (!owner || !allowed) throw new ProblemError('forbidden');
          if (!row.restoreUntil || Date.parse(at) >= Date.parse(row.restoreUntil)) throw new ProblemError('not_found');
        } else if (!editable && !(owner && allowed)) throw new ProblemError('forbidden');
        // Stored configuration carries the retained originals of any takedown; only the owner reads it then.
        if (!owner && hasWithholding(row)) throw new ProblemError('forbidden');
        return {
          zone: { ...zoneOwned(row), ...(await zoneImages(client, row)) },
          configuration: row.configuration,
          mounts: row.mounts,
        };
      },
      undefined,
      ports,
    );
  }
  async function list(
    actor: ZoneActor,
    query: { limit?: number; cursor?: string; deleted?: boolean },
    deadline: number,
  ) {
    requireZoneAccount(actor);
    const route = routeOf(actor.accountId)!;
    const limit = query.limit ?? 20;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new ProblemError('invalid_request');
    const binding: ListCursorBinding = {
      route: 'GET /v1/zones',
      viewer: actor.accountId,
      query: { limit, deleted: query.deleted ?? false, route },
    };
    const cursor = query.cursor ? await decodeListCursor(tokens, binding, query.cursor, clock()) : null;
    if (
      cursor &&
      (!cursor.ok ||
        cursor.after.length !== 3 ||
        typeof cursor.after[0] !== 'string' ||
        routeOf(cursor.after[0]) !== route ||
        typeof cursor.after[1] !== 'string' ||
        typeof cursor.after[2] !== 'string')
    )
      throw new ProblemError('invalid_cursor');
    if (cursor && !cursor.ok) throw new ProblemError('invalid_cursor');
    const state = query.deleted ? 'deleted' : 'active';
    const after = cursor?.ok ? (cursor.after[0] as string) : '00000000-0000-0000-0000-000000000000';
    // Raw key bound precedes all eligibility, role and payload checks. An empty eligible page still advances.
    const keys = await ownerZoneKeys(pool, { route, owner_id: actor.accountId, state, after, limit: limit + 1 });
    const considered = keys.slice(0, limit);
    const checks = await Promise.all(
      considered.map(({ id }) =>
        ports.checkAction(
          access,
          actor,
          'zone:read',
          { route, id, eligibility: zoneReadEligibility({ route, id }) },
          { pool, deadline },
        ),
      ),
    );
    return zoneReadTransaction(
      pool,
      async (client) => {
        const time = await mintReadTime(client, clock);
        const at = authoritativeTimeValue(time);
        const account = await ports.readAccount(client, route, actor.accountId);
        if (
          !account ||
          account.kind !== 'actor' ||
          account.state !== 'active' ||
          account.fenced ||
          account.minimumAuthnEpoch > BigInt(actor.authnEpoch)
        )
          throw new ProblemError('forbidden');
        const partition = await readPartition(client, partitionOf(route));
        if (!partition) throw new ProblemError('partition_unavailable');
        const security = createHash('sha256')
          .update(
            JSON.stringify([
              account.transactionId,
              account.minimumAuthnEpoch.toString(),
              actor.authnEpoch,
              actor.clientId,
              actor.requestedBy,
              [...actor.scopes].sort(),
            ]),
          )
          .digest('hex');
        if (
          cursor?.ok &&
          (cursor.epoch !== partition.epoch ||
            cursor.after[1] !== partition.position.toString() ||
            cursor.after[2] !== security)
        )
          throw new ProblemError('stale_cursor');
        const zones: ZoneOwned[] = [];
        for (const [index, key] of considered.entries()) {
          const row = await readZoneHead(client, route, key.id);
          if (
            !row ||
            row.ownerId !== actor.accountId ||
            row.state !== state ||
            !row.configuration ||
            zoneWithheld(row, '')
          )
            continue;
          if (query.deleted && (!row.restoreUntil || Date.parse(at) >= Date.parse(row.restoreUntil))) continue;
          if (
            !(await checks[index]!(client, time)) ||
            !(await hasZoneOwnerRole(client, route, key.id, actor.accountId, at))
          )
            continue;
          zones.push({ ...zoneOwned(row), ...(await zoneImages(client, row)) });
        }
        const last = considered.at(-1);
        return {
          zones,
          next:
            keys.length > limit && last
              ? await encodeListCursor(
                  tokens,
                  binding,
                  { epoch: partition.epoch, after: [last.id, partition.position.toString(), security] },
                  clock(),
                )
              : null,
        };
      },
      undefined,
      ports,
    );
  }
  async function page(
    actor: ZoneActor,
    id: string,
    route: string | null,
    deadline: number,
    expectedRevision?: string,
    selection?: ZonePageRequest['selection'],
  ) {
    const identity = zoneIdentity(id);
    const check = await ports.checkAction(
      access,
      actor,
      'zone:read',
      { ...identity, eligibility: zoneReadEligibility(identity) },
      { pool, deadline },
    );
    return zoneReadTransaction(
      pool,
      async (client) => {
        const time = await mintReadTime(client, clock);
        const row = await readZoneHead(client, identity.route, id);
        if (!row || !zoneReadable(row) || !row.configuration) throw new ProblemError('not_found');
        if (!(await zoneOwnerIsActive(client, row))) throw new ProblemError('not_found');
        if (!(await check(client, time))) {
          if (actor.kind === 'account') {
            const account = await ports.readAccount(client, routeOf(actor.accountId)!, actor.accountId);
            if (!account || account.state !== 'active' || account.fenced) throw new ProblemError('forbidden');
          }
          throw new ProblemError('not_found');
        }
        if (expectedRevision !== undefined && row.revision !== expectedRevision)
          throw new ProblemError('precondition_failed');
        // Direct targets prove Zone authority here; runtime admits source execution separately.
        const index = row.configuration.pages.findIndex((page) => page.route === route);
        if (
          route !== null &&
          (index < 0 || zoneWithheld(row, `/pages/${index}/route`) || zoneWithheld(row, `/pages/${index}/document`))
        )
          throw new ProblemError('not_found');
        const document = route === null ? null : publicDocument(row, index);
        const zone = { ...zonePublic(row), ...(await zoneImages(client, row)) };
        zone.appearance = {
          ...zone.appearance,
          ...(document?.root.props.appearance as ZonePublic['appearance'] | undefined),
        };
        const partition = await readPartition(client, partitionOf(identity.route));
        if (!partition) throw new ProblemError('partition_unavailable');
        return {
          zone,
          document,
          bookContinuation:
            document && route !== null ? bookContinuation(row, zone, document, route, selection) : undefined,
          // INTERNAL descriptors from the same authorized native head. Never put these in the shell.
          sources: {
            scopes: row.configuration.scope.filter((_, index) => !zoneWithheld(row, `/scope/${index}`)),
            mounts: (row.mounts ?? []).filter((_, index) => !zoneWithheld(row, `/mounts/${index}`)),
            releaseDigest: row.releaseDigest,
            revision: `${row.revision}:${row.lifecycleRevision}`,
          },
          time,
          component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
        };
      },
      deadline,
      ports,
    );
  }
  return {
    metadata: (actor: ZoneActor, id: string, deadline: number) => read(actor, id, false, deadline),
    configuration: (actor: ZoneActor, id: string, deadline: number) => read(actor, id, true, deadline),
    collectionBasis(actor: ZoneActor, id: string, deadline: number): Promise<ZoneCollectionBasis> {
      return withPublicZone(actor, id, deadline, (_client, row) => ({
        mounts: row.mounts!.filter((_, index) => !zoneWithheld(row, `/mounts/${index}`)),
        revision: row.revision,
        lifecycleRevision: row.lifecycleRevision,
        visibility: row.visibility,
        ownerId: row.ownerId,
      }));
    },
    list,
    page,
    canName,
  };
}

export type { ZoneAccessHandle, ZoneAccountActor, ZoneActor, ZoneQueryClient };
