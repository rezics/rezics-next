import {
  createReleasedRelationDirectionResolver,
  type Release,
  type ReleasedRelationDirectionResolver,
} from '@rezics/definitions';
import type { Source } from '@rezics/definitions/bulk';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { accessRoot } from '../access/derived-access.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readFencesInSnapshot, type SourceFence, type SourceFenceTuple } from '../content/source-fences.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions, type Partition } from '../partition/partition.ts';
import { accessCheck, prepareReadDecisions, type AccessClient } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type {
  CopyWorkIndexedStatement,
  CopyWorkListFact,
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkListPresentationResult,
  CopyWorkSearchEvidencePort,
} from './copy-work-reader-port.ts';
import {
  listWorkPlan,
  prepareListWorkContext,
  listWorkTargets,
  finishListWorkContext,
  type WorkTarget,
} from './list-presentation-work-context.ts';
import { activeRelease } from './definition-release-read.ts';
import { subjectReadEligibility, subjectRevisionEligibility } from './eligibility.ts';
import { fenceKey, sourceTuple } from './fences.ts';
import type { IdentityMapping } from './identity-epoch-contract.ts';
import { readIdentityMappings } from './identity-adapters/identity-epoch-read.ts';
import { isRelationProperty, type FactRow } from './item.ts';
import { indexedStatement } from './search-source.ts';
import { effectiveGlobalSlotFactsBatch } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { readLabels } from './subject.ts';
import readFloors from './public-filter-identity-floors.sql';
import subjectsSQL from './list-presentation-subjects.sql';
import relationsSQL from './list-presentation-relations.sql';
import provenanceSQL from './list-presentation-provenance.sql';

type Dependencies = CopyWorkListPresentationDependencies;
type Header = {
  id: string;
  type: string;
  visibility: string;
  security: string;
  release: string | null;
  revision: number | null;
  source_epoch: number | null;
  source_position: string | null;
  redirect: string | null;
  account: string | null;
};
type Origin = {
  id: string;
  candidate: string;
  source: Source | null;
  author: string | null;
  principal_kind: string | null;
  consent_account: string | null;
  disclosed: boolean | null;
  retracted: boolean;
};
type Selected = { id: string; property: string; fact: FactRow; origin: Origin };
type SubjectObservation = {
  header: Header;
  selected: Selected[];
  basis: unknown[];
  withheld: string[];
  labels?: Record<string, string>;
};
type Account = { id: string; state: string; fenced: boolean; epoch: string };

function unready(): never {
  throw new ProblemError('semantic_not_ready');
}
function* pages<T>(values: T[]) {
  for (let offset = 0; offset < values.length; offset += 100) yield values.slice(offset, offset + 100);
}
function routedIds(ids: readonly string[]) {
  return [...new Set(ids)].filter((id) => routeOf(id) !== null);
}
const json = (value: unknown) =>
  JSON.stringify(value, (_key, entry) => (typeof entry === 'bigint' ? entry.toString() : entry));
const equal = (a: unknown, b: unknown) => json(a) === json(b);
const entries = <T>(map: Map<string, T>) => [...map].sort(([a], [b]) => a.localeCompare(b));

const readOptions = {
  deadlineError: () => new AccessUnavailableError('deadline'),
  mapError(error: unknown) {
    try {
      throwAccessUnavailable(error);
    } catch (mapped) {
      return mapped;
    }
    return error;
  },
  // The primitive exempts settled server errors; other native failures leave reuse uncertain.
  isUncertainSettledQueryError: () => true,
};

/** Bind all covered logical homes on one physical snapshot, released before any foreign preparation. */
async function snapshot<T>(
  deps: Dependencies,
  homes: number[],
  work: (client: AccessClient, partitions: ReadonlyMap<number, Partition>) => Promise<T>,
) {
  return withBoundedReadOnlyTransaction(
    deps.pool,
    deps.deadline,
    async (client) => {
      const partitions = new Map((await readPartitions(client, homes)).map((row) => [row.partitionNo, row]));
      if (homes.some((home) => partitions.get(home)?.writeState !== 'active')) unready();
      const value = await work(client, partitions);
      requireAccessDeadline(deps.deadline);
      return value;
    },
    readOptions,
  );
}

