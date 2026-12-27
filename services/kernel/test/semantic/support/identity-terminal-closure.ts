import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import '../../../src/command/command.ts';
import {
  admitIdentityTerminalCapture,
  runIdentityTerminalCommand,
} from '../../../src/semantic/identity-terminal-closure-command.ts';
import { createPool } from '../../../src/database/pool.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { IDENTITY_EPOCH_PROGRESS } from '../../../src/semantic/events.ts';
import { installIdentityEpochBootstrap } from '../../../src/semantic/identity-epoch-bootstrap-install.ts';
import { stepIdentityEpochBootstrap } from '../../../src/semantic/identity-epoch-bootstrap.ts';
import { readIdentityMappings } from '../../../src/semantic/identity-adapters/identity-epoch-read.ts';
import { home, identityEpochDatabase, seedLegacyRoot } from './identity-epoch.ts';

export type Deployment = Awaited<ReturnType<typeof identityEpochDatabase>>;
export type Boundary =
  | 'export'
  | 'output-export'
  | 'hold'
  | 'receive'
  | 'install'
  | 'promote'
  | 'ack'
  | 'withdraw'
  | 'close'
  | 'claim-release';
const boundarySQL: Record<Boundary, RegExp> = {
  export: /INSERT INTO semantic\.identity_epoch_bootstrap_page\b/,
  'output-export': /SET closure_export_transaction=\$3/,
  hold: /SET closure_successor_ticket=\$3/,
  receive: /INSERT INTO semantic\.identity_epoch_original\(partition_no,generation,original,terminal,/,
  install: /SET closure_state='installed',terminal=\$3/,
  promote: /UPDATE semantic\.identity_epoch_original SET closure_state='installed'/,
  ack: /SET closure_state='active',closure_ack_transaction=/,
  withdraw: /SET source_revision=\$5,closure_state='withdrawn'/,
  close: /SET closure_state='closing',closure_claim=/,
  'claim-release': /SET closure_claim=NULL,closure_mutation_xid=NULL/,
};

/** Historical input only: no mapping, ready bit, source ACK or custody is seeded. */
export async function seedChain(
  db: Deployment,
  length: number,
  firstRoute = 0x7100,
  homes = 3,
  terminal: 'present' | 'absent' = 'present',
) {
  const ids: string[] = [];
  for (let index = 0; index <= length; index++) {
    const route = firstRoute + (index % homes) * 16;
    // An incomplete historical snapshot may point at an endpoint with no source row or revision.
    ids.push(index === length && terminal === 'absent' ? newId(route) : await seedLegacyRoot(db, route));
  }
  for (let index = 0; index < length; index++) await historicalEdge(db, ids[index]!, ids[index + 1]!);
  return ids;
}

export async function historicalEdge(db: Deployment, original: string, target: string) {
  await db.admin.query(
    `INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id)
     SELECT $1,$2,coalesce(max(sequence),0)+1,$3,$4 FROM semantic.redirect
     WHERE route=$1 AND subject_id=$2`,
    [routeOf(original), original, target, randomUUID()],
  );
}

/** A separate real native writer can race a checked-out receiving/source command. */
export async function appendEdge(db: Deployment, original: string, target: string) {
  const writer = createPool(db.url);
  try {
    await runIdentityTerminalCommand(
      writer,
      { maintenance: true, partition: home(original) },
      async (tx, { transactionId }) => {
        await admitIdentityTerminalCapture(tx, [original]);
        await tx.query(
          `INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id)
         SELECT $1,$2,coalesce(max(sequence),0)+1,$3,$4 FROM semantic.redirect
         WHERE route=$1 AND subject_id=$2`,
          [routeOf(original), original, target, transactionId],
        );
        return {
          value: null,
          events: [{ type: IDENTITY_EPOCH_PROGRESS, data: { partition: home(original), generation: '1' } }],
        };
      },
    );
  } finally {
    await writer.end();
  }
}

export async function appendMember(db: Deployment, terminal: string, member: string) {
  const writer = createPool(db.url);
  try {
    await runIdentityTerminalCommand(writer, { maintenance: true, partition: home(terminal) }, async (tx) => {
      await admitIdentityTerminalCapture(tx, [terminal]);
      await tx.query(
        `INSERT INTO semantic.merge_member(route,subject_id,member_id,phase,cursor)
         VALUES($1,$2,$3,'done','[]'::jsonb)`,
        [routeOf(terminal), terminal, member],
      );
      return {
        value: null,
        events: [{ type: IDENTITY_EPOCH_PROGRESS, data: { partition: home(terminal), generation: '1' } }],
      };
    });
  } finally {
    await writer.end();
  }
}

export async function sourceHead(db: Deployment, original: string) {
  return (
    await db.admin.query<{ revision: string; captured_revision: string }>(
      'SELECT revision::text,captured_revision::text FROM semantic.identity_epoch_dirty WHERE route=$1 AND original=$2',
      [routeOf(original), original],
    )
  ).rows[0]!;
}

export async function retainedPage(db: Deployment, original: string) {
  return (
    await db.admin.query<{ generation: string; transaction_id: string; acknowledged: boolean }>(
      `SELECT p.generation::text,p.transaction_id::text,p.acknowledged
       FROM semantic.identity_epoch_bootstrap_page p
       WHERE p.partition_no=$1 ORDER BY p.generation DESC LIMIT 1`,
      [home(original)],
    )
  ).rows[0];
}

export async function assertRetained(db: Deployment, original: string) {
  const page = await retainedPage(db, original);
  expect(page).toBeDefined();
  // Transport ACK can transfer a page to its native source header without
  // acknowledging h. Either retained body must own this unfinished original.
  const custody = (
    await db.admin.query(
      `SELECT 1 FROM semantic.identity_epoch_bootstrap_row
    WHERE partition_no=$1 AND original=$2 UNION ALL
    SELECT 1 FROM semantic.identity_epoch_mapping WHERE route/16=$1 AND original=$2
      AND closure_state IN ('exporting','installed','withdrawn')`,
      [home(original), original],
    )
  ).rows;
  expect(custody.length).toBeGreaterThan(0);
  expect((await readIdentityMappings(db.pool, [original]))[0]?.state).not.toBe('mapped');
  return page!;
}

export async function settle(db: Deployment, ids: readonly string[], original = ids[0]!, rounds = 64) {
  const homes = [...new Set([...ids].reverse().map(home))];
  let observed = (await readIdentityMappings(db.pool, [original]))[0]!;
  let steps = 0;
  for (let round = 0; round < rounds && observed.state !== 'mapped'; round++) {
    for (const partition of homes) {
      const progress = await stepIdentityEpochBootstrap(db.pool, partition);
      expect(progress.work.rows).toBeLessThanOrEqual(100);
      expect(progress.native.partition).toBe(partition);
      expect(progress.work.statements).toBeGreaterThan(0);
      steps++;
    }
    observed = (await readIdentityMappings(db.pool, [original]))[0]!;
  }
  return { observed, steps };
}

/** Interpose at a real statement or after its real COMMIT; never substitute SQL results. */
export async function atBoundary<T>(
  db: Deployment,
  boundary: Boundary,
  when: 'before' | 'after-commit',
  action: () => Promise<void>,
  operation: () => Promise<T>,
  sourcePartition?: number,
  original?: string,
) {
  const saved = new Map<PoolClient, PoolClient['query']>();
  let fired = false;
  const acquire = (client: PoolClient) => {
    if (saved.has(client)) return;
    const query = client.query;
    saved.set(client, query);
    let matched = false;
    client.query = function (...args: unknown[]) {
      const { sql, values: parameters } = statementOf(args);
      if (/^BEGIN\b/i.test(sql)) matched = false;
      const first = parameters[0];
      const scalar =
        typeof first === 'number' && Number.isSafeInteger(first)
          ? first
          : typeof first === 'string' && /^(?:0|[1-9][0-9]*)$/.test(first)
            ? Number(first)
            : undefined;
      const nativePartition =
        scalar !== undefined &&
        (boundary === 'output-export' ||
          boundary === 'install' ||
          boundary === 'ack' ||
          boundary === 'hold' ||
          boundary === 'withdraw' ||
          boundary === 'claim-release')
          ? Math.floor(scalar / 16)
          : scalar;
      const matchesSource =
        (sourcePartition === undefined || nativePartition === sourcePartition) &&
        (original === undefined || parameters.includes(original));
      const before = !fired && matchesSource && boundarySQL[boundary].test(sql) && when === 'before';
      if (!fired && matchesSource && boundarySQL[boundary].test(sql)) matched = true;
      const afterCommit = !fired && matched && /^COMMIT\s*;?\s*$/i.test(sql) && when === 'after-commit';
      if (before) fired = true;
      const after = async () => {
        if (afterCommit && !fired) {
          fired = true;
          await action();
        }
      };
      if (!before && !afterCommit) return Reflect.apply(query, client, args);
      const callback = args.at(-1);
      if (typeof callback === 'function') {
        const nativeArgs = [...args];
        nativeArgs[nativeArgs.length - 1] = (...received: unknown[]) => {
          if (received[0]) return callback(...received);
          void after().then(
            () => callback(...received),
            (error: unknown) => callback(error),
          );
        };
        const dispatch = () => Reflect.apply(query, client, nativeArgs);
        if (!before) return dispatch();
        void Promise.resolve()
          .then(action)
          .then(dispatch)
          .catch((error: unknown) => callback(error));
        return undefined;
      }
      return (async () => {
        if (before) await action();
        const result = await Reflect.apply(query, client, args);
        await after();
        return result;
      })();
    } as PoolClient['query'];
  };
  db.pool.on('acquire', acquire);
  try {
    return await operation();
  } finally {
    db.pool.off('acquire', acquire);
    for (const [client, query] of saved) client.query = query;
    expect(fired, `native ${boundary} boundary must actually execute`).toBe(true);
  }
}

function statementOf(args: unknown[]): { sql: string; values: unknown[] } {
  const params = args.filter((arg) => typeof arg !== 'function');
  const head = params[0];
  if (typeof head === 'string') return { sql: head, values: Array.isArray(params[1]) ? params[1] : [] };
  if (head && typeof head === 'object' && typeof (head as { text?: unknown }).text === 'string') {
    const config = head as { text: string; values?: unknown };
    if (Array.isArray(config.values)) return { sql: config.text, values: config.values };
    if (Array.isArray(params[1])) return { sql: config.text, values: params[1] };
    if (config.values && typeof config.values === 'object') {
      const named = config.values as Record<string, unknown>;
      const partition = named.partition_no ?? named.partition;
      return {
        sql: config.text,
        values: typeof partition === 'number' || typeof partition === 'string' ? [partition] : [],
      };
    }
    return { sql: config.text, values: [] };
  }
  return { sql: '', values: [] };
}

function homeOf(values: unknown[]): number {
  const invalid = () => new Error('Native transaction did not identify its home before protected access');
  const canonicalHome = (value: unknown): number => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 4095) return value;
    if (typeof value === 'string' && /^(?:0|[1-9][0-9]{0,3})$/.test(value)) {
      const home = Number(value);
      if (home <= 4095) return home;
    }
    throw invalid();
  };
  const first = values[0];
  let operands: unknown[];
  if (Array.isArray(first)) operands = first;
  else if (typeof first === 'string' && first.startsWith('{')) {
    // Standard Query encodes integer[] as quoted Postgres array elements; pg also accepts bare integers.
    if (
      !/^\{(?:"(?:0|[1-9][0-9]{0,3})"|0|[1-9][0-9]{0,3})(?:,(?:"(?:0|[1-9][0-9]{0,3})"|0|[1-9][0-9]{0,3}))*\}$/.test(
        first,
      )
    )
      throw invalid();
    operands = first
      .slice(1, -1)
      .split(',')
      .map((entry) => (entry.startsWith('"') ? entry.slice(1, -1) : entry));
  } else operands = [first];
  const homes = operands.map(canonicalHome);
  const partition = homes[0];
  if (partition === undefined) throw invalid();
  expect(new Set(homes).size).toBe(1);
  return partition;
}

