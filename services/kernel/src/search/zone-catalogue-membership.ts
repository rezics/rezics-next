import { admitFilter, FilterError, parseFilter, type FilterDocument } from '@rezics/filter';
import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { EMPTY_ACCESS_WORK } from '../access/work.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { WorkAllowance, WorkReceipt } from '../library/contract/work-dimensions.ts';
import { prepareReadDecisions, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readRelease, verifiedBaseReleaseBody } from '../semantic/definition-release-read.ts';
import { relatedReadDecisionEligibility } from '../semantic/eligibility.ts';
import { ZoneCataloguePoints } from '../semantic/zone-catalogue-points.ts';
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
const notProven = 'not_proven' as const;
const maxSubjects = 32;
const schemeProperty = 'skos:inScheme';

async function pinnedRelease(client: PoolClient, accounting: ZoneCataloguePoints['accounting'], digest: string) {
  const input = Buffer.byteLength(JSON.stringify([0, digest]));
  let bodyBytes = 0;
  if (!verifiedBaseReleaseBody(digest)) {
    const size = await accounting.run(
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
        bytes: input + Buffer.byteLength(JSON.stringify(rows)),
        emptySeeks: +!rows.length,
      }),
    );
    if (!size[0]) return null;
    bodyBytes = size[0].bytes;
  }
  const cold = !verifiedBaseReleaseBody(digest);
  // A warm read verifies the pinned digest in this snapshot. Only a cold read transfers a body.
  return accounting.run(
    'Zone immutable release',
    { ...EMPTY_ACCESS_WORK, points: 1, rows: 1, bytes: input + 256 + (cold ? bodyBytes : 0), emptySeeks: 1 },
    () => readRelease(client, digest, { composed: false }),
    (release) => ({
      ...EMPTY_ACCESS_WORK,
      points: 1,
      rows: 1,
      bytes: input + Buffer.byteLength(JSON.stringify(!release ? [] : cold ? [{ body: release }] : [{ digest }])),
      emptySeeks: +!release,
    }),
  );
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

async function evaluate(
  deps: Dependencies,
  input: Input,
  ids: string[],
  points: ZoneCataloguePoints,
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
    context: { pool, deadline, time: at, work: points.authorization },
  });
  return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    const release = await pinnedRelease(client, points.accounting, releaseDigest);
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
    const headers = await points.readHeaders(client, keys);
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
    const selfMapping = await points.readSelfMappings(client, originals);
    function disclosed(id: string): RelationFacetMatch {
      if (routeOf(id) === null) return false;
      const subject = current.get(id);
      if (!subject?.active || !allowed[id]) return notProven;
      if (!allowed[id].allowed || subject.visibility !== 'visible' || subject.redirect !== null) return false;
      const self = selfMapping(id);
      if (self !== true) return self;
      return subject.type && subject.revision !== null ? true : notProven;
    }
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
            const schemeKey = points.addPair(concept, schemeProperty, scheme);
            const factKey = points.addPair(id, clause.property, concept);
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
    const matches = await points.readPairs(client, release, releaseDigest, deps.routeKey);
    const values = expressions[0]!.map((resolve) => resolve(matches));
    const selected = expressions[1]?.map((resolve) => resolve(matches)) ?? values;
    return { values, selected };
  });
}

/** A bounded point reader, never a population source. The caller owns the ordered
 * candidate proof and repeats this observation on final use. No verdict is retained. */
export async function evaluateZoneCatalogue(
  deps: Dependencies,
  input: Input,
): Promise<{ values: readonly RelationFacetMatch[]; selected: readonly RelationFacetMatch[]; work: WorkReceipt }> {
  const ledger = new ScopeWork(input.allowance);
  const points = new ZoneCataloguePoints(ledger, input.actor.kind, input.deadline);
  const ids = [...input.ids];
  const distinct = [...new Set(ids)];
  const result = await points.capture(() => evaluate(deps, input, distinct, points));
  const { authorization } = points;
  if (authorization !== points.accounting) {
    if (result.state !== 'complete') authorization.fail(result.state === 'failed' ? result.error : result.dependency);
    const { keys, ...shared } = authorization.usage();
    ledger.consume({ ...zeroScopeWork(), identityMetadataRows: keys });
    ledger.leaf({ ...shared, keys: 0 });
  }
  ledger.leaf(result.usage);
  const receipt = ledger.receipt();
  if (result.state !== 'complete') {
    // Access may translate a rejected reservation to a native unavailable error.
    if (
      result.state === 'failed' &&
      !points.reservationUnavailable(result.error) &&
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