async function observeSubjects(
  deps: Dependencies,
  ids: readonly string[],
  release: Release,
  facts: boolean,
  evidence: CopyWorkSearchEvidencePort,
  labels = false,
  workContext = false,
  directionResolver?: ReleasedRelationDirectionResolver,
) {
  const results = new Map<string, SubjectObservation | null>();
  for (const list of pages(routedIds(ids))) {
    const routes = list.map((id) => routeOf(id)!);
    const homes = routes.map(partitionOf);
    const context = { pool: deps.pool, deadline: deps.deadline };
    // A derived point adapter can impose additional resource policy.
    const decisions =
      deps.access?.prepareReadDecisions && accessRoot(deps.access) === deps.access
        ? await prepareReadDecisions(deps.access, { actor: deps.actor, actions: new Set(['subject:read']), context })
        : undefined;
    const floors = decisions
      ? await withBoundedReadConnection(
          deps.pool,
          deps.deadline,
          async (client) => {
            const rows = await nativeSourceQuery(client, readFloors, { routes, ids: list });
            return new Map(rows.filter((row) => row.visible).map((row) => [row.id, row.revision]));
          },
          readOptions,
        )
      : undefined;
    // Prepare actual Access evidence with no source checkout. Never retain a verdict across reads.
    const checks = new Map<string, Awaited<ReturnType<typeof accessCheck>>>();
    if (!decisions)
      for (const id of list) {
        const route = routeOf(id)!;
        checks.set(
          id,
          await accessCheck(
            deps.access,
            deps.actor,
            'subject:read',
            {
              route,
              id,
              eligibility: subjectReadEligibility({ route, id }),
            },
            context,
          ),
        );
      }
    const observed = await snapshot(deps, homes, async (client, partitions) => {
      const rows = (await client.query<Header>(subjectsSQL.sql, [routes, list])).rows;
      const revisions = new Map(
        rows.filter((row) => row.visibility === 'visible').map((row) => [row.id, row.security]),
      );
      const allowed =
        decisions && floors && revisions.size
          ? await decisions.decide(client, {
              action: 'subject:read',
              resourceType: 'semantic.subject',
              ids: [...revisions.keys()],
              eligibility: subjectRevisionEligibility(floors, revisions),
            })
          : undefined;
      const found = new Map(rows.map((row) => [row.id, row]));
      const visible = new Map<string, SubjectObservation>();
      for (const id of list) {
        const row = found.get(id);
        if (facts && !row) unready();
        if (row?.visibility !== 'visible' || !(allowed ? allowed[id]?.allowed : await checks.get(id)!(client)))
          continue;
        if (row.revision === null || row.release === null) unready();
        visible.set(id, { header: row, selected: [], basis: [], withheld: [] });
      }
      if (labels && visible.size) {
        const values = await readLabels(client, [...visible.keys()]);
        for (const [id, value] of visible) value.labels = values.get(id) ?? {};
      }
      if (!facts) return visible;
      const requested = [...visible.values()].flatMap(({ header }) => {
        if (header.redirect) return [];
        const type = release.types[header.type];
        if (!type) unready();
        const plan = workContext ? listWorkPlan(release, header.type, evidence, directionResolver) : undefined;
        return [
          ...new Set([
            ...(type.listPresentation?.keyFacts ?? []),
            ...(plan ? [...plan.creators, ...plan.relations, ...plan.dates] : []),
          ]),
        ].map((property) => ({
          route: routeOf(header.id)!,
          id: header.id,
          property,
        }));
      });
      const relations = requested.filter(({ property }) => isRelationProperty(release, property));
      const locators = relations.length
        ? (
            await client.query<{
              id: string;
              property: string;
              slot: string;
              candidate: string;
              order_key: string;
              source_revision: number;
              source_security_revision: string;
            }>(relationsSQL.sql, [json(relations), workContext ? 4 : 3])
          ).rows
        : [];
      if (relations.length) {
        const relationHomes = [...new Set(relations.map(({ route }) => partitionOf(route)))];
        const checkpoints = await client.query<{ partition_no: number; epoch: number; position: string }>(
          'SELECT partition_no, epoch, position::text FROM core.consumer_checkpoint WHERE partition_no=ANY($1::integer[]) AND consumer=$2',
          [relationHomes, 'semantic_links'],
        );
        const byHome = new Map(checkpoints.rows.map((row) => [row.partition_no, row]));
        // An empty projected range must also be covered by this specific home.
        for (const { id, route } of relations) {
          const home = partitionOf(route);
          const epoch = partitions.get(home)!.epoch;
          const checkpoint = byHome.get(home);
          const header = visible.get(id)!.header;
          if (
            !checkpoint ||
            checkpoint.epoch !== epoch ||
            header.source_epoch === null ||
            header.source_position === null ||
            header.source_epoch !== epoch ||
            BigInt(checkpoint.position) < BigInt(header.source_position)
          )
            unready();
        }
        for (const locator of locators) {
          const header = visible.get(locator.id)!.header;
          // The projection writes deltas. Once the checkpoint covers the Subject revision,
          // an unchanged link can retain its older revision. Read the current slot below.
          if (
            header.revision === null ||
            locator.source_revision > header.revision ||
            locator.source_security_revision !== header.security
          )
            unready();
        }
      }
      // Four candidate locators per category prove at most three disclosed entries plus lookahead.
      // Generic facts retain their independent three-per-property prefix.
      const workCandidates = new Set<string>();
      if (workContext)
        for (const [id, observation] of visible) {
          const plan = listWorkPlan(release, observation.header.type, evidence, directionResolver);
          if (!plan) continue;
          for (const group of ['creators', 'relations'] as const)
            for (const row of locators.filter((row) => row.id === id && plan[group].includes(row.property)).slice(0, 4))
              workCandidates.add(`${id}/${row.candidate}`);
        }
      const groups = requested.map((request) => {
        const observation = visible.get(request.id)!;
        const relation = isRelationProperty(release, request.property);
        const allLocators = locators.filter((row) => row.id === request.id && row.property === request.property);
        const generic = release.types[observation.header.type]!.listPresentation?.keyFacts.includes(request.property);
        const chosenLocators = allLocators.filter(
          (row, index) => (generic && index < 3) || workCandidates.has(`${request.id}/${row.candidate}`),
        );
        const slots = relation ? [...new Set(chosenLocators.map((row) => row.slot))] : [undefined];
        return { request, observation, relation, allLocators, chosenLocators, slots };
      });
      const addresses = groups.flatMap(({ request, slots }) =>
        slots.map((slot) => ({ subject: request.id, property: request.property, ...(slot === undefined ? {} : { slot }) })),
      );
      const views = addresses.length ? await effectiveGlobalSlotFactsBatch(client, addresses) : [];
      const selected: { id: string; property: string; fact: FactRow }[] = [];
      let index = 0;
      for (const { request, observation, relation, allLocators, chosenLocators, slots } of groups) {
        observation.basis.push({ property: request.property, locators: relation ? allLocators : [] });
        for (const slot of slots) {
          const view = views[index++]!;
          observation.basis.push(view);
          if (workContext) {
            const basis = view.basis;
            const count = (Array.isArray(basis) ? basis : (basis?.selection ?? [])).filter(
              (entry) => entry.rank !== 'deprecated',
            ).length;
            if (
              count >
                view.facts.filter((fact) =>
                  ['normal', 'preferred'].includes((fact.body as { rank?: string }).rank ?? ''),
                ).length ||
              (relation &&
                chosenLocators
                  .filter((row) => row.slot === slot)
                  .some((row) => !view.facts.some((fact) => fact.statement_id === row.candidate)))
            )
              observation.withheld.push(request.property);
          }
          for (const fact of view.facts) {
            if (relation && !chosenLocators.some((row) => row.candidate === fact.statement_id)) continue;
            selected.push({ id: request.id, property: request.property, fact });
          }
        }
      }
      for (let offset = 0; offset < selected.length; offset += 256) {
        const page = selected.slice(offset, offset + 256);
        const origins = (
          await client.query<Origin>(provenanceSQL.sql, [
            json(
              page.map(({ id, fact }) => ({
                route: routeOf(id)!,
                id,
                candidate: fact.statement_id,
                revision: fact.fact_revision,
              })),
            ),
          ])
        ).rows;
        const byKey = new Map(origins.map((row) => [`${row.id}/${row.candidate}`, row]));
        for (const entry of page) {
          const origin = byKey.get(`${entry.id}/${entry.fact.statement_id}`);
          if (!origin || origin.principal_kind === null) unready();
          visible.get(entry.id)!.selected.push({ ...entry, origin });
        }
      }
      return visible;
    });
    for (const id of list) results.set(id, observed.get(id) ?? null);
  }
  return results;
}