function homePolicy(key: string): string {
  // current_setting() in the policy itself is not a planner constant; the leakproof wrapper is.
  if (key === 'partition_no') return 'partition_no=semantic.terminal_test_home()';
  if (key === 'shard') return "consumer='' AND shard=semantic.terminal_test_home()";
  return `route >= semantic.terminal_test_home() * 16 AND route < (semantic.terminal_test_home() + 1) * 16`;
}

function bindHomeQuery(client: PoolClient, original: PoolClient['query'], role: string, partition: number) {
  return Promise.resolve(Reflect.apply(original, client, [`SET LOCAL ROLE ${role}`])).then(() =>
    Reflect.apply(original, client, ["SELECT set_config('terminal_test.home',$1,true)", [String(partition)]]),
  );
}

/** Preserve pg's callback and Query overloads. An async wrapper drops Pool.query's done() and leaks the lease. */
function wrapHomeQuery(
  client: PoolClient,
  original: PoolClient['query'],
  role: string,
  onBound: () => void,
  onBindingError: (error: unknown) => void,
): PoolClient['query'] {
  let inTransaction = false;
  let bound = false;
  return function wrapped(this: PoolClient, ...args: unknown[]) {
    const { sql, values } = statementOf(args);
    if (/^BEGIN\b/i.test(sql)) {
      inTransaction = true;
      bound = false;
    } else if (/^(COMMIT|ROLLBACK)\b/i.test(sql)) {
      inTransaction = false;
      bound = false;
    }
    const dispatch = () => Reflect.apply(original, client, args);
    if (!inTransaction || bound || !/(?:core\.partition|semantic\.identity_epoch_)/.test(sql)) return dispatch();
    let partition: number;
    try {
      partition = homeOf(values);
    } catch (error) {
      onBindingError(error);
      throw error;
    }
    const callback =
      typeof args.at(-1) === 'function' ? (args.at(-1) as (error: unknown, result?: unknown) => unknown) : undefined;
    const work = bindHomeQuery(client, original, role, partition).then(
      () => {
        bound = true;
        onBound();
        return dispatch();
      },
      (error: unknown) => {
        onBindingError(error);
        throw error;
      },
    );
    if (!callback) return work;
    void work.then(
      () => {},
      (error) => callback(error),
    );
    return undefined;
  } as PoolClient['query'];
}

