import type { Release } from '@rezics/definitions';
import type { Source } from '@rezics/definitions/bulk';
import { admitFilter, FilterError, parseFilter, type FilterDocument } from '@rezics/filter';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { EMPTY_ACCESS_WORK, type AccessWork } from '../access/work.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { readActiveFencesInSnapshot } from '../content/source-fences.ts';
import { withBoundedReadOnlyTransaction, withQueryAccounting } from '../database/pool.ts';
import type { WorkAllowance, WorkReceipt } from '../library/contract/work-dimensions.ts';
import { prepareReadDecisions, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readRelease, verifiedBaseReleaseBody } from '../semantic/definition-release-read.ts';
import { relatedReadDecisionEligibility } from '../semantic/eligibility.ts';
import { sourceTuple } from '../semantic/fences.ts';
import { observeListIdentityMappingsInSnapshot } from '../semantic/identity-adapters/identity-epoch-read.ts';
import { identitySourceSupportJob } from '../semantic/identity-source-support-scope.ts';
import {
  LeafNativeWork,
  LeafReservationUnavailable,
  normalizeSourceStatement,
  selectedCandidate,
  selectedRank,
  sourceBytes,
  sourceObject,
} from '../semantic/scope-leaf-selection.ts';
import anchor from '../semantic/scope-leaf-selection-anchor.sql';
import candidate from '../semantic/scope-leaf-selection-candidate.sql';
import membership from '../semantic/scope-leaf-selection-membership.sql';
import pairCompact from '../semantic/scope-leaf-selection-pair-compact.sql';
import pairWitness from '../semantic/scope-leaf-selection-pair-witness.sql';
import privacy from '../semantic/scope-leaf-selection-privacy.sql';
import provenance from '../semantic/scope-leaf-selection-provenance.sql';
import slot from '../semantic/scope-leaf-selection-slot.sql';
import { disclosedBookLink } from './book-classification.ts';
import { allCurrentMatch, compileCurrentOwnerFilter, currentConceptStatementsMatch } from './current-filter-plan.ts';
import { holdsCurrentType } from './current-leaf.ts';
import type { FactClause } from './disclosure/check.ts';
import { ScopeWork, zeroScopeWork } from './scope-work.ts';
import type { RelationFacetMatch } from './source.ts';

type Dependencies = { pool: Pool; access: Access; routeKey: Uint8Array };
type Input = {
  actor: Actor;
  at: AuthoritativeTime;
  deadline: number;
  releaseDigest: string;
  filter: FilterDocument;
  selection?: FilterDocument;
  ids: readonly string[];
  allowance: WorkAllowance;
};
type Predicate = Extract<FactClause, { values: readonly string[]; facet: 'statement' }>;
type Pair = { route: number; subject: string; property: string; target: string };
type Hit = Pair & { slot: string; candidate: string; more: boolean };
type Header = {
  id: string;
  active: boolean;
  visibility: string | null;
  redirect: string | null;
  type: string | null;
  revision: number | null;
  current_release: string | null;
};
const notProven = 'not_proven' as const;
const maxSubjects = 32;
const maxPairs = 32;
const schemeProperty = 'skos:inScheme';
const pairKey = (p: Pick<Pair, 'subject' | 'property' | 'target'>) => [p.subject, p.property, p.target].join('/');

// Compose only closed native point statements. Every substitution is a column or a literal
// owned here. All caller data goes through a single bound JSON parameter.
function point(statement: { sql: string; params: readonly string[] }, operands: Record<string, string>) {
  return statement.sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$(\d+)\b/g, (_, index: string) => {
      const name = statement.params[Number(index) - 1]!;
      if (!Object.hasOwn(operands, name)) throw new TypeError('Unknown Semantic point operand');
      return operands[name]!;
    });
}