async function accounts(deps: Dependencies, ids: readonly string[]) {
  const results = new Map<string, Account>();
  for (const group of pages(routedIds(ids))) {
    const routes = group.map((id) => routeOf(id)!);
    const rows = await snapshot(
      deps,
      routes.map(partitionOf),
      async (client) =>
        (
          await client.query<Account>(
            `SELECT a.account_id::text AS id, a.state, a.authn_fenced AS fenced, a.minimum_authn_epoch::text AS epoch
       FROM unnest($1::integer[], $2::uuid[]) wanted(route,id)
       JOIN LATERAL (SELECT account_id,state,authn_fenced,minimum_authn_epoch FROM access.account
         WHERE route=wanted.route AND account_id=wanted.id LIMIT 1) a ON true ORDER BY a.account_id`,
            [routes, group],
          )
        ).rows,
    );
    for (const row of rows) results.set(row.id, row);
  }
  return results;
}

async function tuples(deps: Dependencies, values: readonly SourceFenceTuple[]) {
  const unique = new Map(values.map((value) => [fenceKey(value), value]));
  const results = new Map<string, SourceFence>();
  for (const page of pages([...unique.values()])) {
    const homes = page.map((tuple) => partitionOf(tuple.route));
    const rows = await snapshot(deps, homes, (client) => readFencesInSnapshot(client, page));
    for (const row of rows) results.set(fenceKey(row), row);
  }
  if (results.size !== new Set(values.map(fenceKey)).size) unready();
  return results;
}

