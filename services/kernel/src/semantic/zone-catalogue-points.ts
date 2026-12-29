import type { Release } from '@rezics/definitions';
import type { Source } from '@rezics/definitions/bulk';
import type { PoolClient, QueryResultRow } from 'pg';
import { EMPTY_ACCESS_WORK, type AccessWork, type AccessWorkAccounting } from '../access/work.ts';
import { readActiveFencesInSnapshot } from '../content/source-fences.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import { withQueryAccounting } from '../database/pool.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { zeroScopeWork, type ScopeExecutionLedger } from '../search/contract/index.ts';
import type { RelationFacetMatch } from '../search/index.ts';
import { disclosedBookLink } from './book-topics.ts';
import { sourceTuple } from './fences.ts';
import { observeListIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { identitySourceSupportJob } from './identity-source-support-scope.ts';
import {
  LeafNativeWork,
  LeafReservationUnavailable,
  normalizeSourceStatement,
  selectedCandidate,
  selectedRank,
  sourceBytes,
  sourceObject,
} from './scope-leaf-selection.ts';
import anchor from './scope-leaf-selection-anchor.sql';
import candidate from './scope-leaf-selection-candidate.sql';
import membership from './scope-leaf-selection-membership.sql';
import pairCompact from './scope-leaf-selection-pair-compact.sql';
import pairWitness from './scope-leaf-selection-pair-witness.sql';
import privacy from './scope-leaf-selection-privacy.sql';
import provenance from './scope-leaf-selection-provenance.sql';
import slot from './scope-leaf-selection-slot.sql';

type PointWork = Pick<LeafNativeWork, 'accounting'>;
type CataloguePair = { route: number; subject: string; property: string; target: string };
type CatalogueHit = CataloguePair & { slot: string; candidate: string; more: boolean };
type Header = {
  id: string;
  active: boolean;
  visibility: string | null;
  redirect: string | null;
  type: string | null;
  revision: number | null;
  current_release: string | null;
};

// Compose only closed native point statements. Every substitution is a column or a literal
// owned here. All caller data goes through a single bound JSON parameter.
function subjectQuery() {
  return `SELECT k.id, p.write_state='active' AS active, s.*
    FROM jsonb_to_recordset($1::jsonb) AS k(id uuid, route integer, home integer)
    LEFT JOIN core.partition p ON p.partition_no=k.home
    LEFT JOIN LATERAL (${correlateSql(anchor, { route: 'k.route', subject_id: 'k.id', max_bytes: '512' })}) s ON true`;
}

// One possible witness and one lookahead per domain. Empty means that both native
// seeks completed. A rejected witness can never certify absence past a lookahead.
function pairQuery() {
  function probe(statement: typeof pairCompact | typeof pairWitness, start: string) {
    const operands = { route: 'k.route', subject_id: 'k.subject', property: 'k.property', value: 'k.target' };
    const first = correlateSql(statement, { ...operands, after: start, has_after: 'false' });
    const second = correlateSql(statement, { ...operands, after: 'first_hit.after', has_after: 'true' });
    return `SELECT first_hit.slot_id, first_hit.candidate_id, EXISTS (${second}) AS more FROM (${first}) first_hit`;
  }
  return `SELECT k.*, raw.slot_id AS slot, raw.candidate_id AS candidate, raw.more
    FROM jsonb_to_recordset($1::jsonb) AS k(route integer, subject uuid, property text, target text)
    CROSS JOIN LATERAL (
      (${probe(pairCompact, '0')}) UNION ALL
      (${probe(pairWitness, "'00000000-0000-0000-0000-000000000000'")})
    ) raw`;
}

type Selection = CatalogueHit & {
  expanded: boolean | null;
  operation: string | null;
  head: string | null;
  selected: unknown;
  concealed: boolean;
  property_matches: boolean | null;
  body: unknown;
  release: string | null;
  revision: number | null;
  source: unknown;
  source_bytes: number | null;
};

function selectionQuery() {
  const at = { route: 'k.route', subject_id: 'k.subject', candidate_id: 'k.candidate', slot_id: 'k.slot' };
  const recorded = correlateSql(provenance, {
    routes: 'ARRAY[k.route]',
    subjects: 'ARRAY[k.subject]',
    candidates: 'ARRAY[k.candidate]',
    slots: 'ARRAY[k.slot]',
    max_bytes: '2048',
  });
  return `SELECT k.*, h.operation AS head, m.selected, p.concealed, c.body, c.operation, c.expanded, c.release,
             c.property = k.property AND c.slot_id::uuid = k.slot AS property_matches,
             r.revision, r.source, r.source_bytes
    FROM jsonb_to_recordset($1::jsonb) AS k(
      route integer, subject uuid, property text, target text, slot uuid, candidate uuid, more boolean)
    LEFT JOIN LATERAL (${correlateSql(slot, at)}) h ON true
    LEFT JOIN LATERAL (${correlateSql(membership, at)}) m ON h.operation='expand'
    LEFT JOIN LATERAL (${correlateSql(privacy, at)}) p ON true
    LEFT JOIN LATERAL (${correlateSql(candidate, { ...at, max_bytes: '4096' })}) c ON true
    LEFT JOIN LATERAL (${recorded}) r ON true`;
}

async function batch<R extends QueryResultRow>(
  client: PoolClient,
  work: PointWork,
  sql: string,
  rows: readonly object[],
  perKey: Partial<AccessWork>,
  actual: (result: readonly R[]) => Partial<Omit<AccessWork, 'rows' | 'bytes'>>,
) {
  const values = [JSON.stringify(rows)];
  const cost = { ...EMPTY_ACCESS_WORK, ...perKey };
  const n = rows.length;
  const bytes = sourceBytes(values);
  const bound = {
    keys: n * cost.keys,
    witnesses: n * cost.witnesses,
    points: n * cost.points,
    rows: n * cost.rows,
    bytes: bytes + n * cost.bytes,
    emptySeeks: n * cost.emptySeeks,
  };
  return work.accounting.run(
    'Zone catalogue native points',
    bound,
    async () => (await client.query<R>(sql, values)).rows,
    (result) => ({ ...bound, bytes: bytes + sourceBytes(result), ...actual(result) }),
  );
}

function readCataloguePairWitnesses(client: PoolClient, work: PointWork, pairs: readonly CataloguePair[]) {
  // Each domain charges its first seek. A lookahead runs for every raw hit, even if rejected.
  return batch<CatalogueHit>(
    client,
    work,
    pairQuery(),
    pairs,
    { keys: 4, witnesses: 4, points: 4, rows: 7, bytes: 1024, emptySeeks: 4 },
    (rows) => {
      const seeks = 2 * pairs.length + rows.length;
      return {
        keys: seeks,
        witnesses: seeks,
        points: seeks,
        emptySeeks: 2 * pairs.length - rows.filter((row) => row.more).length,
      };
    },
  );
}

function readCatalogueSelections(client: PoolClient, work: PointWork, hits: ReadonlyMap<string, CatalogueHit>) {
  // Native bounds per witness: slot (5), selection (34), privacy (7), candidate (7),
  // recording provenance (12) and the supplied input. Full plans are paid on misses too.
  return batch<Selection>(
    client,
    work,
    selectionQuery(),
    [...hits.values()],
    { keys: 2, witnesses: 1, points: 12, rows: 66, bytes: 8192, emptySeeks: 2 },
    (rows) => ({ emptySeeks: rows.filter((row) => row.head === 'expand' && !row.selected).length }),
  );
}

const notProven = 'not_proven' as const;
const maxPairs = 32;
const pairKey = (p: Pick<CataloguePair, 'subject' | 'property' | 'target'>) =>
  [p.subject, p.property, p.target].join('/');

// The signed-in actor's inverse-membership and grant probes are metadata. Keep
// those keys independent of selected statement keys, as in readCataloguePointEvidence.
// Every other dimension shares a ceiling, including any outstanding reservations.
function leafBudget(ledger: ScopeExecutionLedger, authority: boolean, other: () => AccessWork): AccessWork {
  return {
    get keys() {
      const r = ledger.remaining().remaining;
      return authority ? r.identityMetadataRows : r.candidateKeys;
    },
    get points() {
      return ledger.remaining().remaining.nativePoints - other().points;
    },
    get witnesses() {
      return ledger.remaining().remaining.witnessKeys - other().witnesses;
    },
    get rows() {
      return ledger.remaining().remaining.nativeRows - other().rows;
    },
    get emptySeeks() {
      return ledger.remaining().remaining.emptySeeks - other().emptySeeks;
    },
    // SQL text settles on the transport, outside the owner's operand/result accounting.
    get bytes() {
      return ledger.remaining().remaining.bytes - other().bytes;
    },
  };
}

/** One Zone point observation. Search owns the transaction and both filter plans.
 * Only selected links with current provenance can establish a positive pair. */
export class ZoneCataloguePoints {
  private readonly work: LeafNativeWork;
  private exhausted = false;
  private pairs?: Map<string, CataloguePair>;

  constructor(
    private readonly ledger: ScopeExecutionLedger,
    actorKind: Actor['kind'],
    deadline: number,
  ) {
    const authorization =
      actorKind === 'account'
        ? new LeafNativeWork(
            leafBudget(ledger, true, () => this.work.usage()),
            deadline,
          )
        : undefined;
    this.work = new LeafNativeWork(
      leafBudget(ledger, false, () => authorization?.usage() ?? EMPTY_ACCESS_WORK),
      deadline,
      authorization?.accounting,
    );
  }

  get accounting(): Pick<AccessWorkAccounting, 'run'> {
    return this.work.accounting;
  }

  get authorization() {
    return this.work.authorization;
  }

  capture<T>(read: () => Promise<T>) {
    const { work, ledger } = this;
    return work.accounting.capture(() =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query: (sql, _operands, dispatch) => {
            // A failed statement must always leave room for ROLLBACK. The closing
            // command is prepaid exactly once at BEGIN, in either outcome.
            if (sql === 'COMMIT' || sql === 'ROLLBACK') return dispatch();
            const transaction = sql.startsWith('BEGIN');
            const statements = transaction ? 2 : 1;
            const bytes = Buffer.byteLength(sql) + (transaction ? 8 : 0);
            if (ledger.remaining().remaining.statements < statements || work.remaining('bytes') < bytes) {
              this.exhausted = true;
              throw new LeafReservationUnavailable();
            }
            ledger.consume({ ...zeroScopeWork(), statements, bytes });
            return transaction
              ? work.accounting.run('Zone source transaction', { ...EMPTY_ACCESS_WORK, points: 3 }, dispatch)
              : dispatch();
          },
        },
        read,
      ),
    );
  }

  reservationUnavailable(error: unknown) {
    return this.exhausted || error instanceof LeafReservationUnavailable;
  }

  /** Read the supplied Subject keys together on the caller's admitted snapshot. */
  readHeaders(client: PoolClient, keys: readonly { id: string; route: number; home: number }[]) {
    return batch<Header>(
      client,
      this.work,
      subjectQuery(),
      keys,
      { keys: 1, points: 4, rows: 9, bytes: 4096, emptySeeks: 1 },
      (rows) => ({ emptySeeks: rows.filter((row) => row.visibility === null).length }),
    );
  }

  /** An absent redirect alone does not prove a published self mapping. The mapping
   * owner reads the original and its control group in this same physical snapshot. */
  async readSelfMappings(client: PoolClient, ids: readonly string[]) {
    const { work, ledger } = this;
    if (identitySourceSupportJob()) throw new LeafReservationUnavailable();
    const n = ids.length;
    // Each key can contribute a source, a current and pending control, and both owners.
    let metadata = 5 * n;
    const authorityKeys = work.authorization === work.accounting ? 0 : work.authorization.usage().keys;
    if (metadata + authorityKeys > ledger.remaining().remaining.identityMetadataRows)
      throw new LeafReservationUnavailable();
    const routes = ids.map((id) => routeOf(id)!);
    const input = sourceBytes([ids, routes, [...new Set(routes.map(partitionOf))]]);
    const bound = {
      ...EMPTY_ACCESS_WORK,
      keys: n,
      points: 8 * n,
      rows: 16 * n,
      emptySeeks: n,
      bytes: input + 8192 * n,
    };
    let bytes = input;
    const current = await work.accounting.run(
      'Zone published identity',
      bound,
      async () => {
        try {
          return await observeListIdentityMappingsInSnapshot(client, ids, (evidence) => {
            const { sourceOwners, sourceRows, controlOwners, pendingRows, currentRows } = evidence;
            metadata =
              sourceOwners.length + sourceRows.length + controlOwners.length + pendingRows.length + currentRows.length;
            bytes += sourceBytes(evidence);
          });
        } finally {
          ledger.consume({ ...zeroScopeWork(), identityMetadataRows: metadata });
        }
      },
      ({ mappings }) => ({ ...bound, bytes, emptySeeks: mappings.filter((m) => m.state === 'absent').length }),
    );
    const mappings = new Map(ids.map((id, i) => [id, current.mappings[i]]));
    return (id: string): RelationFacetMatch => {
      const mapping = mappings.get(id);
      if (mapping?.state !== 'mapped' || mapping.original !== id) return notProven;
      return mapping.terminal === id;
    };
  }

  addPair(subject: string, property: string, target: string) {
    const pairs = (this.pairs ??= new Map<string, CataloguePair>());
    const pair = { subject, property, target, route: routeOf(subject)! };
    const key = pairKey(pair);
    pairs.set(key, pair);
    if (pairs.size > maxPairs) throw new LeafReservationUnavailable();
    return key;
  }

  async readPairs(client: PoolClient, release: Release, digest: string, routeKey: Uint8Array) {
    const matches = new Map<string, RelationFacetMatch>();
    if (!this.pairs) return matches;
    const { work } = this;
    const pairs = [...this.pairs.values()];
    if (pairs.length > maxPairs) throw new LeafReservationUnavailable();
    const raw = await readCataloguePairWitnesses(client, work, pairs);
    for (const pair of pairs) matches.set(pairKey(pair), false);
    const hits = new Map<string, CatalogueHit>();
    for (const row of raw) {
      if (row.more) matches.set(pairKey(row), notProven);
      if (routeOf(row.slot) !== row.route || routeOf(row.candidate) !== row.route)
        throw new LeafReservationUnavailable();
      hits.set([pairKey(row), row.slot, row.candidate].join('/'), row);
    }
    if (!hits.size) return matches;
    const rows = await readCatalogueSelections(client, work, hits);
    if (rows.length !== hits.size) throw new LeafReservationUnavailable();
    const imported: { key: string; tuple: ReturnType<typeof sourceTuple> }[] = [];
    for (const row of rows) {
      const key = pairKey(row);
      const incomplete = () => {
        if (matches.get(key) !== true) matches.set(key, notProven);
      };
      if (row.concealed) continue;
      if (
        !row.property_matches ||
        !sourceObject(row.body) ||
        row.release !== digest ||
        row.revision === null ||
        row.source_bytes === null ||
        row.concealed !== false
      ) {
        incomplete();
        continue;
      }
      if (row.head === 'expand') {
        if (selectedCandidate(row.selected)?.candidate !== row.candidate) continue;
      } else if (row.expanded || row.operation !== 'assert' || !selectedRank(row.body.rank)) continue;
      if (!disclosedBookLink(row.body, row.target)) continue;
      const statement = normalizeSourceStatement(row.property, row.body, release.properties);
      if (!statement || statement.facet?.kind !== 'item' || statement.value !== row.target) {
        incomplete();
        continue;
      }
      if (row.source === null && row.source_bytes === 0) matches.set(key, true);
      else if (
        sourceObject(row.source) &&
        typeof row.source.source === 'string' &&
        typeof row.source.external_id === 'string' &&
        row.source.field_group === 'facts'
      )
        imported.push({ key, tuple: sourceTuple(routeKey, row.source as Source) });
      else incomplete();
    }
    if (imported.length) {
      const tuples = imported.map((entry) => entry.tuple);
      const count = tuples.length;
      const bytes = sourceBytes(tuples);
      const bound = {
        ...EMPTY_ACCESS_WORK,
        keys: count,
        points: 2 * count,
        rows: 5 * count,
        emptySeeks: count,
        bytes: 2 * bytes + 512 * count,
      };
      const fences = await work.accounting.run(
        'Zone current source fences',
        bound,
        () => readActiveFencesInSnapshot(client, tuples),
        (result) => ({
          ...bound,
          bytes: bytes + sourceBytes(result),
          emptySeeks: result.filter((f) => !f.securityRevision).length,
        }),
      );
      for (const [i, entry] of imported.entries()) {
        const fence = fences[i];
        if (fence?.takenDown === false) matches.set(entry.key, true);
        else if (!fence && matches.get(entry.key) !== true) matches.set(entry.key, notProven);
      }
    }
    return matches;
  }
}