function subjectQuery() {
  return `SELECT k.id, p.write_state='active' AS active, s.*
    FROM jsonb_to_recordset($1::jsonb) AS k(id uuid, route integer, home integer)
    LEFT JOIN core.partition p ON p.partition_no=k.home
    LEFT JOIN LATERAL (${point(anchor, { route: 'k.route', subject_id: 'k.id', max_bytes: '512' })}) s ON true`;
}

// One possible witness and one lookahead per domain. Empty means that both native
// seeks completed. A rejected witness can never certify absence past a lookahead.
function pairQuery() {
  function probe(statement: typeof pairCompact | typeof pairWitness, start: string) {
    const operands = { route: 'k.route', subject_id: 'k.subject', property: 'k.property', value: 'k.target' };
    const first = point(statement, { ...operands, after: start, has_after: 'false' });
    const second = point(statement, { ...operands, after: 'first_hit.after', has_after: 'true' });
    return `SELECT first_hit.slot_id, first_hit.candidate_id, EXISTS (${second}) AS more FROM (${first}) first_hit`;
  }
  return `SELECT k.*, raw.slot_id AS slot, raw.candidate_id AS candidate, raw.more
    FROM jsonb_to_recordset($1::jsonb) AS k(route integer, subject uuid, property text, target text)
    CROSS JOIN LATERAL (
      (${probe(pairCompact, '0')}) UNION ALL
      (${probe(pairWitness, "'00000000-0000-0000-0000-000000000000'")})
    ) raw`;
}