function tupleFor(deps: Dependencies, source: Source | null): SourceFenceTuple | null {
  if (!source || !('field_group' in source)) return null;
  if (source.field_group !== 'facts') unready();
  try {
    return sourceTuple(deps.routeKey, source);
  } catch {
    return unready();
  }
}

/** Reject a lossy numeric projection before using the existing Search Fact formatter. */
function representable(fact: FactRow, release: Release): CopyWorkIndexedStatement | null {
  const body = fact.body as { rank?: string; value?: { type: string; content?: unknown } };
  if (!['normal', 'preferred'].includes(body.rank ?? '') || body.value?.type !== 'value') return null;
  const property = fact.property!;
  if (release.properties[property]?.datatype === 'quantity') {
    const content = body.value.content as { amount?: unknown; unit?: unknown } | null;
    if (!content || typeof content.amount !== 'string' || typeof content.unit !== 'string') return null;
    const amount = Number(content.amount);
    if (!Number.isFinite(amount) || (Number.isInteger(amount) && !Number.isSafeInteger(amount))) return null;
    // Decimal round-trip: accepting +1.00 is exact; accepting a rounded 16-digit fraction is not.
    const normalize = (input: string) => {
      const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(input);
      if (!match) return null;
      let digits = (match[2]! + (match[3] ?? '')).replace(/^0+/, '');
      if (!digits) return '0';
      let exponent = Number(match[4] ?? 0) - (match[3]?.length ?? 0);
      while (digits.endsWith('0')) {
        digits = digits.slice(0, -1);
        exponent++;
      }
      return `${match[1] === '-' ? '-' : ''}${digits}e${exponent}`;
    };
    if (normalize(content.amount) === null || normalize(content.amount) !== normalize(String(amount))) return null;
  }
  return indexedStatement(
    {
      subject_id: '',
      property,
      rank: body.rank as 'normal' | 'preferred',
      body: fact.body,
      release: fact.fact_release!,
      ordinal: 0,
    },
    release,
  );
}

