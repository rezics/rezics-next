import { applyExtension, extensionDigest, termContext, type Extension } from '@rezics/definitions/extension';
import { releaseDigest, validateRelease, type Release } from '@rezics/definitions';
import type { FilterRelease } from '@rezics/filter';
import { Pool } from 'pg';
import { AccessUnavailableError, throwAccessUnavailable } from '../access/unavailable.ts';
import { currentCommand, runCommand, type CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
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
import { currentReadSnapshot, withReadStatement, withReadTransaction } from './read.ts';

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const releases = new Map<string, Release>();
/** Reuse a verified base body after the caller observes its stored digest or active pointer in its snapshot. */
export function verifiedBaseRelease(digest: string): Release | undefined {
  return releases.get(digest);
}

function validated(value: unknown): Release {
  const violations = validateRelease(value);
  if (violations.length) throw new DefinitionInputError(violations);
  return value as Release;
}

/** A cache hit reads the digest only. The cache stores validated, digest-checked bodies, and a release is immutable. */
export async function readRelease(
  pool: Pool | CommandTransaction,
  digest: string,
  options: { composed?: boolean } = {},
): Promise<Release | null> {
  if (DIGEST.exec(digest)?.[0] !== digest) return null;
  const cached = releases.get(digest);
  if (cached) {
    const exists = (db: Db) =>
      nativeSourceQuery(db, releaseExists, { route: 0, digest }, { name: 'semantic_release_exists_v1' });
    const found = await (pool instanceof Pool ? withReadStatement(pool, exists) : exists(pool));
    return found ? cached : null;
  }
  return definitionRead(pool, async (db) => {
    const row = await nativeSourceQuery(db, releaseRead, { route: 0, digest });
    if (!row) return options.composed === false ? null : readComposedRelease(db, digest);
    const release = validated(row.body);
    if (releaseDigest(release) !== digest) throw new Error('Stored definition release digest mismatch');
    freeze(release);
    releases.set(digest, release);
    return release;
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
          const release = validated(body);
          if (releaseDigest(release) === digest) {
            freeze(release);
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
async function cachedActiveRelease(db: Db, mode?: 'native'): Promise<ActiveRelease | null | undefined> {
  const head = await activeHead(db, mode);
  if (!head) return null;
  const release = releases.get(head.digest);
  return release && { ...head, release };
}

export async function activeRelease(
  pool: Pool | CommandTransaction,
  mode?: 'native',
  deadline?: number,
): Promise<ActiveRelease | null> {
  if (pool instanceof Pool) {
    const active = await withReadStatement(pool, (db) => cachedActiveRelease(db, mode), deadline);
    if (active !== undefined) return active;
  }
  // A cold body and its pointer still come from the same snapshot.
  return definitionRead(
    pool,
    async (db) => {
      const active = await activeHead(db, mode);
      if (!active) return null;
      const release = releases.get(active.digest) ?? (await readRelease(db, active.digest));
      if (!release) throw new Error('Active definition release is missing');
      return { ...active, release };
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
  const active = await withBoundedReadConnection(pool, deadline, (db) => cachedActiveRelease(db), options);
  if (active !== undefined) return active;
  return withBoundedReadOnlyTransaction(pool, deadline, activeRelease, options);
}

type Layer = { digest: string; release: Release };
type Db = Pool | CommandTransaction;
/** Pool reads inherit one deadline and snapshot; caller-owned transactions and clients keep their custody. */
function definitionRead<T>(db: Db, read: (client: Db) => Promise<T>, deadline?: number): Promise<T> {
  return db instanceof Pool ? withReadTransaction(db, read, deadline) : read(db);
}

/** Extension bodies by digest; a body embeds its Context and is immutable. */
const extensions = new Map<string, Extension>();
/** Composed releases by their own digest, and the digest each (parent, extension) pair composes to. */
const composed = new Map<string, Release>();
/** Reuse this validated immutable base body after observing its exact (route 0, digest) row. */
export function verifiedBaseReleaseBody(digest: string): Release | undefined {
  return releases.get(digest);
}
/** Identify the immutable body already digest-checked by the Definitions owner. This grants no current read. */
export function hasVerifiedReleaseDigest(release: Release, digest: string): boolean {
  return releases.get(digest) === release || composed.get(digest) === release;
}
const pairs = new Map<string, string>();
/** The published release each composed digest builds on. */
const bases = new Map<string, string>();
/** Composed digests this process has registered, so a stored digest resolves in any process. */
const registered = new Set<string>();

/** Compatibility cache probe. Current Context custody requires the asynchronous native read below. */
export function composedRelease(_digest: string): Release | null {
  return null;
}

export function contextRoute(context: string): number | null {
  return context === GLOBAL_CONTEXT ? 0 : routeOf(context);
}

async function loadExtension(db: Db, route: number, context: string, digest: string): Promise<Extension | null> {
  const row = await read.run(db, { route, context_id: context, digest });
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

/** Current availability and head are point probes; the immutable body is read once per digest per process. */
export async function activeExtension(
  db: Db,
  context: string,
): Promise<{ digest: string; head: number; extension: Extension } | null> {
  const route = contextRoute(context);
  if (route === null) throw new ProblemError('not_found');
  return definitionRead(db, async (client) => {
    if (context !== GLOBAL_CONTEXT && !(await readCommunity.run(client, { route, context_id: context })))
      throw new ProblemError('not_found');
    if (context !== GLOBAL_CONTEXT && !(await readContextOwner.run(client, { route, context_id: context })))
      throw new ProblemError('not_found');
    return storedActiveExtension(client, route, context);
  });
}

/** Retained definition meaning/birth evidence, never current Context read eligibility. */
export async function storedActiveExtension(db: Db, route: number, context: string) {
  return definitionRead(db, async (client) => {
    const active = await pointer.run(client, { route, context_id: context });
    // A table function types its columns as nullable; the statement returns no row when there is no head.
    if (!active || active.digest === null || active.head === null) return null;
    const { digest, head } = active;
    const extension = extensions.get(digest) ?? (await loadExtension(client, route, context, digest));
    if (!extension) throw new Error('Active definition extension is missing');
    return { digest, head, extension };
  });
}

async function compose(db: Db, parent: Layer, digest: string, extension: Extension, persist: boolean): Promise<Layer> {
  const key = `${parent.digest}|${digest}`;
  let result = pairs.get(key);
  let release = result === undefined ? undefined : composed.get(result);
  if (result === undefined || release === undefined) {
    release = applyExtension(parent.release, extension);
    result = releaseDigest(release);
    freeze(release);
    composed.set(result, release);
    pairs.set(key, result);
    if (result !== parent.digest) bases.set(result, bases.get(parent.digest) ?? parent.digest);
  }
  // Only a digest that a write stores needs a row; reads may run in a read-only transaction.
  if (persist && !registered.has(result)) {
    const input = {
      digest: result,
      parent_digest: parent.digest,
      extension_route: contextRoute(extension.context)!,
      extension_context_id: extension.context,
      extension_digest: digest,
    };
    if (db instanceof Pool) {
      // A persisted derived key belongs to the extension home, with its own committed source event.
      await runCommand(db, { partition: partitionOf(input.extension_route) }, async (tx) => {
        const owner = await activeExtension(tx, extension.context);
        if (!owner || owner.digest !== digest) throw new DefinitionNotFoundError();
        await registerComposite.run(tx, input);
        return {
          value: null,
          events: [
            {
              type: 'com.rezics.semantic.composite.registered.v1',
              data: { context: extension.context, digest: result },
            },
          ],
        };
      });
    } else {
      if (currentCommand(db).partition !== partitionOf(input.extension_route))
        throw new TypeError('Composite registration requires its extension home');
      await registerComposite.run(db, input);
    }
    registered.add(result);
  }
  return { digest: result, release };
}

/**
 * `base` as `context` sees it: Global's extension, then the Context's own. Without an extension the base comes back
 * unchanged, so a warm request pays each Context's current availability and extension head probes.
 */
export async function layeredRelease(db: Db, base: Layer, context: string, persist = false): Promise<Layer> {
  if (db instanceof Pool && !persist) return definitionRead(db, (client) => layeredRelease(client, base, context));
  let layer = base;
  const global = await activeExtension(db, GLOBAL_CONTEXT);
  if (global) layer = await compose(db, layer, global.digest, global.extension, persist);
  if (context !== GLOBAL_CONTEXT) {
    const own = await activeExtension(db, context);
    if (own) layer = await compose(db, layer, own.digest, own.extension, persist);
  }
  return layer;
}

/** Observe both mutable Global heads together. Previously verified bodies remain immutable. */
async function readGlobalParts(db: Db, loadMissing: boolean) {
  const heads = await globalHeads.run(
    preparedStatementClient(db, globalHeads['~standard'].query.text, 'semantic_global_release_heads_v1'),
    { route: 0, context_id: GLOBAL_CONTEXT },
  );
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

/** Resolve Subject facts against their stored revision and summaries against the current base. */
export function readSubjectRevisionReleases(db: Db, digest: string, context: string, includeActive: boolean) {
  return definitionRead(db, async (client) => {
    const global = includeActive && context === GLOBAL_CONTEXT ? await readGlobalParts(client, true) : null;
    const active = global?.active ?? (includeActive && context !== GLOBAL_CONTEXT ? await activeRelease(client) : null);
    const release = active?.digest === digest ? active.release : await readRelease(client, digest);
    if (!release) throw new Error('Subject revision release is missing');
    const base = { digest, release };
    if (!global) return { active, layer: await layeredRelease(client, base, context) };
    const { extension } = global;
    return { active, layer: extension ? await compose(client, base, extension.digest, extension.body, false) : base };
  });
}

/** The base release and its Global interpretation share the same observed pointers. */
export async function activeGlobalRelease(db: Db, persist = false, deadline?: number) {
  let parts =
    db instanceof Pool ? await withReadStatement(db, (client) => readGlobalParts(client, false), deadline) : undefined;
  if (parts === undefined) parts = await definitionRead(db, (client) => readGlobalParts(client, true), deadline);
  if (!parts) return null;
  const { active, extension } = parts;
  const global = extension ? await compose(db, active, extension.digest, extension.body, persist) : active;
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
): Promise<{ digest: string; head: number; release: Release } | null> {
  if (context === GLOBAL_CONTEXT) {
    const result = await activeGlobalRelease(pool, persist, deadline);
    return result && { head: result.active.head, ...result.global };
  }
  const resolve = async (db: Db) => {
    const active = await activeRelease(db);
    if (!active) return null;
    const layer = await layeredRelease(db, active, context, persist);
    return { ...active, digest: layer.digest, release: layer.release };
  };
  if (persist) return resolve(pool);
  return definitionRead(pool, resolve, deadline);
}

/** The Context whose extension a statement on `property` would use, when the property is a Context term. */
export function propertyContext(property: string): string | null {
  return termContext(property);
}

/**
 * The published release a digest builds on. A subject's own revisions record this one, so reading the subject in
 * another Context never picks up the relation types of the Context that last edited it.
 */
export function baseOf(digest: string): string {
  return bases.get(digest) ?? digest;
}

/** Resolve a stored composed digest again, in a process that has not composed it yet. */
export async function readComposedRelease(db: Db, digest: string): Promise<Release | null> {
  return definitionRead(db, async (client) => {
    const row = await composite.run(client, { digest });
    if (!row) return null;
    const parent = await readRelease(client, row.parent_digest);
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
    }
    const cached = composed.get(digest);
    if (cached) return cached;
    const extension =
      extensions.get(row.extension_digest) ??
      (await loadExtension(client, row.extension_route, context, row.extension_digest));
    if (!extension) return null;
    const release = applyExtension(parent, extension);
    if (releaseDigest(release) !== digest) throw new Error('Stored composed release digest mismatch');
    freeze(release);
    composed.set(digest, release);
    bases.set(digest, bases.get(row.parent_digest) ?? row.parent_digest);
    return release;
  });
}