type Selection = Hit & {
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
  const recorded = point(provenance, {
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
    LEFT JOIN LATERAL (${point(slot, at)}) h ON true
    LEFT JOIN LATERAL (${point(membership, at)}) m ON h.operation='expand'
    LEFT JOIN LATERAL (${point(privacy, at)}) p ON true
    LEFT JOIN LATERAL (${point(candidate, { ...at, max_bytes: '4096' })}) c ON true
    LEFT JOIN LATERAL (${recorded}) r ON true`;
}

async function batch<R extends QueryResultRow>(
  client: PoolClient,
  work: LeafNativeWork,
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

async function pinnedRelease(client: PoolClient, work: LeafNativeWork, digest: string) {
  const input = sourceBytes([0, digest]);
  let bodyBytes = 0;
  if (!verifiedBaseReleaseBody(digest)) {
    const size = await work.accounting.run(
      'Zone immutable release size',
      { ...EMPTY_ACCESS_WORK, points: 1, rows: 1, bytes: input + 64, emptySeeks: 1 },
      async () =>
        (
          await client.query<{ bytes: number }>(
            'SELECT octet_length(body::text) AS bytes FROM semantic.definition_release WHERE route=0 AND digest=$1',
            [digest],
          )
        ).rows,
      (rows) => ({
        ...EMPTY_ACCESS_WORK,
        points: 1,
        rows: 1,
        bytes: input + sourceBytes(rows),
        emptySeeks: +!rows.length,
      }),
    );
    if (!size[0]) return null;
    bodyBytes = size[0].bytes;
  }
  const cold = !verifiedBaseReleaseBody(digest);
  // A warm read verifies the pinned digest in this snapshot. Only a cold read transfers a body.
  return work.accounting.run(
    'Zone immutable release',
    { ...EMPTY_ACCESS_WORK, points: 1, rows: 1, bytes: input + 256 + (cold ? bodyBytes : 0), emptySeeks: 1 },
    () => readRelease(client, digest, { composed: false }),
    (release) => ({
      ...EMPTY_ACCESS_WORK,
      points: 1,
      rows: 1,
      bytes: input + sourceBytes(!release ? [] : cold ? [{ body: release }] : [{ digest }]),
      emptySeeks: +!release,
    }),
  );
}

/** An absent redirect alone does not prove a published self mapping. The mapping
 * owner reads the original and its control group in this same physical snapshot. */
async function directIdentities(client: PoolClient, work: LeafNativeWork, ledger: ScopeWork, ids: string[]) {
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
  return new Map(ids.map((id, i) => [id, current.mappings[i]]));
}

function selectedClause(clause: FactClause): clause is Predicate {
  return (
    clause.facet === 'statement' &&
    'values' in clause &&
    (clause.property === 'schema:genre' || clause.property === 'schema:keywords') &&
    !clause.inverse &&
    !clause.qualifiers?.length &&
    !!clause.concept &&
    !clause.concept.includeChildren
  );
}

async function readPairs(
  client: PoolClient,
  work: LeafNativeWork,
  pairs: readonly Pair[],
  release: Release,
  digest: string,
  routeKey: Uint8Array,
) {
  const matches = new Map<string, RelationFacetMatch>();
  if (!pairs.length) return matches;
  if (pairs.length > maxPairs) throw new LeafReservationUnavailable();
  // Each domain charges its first seek. A lookahead runs for every raw hit, even if rejected.
  const raw = await batch<Hit>(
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
  for (const pair of pairs) matches.set(pairKey(pair), false);
  const hits = new Map<string, Hit>();
  for (const row of raw) {
    if (row.more) matches.set(pairKey(row), notProven);
    if (routeOf(row.slot) !== row.route || routeOf(row.candidate) !== row.route) throw new LeafReservationUnavailable();
    hits.set([pairKey(row), row.slot, row.candidate].join('/'), row);
  }
  if (!hits.size) return matches;
  // Native bounds per witness: slot (5), selection (34), privacy (7), candidate (7),
  // recording provenance (12) and the supplied input. Full plans are paid on misses too.
  const rows = await batch<Selection>(
    client,
    work,
    selectionQuery(),
    [...hits.values()],
    { keys: 2, witnesses: 1, points: 12, rows: 66, bytes: 8192, emptySeeks: 2 },
    (rows) => ({ emptySeeks: rows.filter((row) => row.head === 'expand' && !row.selected).length }),
  );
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

async function evaluate(
  deps: Dependencies,
  input: Input,
  ids: string[],
  work: LeafNativeWork,
  ledger: ScopeWork,
): Promise<{ values: RelationFacetMatch[]; selected: RelationFacetMatch[] }> {
  const uniform = (value: RelationFacetMatch) => {
    const values = ids.map(() => value);
    return { values, selected: values };
  };
  const unproved = () => uniform(notProven);
  if (!ids.length || ids.length > maxSubjects || !/^sha256:[0-9a-f]{64}$/.test(input.releaseDigest)) return unproved();
  const { pool, access } = deps;
  const { actor, deadline, at, releaseDigest } = input;
  const filters = [parseFilter(input.filter)];
  if (input.selection) filters.push(parseFilter(input.selection));
  // Native authority preparation finishes before the repeatable-read source checkout.
  const decisions = await prepareReadDecisions(access, {
    actor,
    actions: new Set(['subject:read']),
    time: at,
    context: { pool, deadline, time: at, work: work.authorization },
  });
  return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    const release = await pinnedRelease(client, work, releaseDigest);
    if (!release) return unproved();
    // The unfiltered menu and the selected list must see the very same
    // grants, identities and facts. Compile separately to preserve each
    // expression's three-valued logic, then deduplicate the native seeks.
    const plans = filters.map((filter) => {
      const plan = compileCurrentOwnerFilter(admitFilter(filter, release));
      return { plan, clauses: plan.leaves.flatMap((leaf) => (leaf.kind === 'catalogue' ? [leaf.clause] : [])) };
    });
    if (plans.some(({ plan }) => plan.leaves.some((leaf) => leaf.kind !== 'catalogue'))) return unproved();
    const clauses = plans.flatMap((entry) => entry.clauses);
    const subjects = new Set(ids);
    for (const clause of clauses) {
      if (!selectedClause(clause)) continue;
      subjects.add(clause.concept!.scheme);
      for (const value of clause.values) subjects.add(value);
    }
    if (subjects.size > maxSubjects) return unproved();
    const keys = Array.from(subjects).flatMap((id) => {
      const route = routeOf(id);
      return route === null ? [] : [{ id, route, home: partitionOf(route) }];
    });
    if (!keys.length) return uniform(false);
    const headers = await batch<Header>(
      client,
      work,
      subjectQuery(),
      keys,
      { keys: 1, points: 4, rows: 9, bytes: 4096, emptySeeks: 1 },
      (rows) => ({ emptySeeks: rows.filter((row) => row.visibility === null).length }),
    );
    const current = new Map(headers.map((row) => [row.id, row]));
    const originals = keys.map((key) => key.id);
    const allowed = await decisions.decide(
      client,
      {
        action: 'subject:read',
        resourceType: 'semantic.subject',
        ids: originals,
        eligibility: relatedReadDecisionEligibility(),
      },
      at,
    );
    const mappings = await directIdentities(client, work, ledger, originals);
    function disclosed(id: string): RelationFacetMatch {
      if (routeOf(id) === null) return false;
      const subject = current.get(id);
      if (!subject?.active || !allowed[id]) return notProven;
      if (!allowed[id].allowed || subject.visibility !== 'visible' || subject.redirect !== null) return false;
      const mapping = mappings.get(id);
      if (mapping?.state !== 'mapped' || mapping.original !== id) return notProven;
      if (mapping.terminal !== id) return false;
      return subject.type && subject.revision !== null ? true : notProven;
    }
    const pairs = new Map<string, Pair>();
    const add = (subject: string, property: string, target: string) => {
      const pair = { subject, property, target, route: routeOf(subject)! };
      pairs.set(pairKey(pair), pair);
      if (pairs.size > maxPairs) throw new LeafReservationUnavailable();
      return pairKey(pair);
    };
    function directTerm(id: string, type: string): RelationFacetMatch {
      const visible = disclosed(id);
      if (visible !== true) return visible;
      const subject = current.get(id)!;
      if (subject.type !== type) return false;
      return subject.current_release === releaseDigest ? true : notProven;
    }
    const selections = new Map<Predicate, { concept: string; scheme: string; eligible: RelationFacetMatch }[]>();
    for (const clause of clauses) {
      if (!selectedClause(clause)) continue;
      const scheme = clause.concept!.scheme;
      if (
        !release.properties[clause.property]?.targets?.includes('skos:Concept') ||
        !release.properties[schemeProperty]?.targets?.includes('skos:ConceptScheme')
      )
        continue;
      const group = directTerm(scheme, 'skos:ConceptScheme');
      selections.set(
        clause,
        clause.values.map((concept) => ({
          concept,
          scheme,
          eligible: allCurrentMatch([group, directTerm(concept, 'skos:Concept')]),
        })),
      );
    }
    // Use the admitted three-valued plan. For example, a type can settle a saved
    // union while an unrelated date predicate is still unknown.
    const expressions = plans.map(({ plan, clauses }) =>
      ids.map((id) => {
        const visible = disclosed(id);
        if (visible !== true) return () => visible;
        const subject = current.get(id)!;
        const terms: RelationFacetMatch[] = clauses.map((clause) =>
          clause.facet === 'type' ? holdsCurrentType(subject.type!, clause) : notProven,
        );
        const initial = plan.evaluate(terms);
        if (initial !== notProven || subject.current_release !== releaseDigest) return () => initial;
        const pending = clauses.flatMap((clause, ordinal) => {
          if (!selectedClause(clause)) return [];
          const selected = selections.get(clause);
          if (!selected) return [];
          const links = selected.map(({ concept, scheme, eligible }) => {
            if (eligible !== true) return () => ({ membership: eligible, witness: notProven });
            const schemeKey = add(concept, schemeProperty, scheme);
            const factKey = add(id, clause.property, concept);
            return (matches: Map<string, RelationFacetMatch>) => ({
              membership: matches.get(schemeKey) ?? notProven,
              witness: matches.get(factKey) ?? notProven,
            });
          });
          return [{ ordinal, links }];
        });
        return (matches: Map<string, RelationFacetMatch>) => {
          for (const { ordinal, links } of pending) {
            terms[ordinal] = currentConceptStatementsMatch(
              links.map((resolve) => resolve(matches)),
              true,
            );
          }
          return plan.evaluate(terms);
        };
      }),
    );
    const matches = await readPairs(client, work, [...pairs.values()], release, releaseDigest, deps.routeKey);
    const values = expressions[0]!.map((resolve) => resolve(matches));
    const selected = expressions[1]?.map((resolve) => resolve(matches)) ?? values;
    return { values, selected };
  });
}

// The signed-in actor's inverse-membership and grant probes are metadata. Keep
// those keys independent of selected statement keys, as in readCataloguePointEvidence.
// Every other dimension shares a ceiling, including any outstanding reservations.
function leafBudget(ledger: ScopeWork, authority: boolean, other: () => AccessWork): AccessWork {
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

/** A bounded point reader, never a population source. The caller owns the ordered
 * candidate proof and repeats this observation on final use. No verdict is retained. */
export async function evaluateZoneCatalogue(
  deps: Dependencies,
  input: Input,
): Promise<{ values: readonly RelationFacetMatch[]; selected: readonly RelationFacetMatch[]; work: WorkReceipt }> {
  const ledger = new ScopeWork(input.allowance);
  let work: LeafNativeWork;
  const authorization =
    input.actor.kind === 'account'
      ? new LeafNativeWork(
          leafBudget(ledger, true, () => work.usage()),
          input.deadline,
        )
      : undefined;
  work = new LeafNativeWork(
    leafBudget(ledger, false, () => authorization?.usage() ?? EMPTY_ACCESS_WORK),
    input.deadline,
    authorization?.accounting,
  );
  const ids = [...input.ids];
  const distinct = [...new Set(ids)];
  let exhausted = false;
  const result = await work.accounting.capture(() =>
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _operands, dispatch) {
          // A failed statement must always leave room for ROLLBACK. The closing
          // command is prepaid exactly once at BEGIN, in either outcome.
          if (sql === 'COMMIT' || sql === 'ROLLBACK') return dispatch();
          const transaction = sql.startsWith('BEGIN');
          const statements = transaction ? 2 : 1;
          const bytes = Buffer.byteLength(sql) + (transaction ? 8 : 0);
          if (ledger.remaining().remaining.statements < statements || work.remaining('bytes') < bytes) {
            exhausted = true;
            throw new LeafReservationUnavailable();
          }
          ledger.consume({ ...zeroScopeWork(), statements, bytes });
          return transaction
            ? work.accounting.run('Zone source transaction', { ...EMPTY_ACCESS_WORK, points: 3 }, dispatch)
            : dispatch();
        },
      },
      () => evaluate(deps, input, distinct, work, ledger),
    ),
  );
  if (authorization) {
    if (result.state !== 'complete')
      authorization.accounting.fail(result.state === 'failed' ? result.error : result.dependency);
    const { keys, ...shared } = authorization.usage();
    ledger.consume({ ...zeroScopeWork(), identityMetadataRows: keys });
    ledger.leaf({ ...shared, keys: 0 });
  }
  ledger.leaf(result.usage);
  const receipt = ledger.receipt();
  if (result.state !== 'complete') {
    // Access may translate a rejected reservation to a native unavailable error.
    if (
      !exhausted &&
      result.state === 'failed' &&
      !(result.error instanceof LeafReservationUnavailable) &&
      !(result.error instanceof AccessUnavailableError) &&
      !(result.error instanceof FilterError) &&
      result.error instanceof Error
    ) {
      Object.defineProperty(result.error, 'work', { value: receipt, configurable: true });
      throw result.error;
    }
    const unknown = ids.map(() => notProven);
    return { values: unknown, selected: unknown, work: receipt };
  }
  const order = new Map(distinct.map((id, i) => [id, i]));
  const restore = (values: RelationFacetMatch[]) => ids.map((id) => values[order.get(id)!] ?? notProven);
  return { values: restore(result.value.values), selected: restore(result.value.selected), work: receipt };
}