/** One current original-keyed public batch. No Source snapshot, index document or permission verdict is authority. */
export async function readNativeListPresentationFacts(
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
): Promise<CopyWorkListPresentationResult> {
  if (!Array.isArray(originals) || originals.length > 100 || originals.some((id) => typeof id !== 'string'))
    throw new RangeError('List presentation accepts at most 100 raw original IDs');
  if (!Number.isFinite(deps.deadline) || !(deps.routeKey instanceof Uint8Array) || deps.routeKey.length !== 32)
    throw new TypeError('List presentation requires the trusted route key and finite request deadline');
  const { languages } = evidence.validateHitOptions(options);
  const input = [...new Set(originals)];
  const result: CopyWorkListPresentationResult = new Map(input.map((id) => [id, null]));
  requireAccessDeadline(deps.deadline);
  if (!input.length) return result;
  return withRequestDeadline(deps.deadline, () =>
    withPublicStatementReader(async () => {
      try {
        const valid = input.filter((id) => routeOf(id) !== null);
        if (!valid.length) return result;
        const active = await snapshot(deps, [0], (client) => activeRelease(client));
        if (!active) unready();
        const directionResolver = createReleasedRelationDirectionResolver(active.release, active.digest);
        const sources = await observeSubjects(deps, valid, active.release, false, evidence);
        const admitted = valid.filter((id) => sources.get(id) !== null);
        const mapSubjects = (ids: readonly string[]) =>
          readIdentityMappings(deps.pool, ids, { coLocatedHomes: deps.coLocatedHomes === true });
        const mapping = await mapSubjects(admitted);
        if (mapping.some((value) => value.state === 'pending' || value.state === 'unavailable')) unready();
        const terminals = [...new Set(mapping.flatMap((value) => (value.state === 'mapped' ? [value.terminal] : [])))];
        const subjects = await observeSubjects(
          deps,
          terminals,
          active.release,
          true,
          evidence,
          false,
          options.workContext === true,
          directionResolver,
        );
        const allSelected = [...subjects.values()].flatMap((value) => value?.selected ?? []);
        const sourceTuples = allSelected.flatMap(({ origin }) => {
          const tuple = tupleFor(deps, origin.source);
          return tuple ? [tuple] : [];
        });
        const fences = await tuples(deps, sourceTuples);
        const accountIds = [
          ...new Set([
            ...[...sources.values(), ...subjects.values()].flatMap((value) =>
              value?.header.account ? [value.header.account] : [],
            ),
            ...allSelected.flatMap(({ origin }) =>
              [origin.author, origin.consent_account].filter((id): id is string => id !== null),
            ),
          ]),
        ];
        let authorStates = await accounts(deps, accountIds);
        if (accountIds.some((id) => !authorStates.has(id))) unready();
        const liveAccount = (id: string | null) => id === null || authorStates.get(id)?.state !== 'deleted';
        const workDrafts = new Map<string, ReturnType<typeof prepareListWorkContext>>();
        const projected = new Map(
          [...subjects].flatMap(([id, subject]) => {
            if (!subject) return [];
            const allowed: FactRow[] = [];
            const withheld = new Set(subject.withheld);
            const statements = subject.selected.flatMap(({ fact, origin }) => {
              if (
                origin.retracted ||
                (origin.consent_account && (!origin.disclosed || !liveAccount(origin.consent_account)))
              ) {
                withheld.add(fact.property!);
                return [];
              }
              const tuple = tupleFor(deps, origin.source);
              if (tuple && fences.get(fenceKey(tuple))?.takenDown) {
                withheld.add(fact.property!);
                return [];
              }
              allowed.push(fact);
              const value = representable(fact, active.release);
              return value ? [value] : [];
            });
            if (options.workContext)
              workDrafts.set(
                id,
                prepareListWorkContext(
                  id,
                  subject.header.type,
                  active.release,
                  allowed,
                  withheld,
                  evidence,
                  languages,
                  directionResolver,
                ),
              );
            return [
              [
                id,
                evidence.pendingFacts(
                  { statements },
                  active.release.types[subject.header.type]!.listPresentation?.keyFacts ?? [],
                ),
              ] as const,
            ];
          }),
        );
        // Generic facts retain their independent availability. Work-only pending identities are explicit below.
        const genericItemIds = new Set(
          [...projected.values()].flatMap((properties) =>
            [...properties.values()].flatMap((values) =>
              values.flatMap((value) => (value.kind === 'item' ? [value.id] : [])),
            ),
          ),
        );
        const itemIds = [...new Set([...[...workDrafts.values()].flatMap(listWorkTargets), ...genericItemIds])];
        const itemMapping: IdentityMapping[] = [];
        for (let offset = 0; offset < itemIds.length; offset += 100)
          itemMapping.push(...(await mapSubjects(itemIds.slice(offset, offset + 100))));
        if (
          itemMapping.some(
            (value, index) =>
              genericItemIds.has(itemIds[index]!) && (value.state === 'pending' || value.state === 'unavailable'),
          )
        )
          unready();
        const relatedIds = [
          ...new Set([
            ...itemIds,
            ...itemMapping.flatMap((value) => (value.state === 'mapped' ? [value.terminal] : [])),
          ]),
        ];
        const related = await observeSubjects(deps, relatedIds, active.release, false, evidence, true);
        const relatedAccounts = [
          ...new Set([...related.values()].flatMap((value) => (value?.header.account ? [value.header.account] : []))),
        ].filter((id) => !accountIds.includes(id));
        accountIds.push(...relatedAccounts);
        authorStates = new Map([...authorStates, ...(await accounts(deps, relatedAccounts))]);
        if (accountIds.some((id) => !authorStates.has(id))) unready();

        // Double collection of the complete finite dependency set proves a common current cut.
        if (!equal(mapping, await mapSubjects(admitted))) unready();
        if (!equal([...sources], [...(await observeSubjects(deps, valid, active.release, false, evidence))])) unready();
        if (
          !equal(
            [...subjects],
            [
              ...(await observeSubjects(
                deps,
                terminals,
                active.release,
                true,
                evidence,
                false,
                options.workContext === true,
                directionResolver,
              )),
            ],
          )
        )
          unready();
        const finalItemMapping: IdentityMapping[] = [];
        for (let offset = 0; offset < itemIds.length; offset += 100)
          finalItemMapping.push(...(await mapSubjects(itemIds.slice(offset, offset + 100))));
        if (
          !equal(itemMapping, finalItemMapping) ||
          !equal([...related], [...(await observeSubjects(deps, relatedIds, active.release, false, evidence, true))])
        )
          unready();
        if (
          !equal(entries(authorStates), entries(await accounts(deps, accountIds))) ||
          !equal([...fences], [...(await tuples(deps, sourceTuples))])
        )
          unready();
        const finalActive = await snapshot(deps, [0], (client) => activeRelease(client));
        if (finalActive?.digest !== active.digest) unready();
        const workTargets = new Map<string, WorkTarget | null>();
        for (const [index, id] of itemIds.entries()) {
          const identity = itemMapping[index];
          if (identity?.state === 'pending' || identity?.state === 'unavailable') {
            workTargets.set(id, { state: 'unavailable' });
            continue;
          }
          const original = related.get(id);
          const terminal = identity?.state === 'mapped' ? related.get(identity.terminal) : null;
          if (
            !original ||
            !terminal ||
            !liveAccount(original.header.account) ||
            !liveAccount(terminal.header.account)
          ) {
            workTargets.set(id, null);
            continue;
          }
          if (
            identity?.state !== 'mapped' ||
            original.header.redirect !== (id === identity.terminal ? null : identity.terminal) ||
            terminal.header.redirect
          )
            unready();
          workTargets.set(id, { id: identity.terminal, type: terminal.header.type, labels: terminal.labels ?? {} });
        }
        for (const [index, original] of admitted.entries()) {
          const identity = mapping[index]!;
          if (identity.state !== 'mapped') continue;
          const source = sources.get(original),
            subject = subjects.get(identity.terminal);
          if (!source || !subject || !liveAccount(source.header.account) || !liveAccount(subject.header.account))
            continue;
          if (
            source.header.redirect !== (original === identity.terminal ? null : identity.terminal) ||
            subject.header.redirect
          )
            unready();
          const facts: Record<string, CopyWorkListFact[]> = {};
          for (const [property, values] of projected.get(identity.terminal)!) {
            const disclosed = values.flatMap((value): CopyWorkListFact[] => {
              if (value.kind !== 'item') return [value];
              const identity = itemMapping[itemIds.indexOf(value.id)];
              const original = related.get(value.id);
              const terminal = identity?.state === 'mapped' ? related.get(identity.terminal) : null;
              if (
                !original ||
                !terminal ||
                !liveAccount(original.header.account) ||
                !liveAccount(terminal.header.account)
              )
                return [];
              if (
                original.header.redirect !==
                  (identity!.state === 'mapped' && identity!.terminal !== value.id ? identity!.terminal : null) ||
                terminal.header.redirect
              )
                unready();
              return [
                {
                  kind: 'item',
                  id: identity!.state === 'mapped' ? identity!.terminal : value.id,
                  labels: evidence.chooseTexts(
                    Object.entries(terminal.labels ?? {}).map(([language, value]) => ({ language, value })),
                    languages,
                    undefined,
                  ),
                },
              ];
            });
            if (disclosed.length) facts[property] = disclosed;
          }
          const workContext = finishListWorkContext(
            identity.terminal,
            workDrafts.get(identity.terminal),
            workTargets,
            active.release,
            evidence,
            languages,
          );
          result.set(original, { id: identity.terminal, facts, ...(workContext ? { workContext } : {}) });
        }
        requireAccessDeadline(deps.deadline);
        return result;
      } catch (error) {
        throwAccessUnavailable(error);
        throw error;
      }
    }),
  );
}

export { readListPresentationFacts } from './copy-work-application.ts';