/** PostgreSQL, including nested functions, enforces one home per transaction.
 * The role has no owner/superuser/RLS bypass; each BEGIN must bind a new home.
 */
export async function isolatedDeployment() {
  const db = await identityEpochDatabase();
  const role = `terminal_home_${randomUUID().replaceAll('-', '')}`;
  const tables: { schema: string; name: string; key: string }[] = [];
  const saved = new Map<PoolClient, PoolClient['query']>();
  let enforcedTransactions = 0;
  let firstBindingError: { error: unknown } | undefined;
  const acquire = (client: PoolClient) => {
    // Install once per physical lease owner so later boundary wrappers remain composed above it.
    if (saved.has(client)) return;
    const query = client.query;
    saved.set(client, query);
    client.query = wrapHomeQuery(
      client,
      query,
      role,
      () => {
        enforcedTransactions++;
      },
      (error) => {
        firstBindingError ??= { error };
      },
    );
  };
  return {
    ...db,
    async install({ ratingIdentityRepair = false } = {}) {
      expect((await installIdentityEpochBootstrap(db.pool)).mode).toBe('legacy');
      await db.admin.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
      await db.admin.query(`CREATE OR REPLACE FUNCTION semantic.terminal_test_home() RETURNS integer
        LANGUAGE sql STABLE LEAKPROOF PARALLEL SAFE
        AS $$ SELECT current_setting('terminal_test.home', true)::integer $$`);
      await db.admin.query(`GRANT USAGE ON SCHEMA semantic,core,editorial,access,library TO ${role}`);
      await db.admin.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA semantic,core TO ${role}`);
      await db.admin.query(`GRANT SELECT ON ALL TABLES IN SCHEMA access,editorial,library TO ${role}`);
      await db.admin.query(`GRANT SELECT,INSERT ON editorial.write_basis TO ${role}`);
      await db.admin.query(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA semantic,core,access,editorial TO ${role}`);
      await db.admin.query(
        `GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA semantic,core,access,editorial,library TO ${role}`,
      );
      await db.admin.query(`GRANT EXECUTE ON FUNCTION semantic.terminal_test_home() TO ${role}`);
      // Advancing the native command head also advances Search's same-home freshness row.
      await db.admin.query(`GRANT USAGE ON SCHEMA search TO ${role}`);
      await db.admin.query(
        `GRANT SELECT (partition_no, head), INSERT (partition_no, head), UPDATE (head)
         ON search.freshness_home TO ${role}`,
      );
      await db.admin.query(
        `GRANT SELECT (consumer, shard, positions), INSERT (consumer, shard, positions, pending),
           UPDATE (positions, pending) ON search.freshness_positions TO ${role}`,
      );
      const protectedTables = (
        await db.admin.query<{ schema: string; name: string; key: string }>(`
          SELECT n.nspname schema,c.relname name,
            CASE WHEN EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='partition_no')
              THEN 'partition_no' ELSE 'route' END key
          FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE c.relkind='r' AND (
            (n.nspname='semantic' AND (c.relname LIKE 'identity_epoch_%'
              OR c.relname LIKE 'identity_terminal_closure%' OR c.relname IN ('subject','redirect','merge_member')))
            OR (n.nspname='core' AND c.relname='partition'))
            AND EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname IN ('route','partition_no'))
          ORDER BY n.nspname,c.relname
        `)
      ).rows;
      protectedTables.push(
        { schema: 'search', name: 'freshness_home', key: 'partition_no' },
        { schema: 'search', name: 'freshness_positions', key: 'shard' },
      );
      if (ratingIdentityRepair) {
        // Semantic's hold binds the native role through the Rating writes and COMMIT.
        await db.admin.query(`GRANT USAGE ON SCHEMA rating TO ${role}`);
        await db.admin.query(`GRANT SELECT ON rating.voter_realm, rating.vote TO ${role}`);
        await db.admin.query(`GRANT UPDATE (counted_target, counted_revision) ON rating.vote TO ${role}`);
        await db.admin.query(`GRANT INSERT ON rating.identity_repair_receipt TO ${role}`);
        await db.admin.query(
          `GRANT SELECT, INSERT, UPDATE (generation, work_id, state, mode, cursor, through_key, selected)
           ON rating.identity_work_frame TO ${role}`,
        );
        // Counted-target changes also run Library's invoker-rights score triggers.
        await db.admin.query(
          `GRANT INSERT (route, account_id), UPDATE (revision) ON library.shelf_score_head TO ${role}`,
        );
        await db.admin.query(`GRANT INSERT, UPDATE (state, type_id, units) ON library.shelf_score TO ${role}`);
        for (const name of ['voter_realm', 'vote', 'identity_repair_receipt', 'identity_work_frame'])
          protectedTables.push({ schema: 'rating', name, key: 'route' });
        for (const name of ['entry', 'shelf_score_head', 'shelf_score'])
          protectedTables.push({ schema: 'library', name, key: 'route' });
      }
      for (const table of protectedTables) {
        const predicate = homePolicy(table.key);
        await db.admin.query(`ALTER TABLE ${table.schema}.${table.name} ENABLE ROW LEVEL SECURITY`);
        await db.admin.query(`CREATE POLICY terminal_native_home ON ${table.schema}.${table.name} TO ${role}
          USING (${predicate})
          WITH CHECK (${predicate})`);
        tables.push(table);
      }
      db.pool.on('acquire', acquire);
    },
    async close() {
      db.pool.off('acquire', acquire);
      for (const [client, query] of saved) client.query = query;
      const failures: unknown[] = [];
      const attempt = async (cleanup: () => unknown) => {
        try {
          await cleanup();
        } catch (error) {
          failures.push(error);
        }
      };
      if (tables.length) {
        await attempt(() => {
          try {
            expect(enforcedTransactions).toBeGreaterThan(0);
          } catch (error) {
            if (firstBindingError)
              throw new AggregateError(
                [firstBindingError.error, error],
                'Native home binding failed before enforcement',
              );
            throw error;
          }
        });
        for (const table of [...tables].reverse()) {
          await attempt(() => db.admin.query(`DROP POLICY terminal_native_home ON ${table.schema}.${table.name}`));
          await attempt(() => db.admin.query(`ALTER TABLE ${table.schema}.${table.name} DISABLE ROW LEVEL SECURITY`));
        }
        await attempt(() => db.admin.query(`DROP FUNCTION IF EXISTS semantic.terminal_test_home()`));
        await attempt(() => db.admin.query(`DROP OWNED BY ${role}`));
        await attempt(() => db.admin.query(`DROP ROLE ${role}`));
      }
      await attempt(() => db.close());
      if (failures.length === 1) throw failures[0];
      if (failures.length) throw new AggregateError(failures, 'Native home enforcement and cleanup failed');
    },
  };
}
