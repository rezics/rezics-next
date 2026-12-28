import { bindSqlOperands, correlateSql } from '../database/pg-parameters.ts';
import { applyExtension, extensionDigest, termContext, type Extension } from '@rezics/definitions/extension';
import { releaseDigest, storedReleaseValidator, type Release } from '@rezics/definitions';
import type { FilterRelease } from '@rezics/filter';
import { Pool } from 'pg';
import { AccessUnavailableError, throwAccessUnavailable } from '../access/unavailable.ts';
import { currentCommand, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import type { NativeCollectionWork } from '../library/collection-native-work.ts';
import { ProblemError } from '../http/problem-error.ts';
import { memoizedValue } from '../memoized.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import type { SubjectGlobalReleaseHeads } from './contract/subject-reading.ts';
import { DefinitionInputError, DefinitionNotFoundError } from './contract/definition-values.ts';
import { freeze } from './core/freeze.ts';
import releaseExists from './definitions-exists.sql';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { nativeSourceQuery, preparedStatementClient } from '../database/native-source-query.ts';
import releaseRead from './definitions-read.sql';
import releaseBodies from './definitions-read-bodies.sql';
import releasePointer from './definitions-active.sql';
import globalHeads from './definitions-global-heads.sql';
import composite from './composite-read.sql';
import registerComposite from './composite-register.sql';
import readCommunity from './context-read-community.sql';
import readContextOwner from './context-read-creator.sql';
import pointer from './extension-active.sql';
import read from './extension-read.sql';
import { currentReadSnapshot, withReadStatement, withReadTransaction, withStaticReadStatement } from './read.ts';

const DIGEST = /^sha256:[0-9a-f]{64}$/;
/** Immutable bodies are cheap to reuse, but the process owns only its recent working set. */
class RecentBodies<T> {
  private readonly bodies = new Map<string, T>();

  constructor(private readonly capacity: number) {}

  get(key: string): T | undefined {
    const body = this.bodies.get(key);
    if (body !== undefined) {
      this.bodies.delete(key);
      this.bodies.set(key, body);
    }
    return body;
  }

  set(key: string, body: T): void {
    this.bodies.delete(key);
    this.bodies.set(key, body);
    if (this.bodies.size > this.capacity) this.bodies.delete(this.bodies.keys().next().value!);
  }
}

const releases = new RecentBodies<Release>(16);
const extensions = new RecentBodies<Extension>(64);
const composed = new RecentBodies<ReleaseBody>(16);
const verifiedDigests = new WeakMap<Release, string>();

/** A published release uses its own digest. A derived layer carries the exact published base used to build it. */
export type DefinitionReleaseSelection = { digest: string; release: Release; baseDigest?: string };
type ReleaseBody = Pick<DefinitionReleaseSelection, 'digest' | 'release'>;
type Layer = Required<DefinitionReleaseSelection>;

function verifyBody(release: Release, digest: string): void {
  freeze(release);
  verifiedDigests.set(release, digest);
}

function baseLayer(digest: string, release: Release): Layer {
  return { digest, release, baseDigest: digest };
}

/** Reuse a verified base body after the caller observes its stored digest or active pointer in its snapshot. */
export function verifiedBaseRelease(digest: string): Release | undefined {
  return releases.get(digest);
}

function validated(value: unknown, validateStoredRelease: ReturnType<typeof storedReleaseValidator>): Release {
  const violations = validateStoredRelease(value);
  if (violations.length) throw new DefinitionInputError(violations);
  return value as Release;
}

/**
 * Gather every disclosed digest that can affect the ordered predicate, before
 * historical normalization can discard a value and decide a negative.
 */
export function orderedStatementDigests(
  rows: readonly { property: string; release: string }[],
  properties?: ReadonlySet<string>,
) {
  if (!properties) return;
  const required = new Set<string>();
  for (const row of rows) {
    if (!properties.has(row.property)) continue;
    if (!row.release) throw new Error('Missing selected statement definition');
    required.add(row.release);
  }
  return required;
}

/** A cache hit reads the digest only. The cache stores validated, digest-checked bodies, and a release is immutable. */
export async function readRelease(
  pool: Pool | CommandTransaction,
  digest: string,
  options: { composed?: boolean | 'global' } = {},
): Promise<Release | null> {
  return (await readReleaseLayer(pool, digest, options))?.release ?? null;
}

/** Recover the exact published base through the stored parent chain as part of the same native observation. */
export async function readReleaseLayer(
  db: Db,
  digest: string,
  options: { composed?: boolean | 'global' } = {},
): Promise<Layer | null> {
  if (DIGEST.exec(digest)?.[0] !== digest) return null;
  const cached = releases.get(digest);
  if (cached) {
    const exists = (client: Db) =>
      nativeSourceQuery(client, releaseExists, { route: 0, digest }, { name: 'semantic_release_exists_v1' });
    const found = await (db instanceof Pool ? withReadStatement(db, exists) : exists(db));
    if (found) return baseLayer(digest, cached);
    return options.composed === false ? null : readComposedLayer(db, digest, options.composed === 'global');
  }
  const validateStoredRelease = storedReleaseValidator();
  return definitionRead(db, async (client) => {
    const row = await nativeSourceQuery(client, releaseRead, { route: 0, digest });
    if (!row)
      return options.composed === false ? null : readComposedLayer(client, digest, options.composed === 'global');
    const release = validated(row.body, validateStoredRelease);
    if (releaseDigest(release) !== digest) throw new Error('Stored definition release digest mismatch');
    verifyBody(release, digest);
    releases.set(digest, release);
    return baseLayer(digest, release);
  });
}

/** Observe each base digest on the caller's snapshot. Only uncached immutable bodies cross the wire. */
export async function readBaseReleases(
  db: Db,
  digests: readonly string[],
  requireActiveHome = false,
  maxColdBodies?: number,
): Promise<Map<string, Release | null>> {
  const requested = [...new Set(digests)].filter((digest) => DIGEST.exec(digest)?.[0] === digest);
  const result = new Map<string, Release | null>();
  if (!requested.length) return result;
  const cached = new Map(requested.map((digest) => [digest, releases.get(digest)]));
  const validateStoredRelease = storedReleaseValidator();
  return definitionRead(db, async (client) => {
    const rows = await nativeSourceQuery(client, releaseBodies, {
      digests: requested,
      require_active_home: requireActiveHome,
      missing: requested.filter((digest) => !cached.get(digest)).slice(0, maxColdBodies),
    });
    for (const { digest, body } of rows) {
      let found = cached.get(digest);
      if (!found && body !== null) {
        try {
          const release = validated(body, validateStoredRelease);
          if (releaseDigest(release) === digest) {
            verifyBody(release, digest);
            releases.set(digest, release);
            found = release;
          }
        } catch {
          // A present but invalid body cannot prove the referenced definition.
        }
      }
      result.set(digest, found ?? null);
    }
    return result;
  });
}

type ActiveRelease = { digest: string; head: number; release: Release };

function activeHead(db: Db, mode?: 'native') {
  return mode === 'native'
    ? nativeSourceQuery(db, releasePointer, { route: 0 }, { name: 'semantic_release_active_native_v1' })
    : releasePointer.run(
        preparedStatementClient(db, releasePointer['~standard'].query.text, 'semantic_release_active_v1'),
        { route: 0 },
      );
}

// A missing pointer is authoritative. Only a present pointer with an uncached body needs another snapshot.
function cachedActiveReleaseFromHead(head: Awaited<ReturnType<typeof activeHead>>): ActiveRelease | null | undefined {
  if (!head) return null;
  const release = releases.get(head.digest);
  return release && { ...head, release };
}

async function cachedActiveRelease(db: Db, mode?: 'native') {
  return cachedActiveReleaseFromHead(await activeHead(db, mode));
}

/** Recheck only the active pointer or a retained Library pin. The caller already
 * verified the body and owns the deadline, connection and choice of meaning.
 */
export async function readLibraryFilterReleaseDigest(
  client: CommandTransaction,
  work: Pick<NativeCollectionWork, 'reserve'>,
  retainedDigest: string | null,
) {
  const query = retainedDigest === null ? releasePointer : releaseExists;
  const input: Record<string, unknown> = retainedDigest === null ? { route: 0 } : { route: 0, digest: retainedDigest };
  const reserved = work.reserve({
    candidateKeys: 0,
    nativeRows: 4,
    identityMetadataRows: 0,
    emptySeeks: 1,
    nativePoints: 1,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(query) + Buffer.byteLength(JSON.stringify(input)) + 256,
  });
  reserved.dispatch();
  try {
    const { rows } = await client.query<{ digest: string }>(
      query.sql,
      query.params.map((name) => input[name]),
    );
    reserved.settle({ candidateKeys: 0, witnessKeys: 0, emptySeeks: rows.length ? 0 : 1 });
    return rows[0]?.digest;
  } catch (error) {
    reserved.settle();
    throw error;
  }
}

/** Composable pointer for a caller's current Global read snapshot. */
export function routeZeroReleasePointer() {
  return memoizedValue(routeZeroReleasePointer, () => {
    if (releasePointer.params.length !== 1 || releasePointer.params[0] !== 'route')
      throw new TypeError('Unexpected native release pointer operands');
    return bindSqlOperands(releasePointer.sql, ['0']);
  });
}

/** Resolve a pointer observed in the caller's snapshot, including a cold body read. */
export async function observedActiveRelease(
  db: Pick<Pool, 'query'>,
  head: NonNullable<Awaited<ReturnType<typeof activeHead>>>,
): Promise<ActiveRelease> {
  const release = releases.get(head.digest) ?? (await readRelease(db as Db, head.digest));
  if (!release) throw new Error('Active definition release is missing');
  return { ...head, release };
}

export async function activeRelease(
  pool: Pool | CommandTransaction,
  mode?: 'native',
  deadline?: number,
): Promise<ActiveRelease | null> {
  if (pool instanceof Pool) {
    const active = await withStaticReadStatement(
      pool,
      routeZeroReleasePointer(),
      (rows) => cachedActiveReleaseFromHead(releasePointer['~standard'].query.decode(rows)),
      (db) => cachedActiveRelease(db, mode),
      deadline,
    );
    if (active !== undefined) return active;
  }
  // A cold body and its pointer still come from the same snapshot.
  return definitionRead(
    pool,
    async (db) => {
      const active = await activeHead(db, mode);
      if (!active) return null;
      return observedActiveRelease(db, active);
    },
    deadline,
  );
}

const activeRelationReleaseObservers = new WeakMap<object, { pool: Pool; deadline: number }>();

/** Create a live relation-release reader whose native owner can be checked at close. */
export function createActiveRelationReleaseObserver(pool: Pool, deadline: number) {
  const observe = async () => {
    const active = await (
      currentReadSnapshot(pool)
        ? activeRelease(pool, undefined, deadline)
        : boundedActiveRelease(pool, deadline, () => new AccessUnavailableError('deadline'))
    ).catch((error: unknown) => {
      throwAccessUnavailable(error);
      throw error;
    });
    return (
      active &&
      Object.freeze({
        digest: active.digest,
        head: active.head,
        release: active.release as FilterRelease,
        definitions: active.release,
      })
    );
  };
  activeRelationReleaseObservers.set(observe, { pool, deadline });
  return observe;
}

export function ownsActiveRelationReleaseObserver(pool: Pool, observe: object, deadline: number): boolean {
  const bound = activeRelationReleaseObservers.get(observe);
  return bound?.pool === pool && bound.deadline <= deadline;
}

/** A Search observation retains its caller's deadline and uncertain-connection policy on both paths. */
export async function boundedActiveRelease(pool: Pool, deadline: number, deadlineError: () => Error) {
  const options = { deadlineError, isUncertainSettledQueryError: () => true };
  const active = await withBoundedReadConnection(pool, deadline, (db) => cachedActiveRelease(db, 'native'), options);
  if (active !== undefined) return active;
  return withBoundedReadOnlyTransaction(pool, deadline, (db) => activeRelease(db, 'native'), options);
}

type Db = Pool | CommandTransaction;
/** Pool reads inherit one deadline and snapshot; caller-owned transactions and clients keep their custody. */
function definitionRead<T>(db: Db, read: (client: Db) => Promise<T>, deadline?: number): Promise<T> {
  return db instanceof Pool ? withReadTransaction(db, read, deadline) : read(db);
}

/** Reuse this validated immutable base body after observing its exact (route 0, digest) row. */
export function verifiedBaseReleaseBody(digest: string): Release | undefined {
  return releases.get(digest);
}
/** Identify the immutable body already digest-checked by the Definitions owner. This grants no current read. */
export function hasVerifiedReleaseDigest(release: Release, digest: string): boolean {
  return verifiedDigests.get(release) === digest;
}

export function contextRoute(context: string): number | null {
  return context === GLOBAL_CONTEXT ? 0 : routeOf(context);
}

async function loadExtension(db: Db, route: number, context: string, digest: string, mode?: 'native') {
  const input = { route, context_id: context, digest };
  const row =
    mode === 'native'
      ? await nativeSourceQuery(db, read, input, 'compiled', 'semantic_context_extension_body_v1')
      : await read.run(db, input);
  if (!row) return null;
  const extension = row.body as Extension;
  if (extensionDigest(extension) !== digest) throw new Error('Stored definition extension digest mismatch');
  freeze(extension);
  extensions.set(digest, extension);
  return extension;
}

/** Independently reread one published extension body; never the current head. */
export async function readPublishedExtension(db: Db, context: string, digest: string): Promise<Extension | null> {
  const route = contextRoute(context);
  if (route === null || DIGEST.exec(digest)?.[0] !== digest) return null;
  return definitionRead(db, async (client) => {
    if (context !== GLOBAL_CONTEXT && !(await readCommunity.run(client, { route, context_id: context }))) return null;
    return loadExtension(client, route, context, digest);
  });
}

/** Current availability and head are point probes; a cached body supplies immutable meaning. */
export async function activeExtension(
  db: Db,
  context: string,
): Promise<{ digest: string; head: number; extension: Extension } | null> {
  const route = contextRoute(context);
  if (route === null) throw new ProblemError('not_found');
  return definitionRead(db, async (client) => {
    if (context === GLOBAL_CONTEXT) return readStoredActiveExtension(client, route, context);
    const input = { route, context_id: context };
    if (
      !(await nativeSourceQuery(client, readCommunity, input, 'compiled', 'semantic_context_community_v1')) ||
      !(await nativeSourceQuery(client, readContextOwner, input, 'compiled', 'semantic_context_current_owner_v1'))
    )
      throw new ProblemError('not_found');
    return readStoredActiveExtension(client, route, context, 'native');
  });
}

/** Retained definition meaning/birth evidence, never current Context read eligibility. */
export async function storedActiveExtension(db: Db, route: number, context: string) {
  return definitionRead(db, (client) => readStoredActiveExtension(client, route, context));
}

async function readStoredActiveExtension(db: Db, route: number, context: string, mode?: 'native') {
  const active = await pointer.run(db, { route, context_id: context });
  return extensionAtHead(db, route, context, active, mode);
}

async function extensionAtHead(
  db: Db,
  route: number,
  context: string,
  active: { digest: string | null; head: number | null } | null | undefined,
  mode?: 'native',
) {
  // A table function types its columns as nullable; the statement returns no row when there is no head.
  if (!active || active.digest === null || active.head === null) return null;
  const { digest, head } = active;
  const extension = extensions.get(digest) ?? (await loadExtension(db, route, context, digest, mode));
  if (!extension) throw new Error('Active definition extension is missing');
  return { digest, head, extension };
}

function compositionKey(parent: string, extension: string): string {
  return `${parent}|${extension}`;
}

function composeBody(parent: Release, extension: Extension, expectedDigest?: string): ReleaseBody {
  const release = applyExtension(parent, extension);
  const digest = releaseDigest(release);
  if (expectedDigest !== undefined && digest !== expectedDigest)
    throw new Error('Stored composed release digest mismatch');
  verifyBody(release, digest);
  return { digest, release };
}

async function compose(
  db: Db,
  parent: Layer,
  digest: string,
  extension: Extension,
  persist: boolean,
  deadline?: number,
): Promise<Layer> {
  const key = compositionKey(parent.digest, digest);
  let body = composed.get(key);
  if (!body) {
    body = composeBody(parent.release, extension);
    composed.set(key, body);
  }
  // An ineffective extension has the parent's identity and needs no new registration.
  if (body.digest === parent.digest) return parent;
  if (persist) {
    const input = {
      digest: body.digest,
      parent_digest: parent.digest,
      extension_route: contextRoute(extension.context)!,
      extension_context_id: extension.context,
      extension_digest: digest,
    };
    if (db instanceof Pool) {
      const exists = (client: Db) => readComposite(client, input.digest);
      // Only a committed row in this store can let another command reuse the digest.
      if (!(await withReadStatement(db, exists, deadline))) {
        await runCommand(
          db,
          {
            maintenance: true,
            partition: partitionOf(input.extension_route),
            ...(deadline === undefined ? {} : { deadline }),
          },
          async (tx) => {
            const owner = await activeExtension(tx, extension.context);
            if (!owner || owner.digest !== digest) {
              if (await exists(tx)) return noEffect(null);
              throw new DefinitionNotFoundError();
            }
            if (!(await nativeSourceQuery(tx, registerComposite, input))) return noEffect(null);
            return {
              value: null,
              events: [
                {
                  type: 'com.rezics.semantic.composite.registered.v1',
                  data: { context: extension.context, digest: input.digest },
                },
              ],
            };
          },
        );
      }
    } else {
      if (currentCommand(db).partition !== partitionOf(input.extension_route))
        throw new TypeError('Composite registration requires its extension home');
      await nativeSourceQuery(db, registerComposite, input);
    }
  }
  return { ...body, baseDigest: parent.baseDigest };
}

/**
 * Apply Global's extension and the Context's own to the selected published base. Each layer carries that base
 * through to the caller even if its cached body is evicted.
 */
export async function layeredRelease(
  db: Db,
  base: DefinitionReleaseSelection,
  context: string,
  persist = false,
  deadline?: number,
): Promise<Layer> {
  if (db instanceof Pool && !persist)
    return definitionRead(db, (client) => layeredRelease(client, base, context), deadline);
  let layer: Layer = { digest: base.digest, release: base.release, baseDigest: base.baseDigest ?? base.digest };
  const global = await activeExtension(db, GLOBAL_CONTEXT);
  if (global) layer = await compose(db, layer, global.digest, global.extension, persist, deadline);
  if (context !== GLOBAL_CONTEXT) {
    const own = await activeExtension(db, context);
    if (own) layer = await compose(db, layer, own.digest, own.extension, persist, deadline);
  }
  return layer;
}

function readGlobalHeads(db: Db) {
  return globalHeads.run(
    preparedStatementClient(db, globalHeads['~standard'].query.text, 'semantic_global_release_heads_v1'),
    { route: 0, context_id: GLOBAL_CONTEXT },
  );
}

/** Observe both mutable Global heads together. Previously verified bodies remain immutable. */
async function readGlobalParts(db: Db, loadMissing: boolean, observed?: SubjectGlobalReleaseHeads | null) {
  const heads = observed === undefined ? await readGlobalHeads(db) : observed;
  if (!heads) return null;
  const body = releases.get(heads.digest) ?? (loadMissing ? await readRelease(db, heads.digest) : undefined);
  if (!body) {
    if (loadMissing) throw new Error('Active definition release is missing');
    return undefined;
  }
  const active = { digest: heads.digest, head: heads.head, release: body };
  if (heads.extensionDigest === null || heads.extensionHead === null) return { active, extension: null };
  const extension =
    extensions.get(heads.extensionDigest) ??
    (loadMissing ? await loadExtension(db, 0, GLOBAL_CONTEXT, heads.extensionDigest) : undefined);
  if (!extension) {
    if (loadMissing) throw new Error('Active definition extension is missing');
    return undefined;
  }
  return { active, extension: { digest: heads.extensionDigest, body: extension } };
}

// Scope the existing pointer and custody queries to their own routes. Only SQL text
// is shared. Each Subject or relation read observes the current grant and both layers.
function scopedHeadsSql() {
  return memoizedValue(scopedHeadsSql, () => {
    const local = { route: '$1', context_id: '$2' };
    return `SELECT base.*, scope.available, scope.digest AS "localDigest", scope.head AS "localHead"
      FROM (${correlateSql(globalHeads, { route: '0', context_id: '$3' })}) base
      LEFT JOIN (
        SELECT true AS available, local.digest, local.head
        FROM (${correlateSql(readCommunity, local)}) community
        CROSS JOIN (${correlateSql(readContextOwner, local)}) custodian
        LEFT JOIN (${correlateSql(pointer, local)}) local ON true
      ) scope ON true`;
  });
}

/** Resolve the active release for links or the exact revision for Detail, on the
 * caller's read snapshot. A live community with no local extension still inherits Global. */
async function readScopedRelease(db: Db, route: number, context: string, revision?: string) {
  const {
    rows: [heads],
  } = await db.query<
    SubjectGlobalReleaseHeads & {
      available: boolean | null;
      localDigest: string | null;
      localHead: number | null;
    }
  >({
    name: 'semantic_scoped_release_heads_v1',
    text: scopedHeadsSql(),
    values: [route, context, GLOBAL_CONTEXT],
  });
  if (!heads) return null;
  const global = await readGlobalParts(db, true, heads);
  if (!global) throw new Error('Active definition release is missing');
  const { active, extension } = global;
  const base =
    revision === undefined || revision === active.digest
      ? baseLayer(active.digest, active.release)
      : await readReleaseLayer(db, revision);
  if (!base) throw new Error('Subject revision release is missing');
  const layer = extension ? await compose(db, base, extension.digest, extension.body, false) : base;
  if (!heads.available) throw new ProblemError('not_found');
  const local = await extensionAtHead(
    db,
    route,
    context,
    { digest: heads.localDigest, head: heads.localHead },
    'native',
  );
  return { active, layer: local ? await compose(db, layer, local.digest, local.extension, false) : layer };
}

/** Resolve Subject facts against their stored revision and summaries against the current base. */
export function readSubjectRevisionReleases(
  db: Db,
  digest: string,
  context: string,
  includeActive: boolean,
  observedGlobalHeads?: SubjectGlobalReleaseHeads | null,
) {
  return definitionRead(db, async (client) => {
    const route = includeActive && context !== GLOBAL_CONTEXT ? contextRoute(context) : null;
    if (route !== null) {
      const scoped = await readScopedRelease(client, route, context, digest);
      if (scoped) return scoped;
    }
    const global =
      includeActive && context === GLOBAL_CONTEXT ? await readGlobalParts(client, true, observedGlobalHeads) : null;
    const active =
      global?.active ?? (includeActive && context !== GLOBAL_CONTEXT ? await activeRelease(client, 'native') : null);
    const base = active?.digest === digest ? baseLayer(digest, active.release) : await readReleaseLayer(client, digest);
    if (!base) throw new Error('Subject revision release is missing');
    if (!global) return { active, layer: await layeredRelease(client, base, context) };
    const { extension } = global;
    return { active, layer: extension ? await compose(client, base, extension.digest, extension.body, false) : base };
  });
}

/** The base release and its Global interpretation share the same observed pointers. */
export async function activeGlobalRelease(db: Db, persist = false, deadline?: number) {
  let parts;
  if (db instanceof Pool && db.options?.pipeline && persist) {
    const heads = await withStaticReadStatement(
      db,
      memoizedValue(readGlobalHeads, () =>
        correlateSql(globalHeads, { route: '0', context_id: "'" + GLOBAL_CONTEXT + "'" }),
      ),
      (rows) => globalHeads['~standard'].query.decode(rows),
      readGlobalHeads,
      deadline,
    );
    parts = await readGlobalParts(db, false, heads);
  } else if (db instanceof Pool)
    parts = await withReadStatement(db, (client) => readGlobalParts(client, false), deadline);
  if (parts === undefined) parts = await definitionRead(db, (client) => readGlobalParts(client, true), deadline);
  if (!parts) return null;
  const { active, extension } = parts;
  const base = baseLayer(active.digest, active.release);
  const global = extension ? await compose(db, base, extension.digest, extension.body, persist, deadline) : base;
  return { active, global };
}

/**
 * The active release with the terms `context` sees; Global's view is the default. A write passes `persist`, so the
 * composed digest it stores is registered; a read never writes.
 */
export async function effectiveRelease(
  pool: Pool,
  context: string = GLOBAL_CONTEXT,
  persist = false,
  deadline?: number,
): Promise<(Layer & { head: number }) | null> {
  if (context === GLOBAL_CONTEXT) {
    const result = await activeGlobalRelease(pool, persist, deadline);
    return result && { head: result.active.head, ...result.global };
  }
  const route = contextRoute(context);
  if (!persist && route !== null) {
    return definitionRead(
      pool,
      async (db) => {
        const scoped = await readScopedRelease(db, route, context);
        return scoped && { head: scoped.active.head, ...scoped.layer };
      },
      deadline,
    );
  }
  const resolve = async (db: Db) => {
    const active = await activeRelease(db, 'native', deadline);
    if (!active) return null;
    const layer = await layeredRelease(db, active, context, persist, deadline);
    return { head: active.head, ...layer };
  };
  if (persist) return resolve(pool);
  return definitionRead(pool, resolve, deadline);
}

/** The Context whose extension a statement on `property` would use, when the property is a Context term. */
export function propertyContext(property: string): string | null {
  return termContext(property);
}

function readComposite(db: Db, digest: string) {
  return nativeSourceQuery(db, composite, { digest }, { name: 'semantic_release_composite_v1' });
}

/** Resolve a native composed row and every parent under the same visibility and lineage observation. */
async function readComposedLayer(db: Db, digest: string, globalOnly: boolean): Promise<Layer | null> {
  return definitionRead(db, async (client) => {
    const row = await readComposite(client, digest);
    if (!row) return null;
    const parent = await readReleaseLayer(client, row.parent_digest, globalOnly ? { composed: 'global' } : {});
    if (!parent) return null;
    const context = row.extension_context_id;
    if (context !== GLOBAL_CONTEXT) {
      if (!(await readContextOwner.run(client, { route: row.extension_route, context_id: context }))) return null;
      // A warm body is not current authority. Retain the current communal extension; an older private body
      // needs its actual live source, even while physical minimization is paused.
      const eligible = await client.query(
        `SELECT 1 FROM semantic.context_extension e WHERE e.route=$1 AND e.context_id=$2 AND e.digest=$3 AND (
        EXISTS (SELECT 1 FROM semantic.context_extension_head(e.route,e.context_id) h WHERE h.digest=e.digest)
        OR EXISTS (SELECT 1 FROM editorial.write_basis b JOIN access.account a
          ON a.route=((get_byte(uuid_send(b.principal_id),10)*256)+get_byte(uuid_send(b.principal_id),11))
          AND a.account_id=b.principal_id AND a.state='active' AND NOT a.authn_fenced
          WHERE b.partition_no=e.route/16 AND b.transaction_id=e.recorded_transaction_id AND b.principal_kind='account'))`,
        [row.extension_route, context, row.extension_digest],
      );
      if (!eligible.rowCount) return null;
      // A Global writer can reuse a digest first registered by a community. Its owner
      // can expire without a write, even when the derived body is already warm.
      if (globalOnly) throw new ProblemError('unsupported_query');
    }
    const key = compositionKey(row.parent_digest, row.extension_digest);
    let body = composed.get(key);
    if (!body) {
      const extension =
        extensions.get(row.extension_digest) ??
        (await loadExtension(client, row.extension_route, context, row.extension_digest));
      if (!extension) return null;
      body = composeBody(parent.release, extension, digest);
      composed.set(key, body);
    } else if (body.digest !== digest) {
      throw new Error('Stored composed release digest mismatch');
    }
    return { ...body, baseDigest: parent.baseDigest };
  });
}
