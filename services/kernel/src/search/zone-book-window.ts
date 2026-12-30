import { createHash } from 'node:crypto';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { withBoundedIndependentReads, withBoundedReadOnlyTransaction, withQueryAccounting } from '../database/pool.ts';
import { taggedDataBytes } from '../database/statement-bytes.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { observeListIdentityMappingsInSnapshot } from '../semantic/identity-adapters/identity-epoch-read.ts';
import {
  beginTerminalBookPopulation,
  beginTerminalEditionPopulation,
} from '../semantic/public-filter-terminal-population.ts';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import { admitCanonicalKeyset } from './canonical-keyset-admit.ts';
import { subjectConsumer } from './consumer-name.ts';
import { compileFilter } from './filter.ts';
import {
  hasSubjectNameOrder,
  readCalendarPhysicalIndexUuid,
  readDiscoveryPhysicalIdentity,
  readSubjectSortAllocation,
  subjectAlias,
  subjectGenerations,
  subjectIndexName,
} from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { publicFilterCaptureDependencies } from './public-filter-capture-dependencies.ts';
import { searchSubjectHits } from './query.ts';
import { CALENDAR_INDEX_FORMAT } from './release-search-calendar.ts';
import { validateRequestSourceAnchors } from './request-source-snapshot.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from './scope-execution.ts';
import { compareScopeOrderedTuple, validateScopeOrderedHit, type ScopeNameSortTuple } from './scope-ordered.ts';
import { ScopeWork, zeroScopeWork } from './scope-work.ts';
import type { BoundScopeRuntime } from './service-scope.ts';
import { readSingleTypePublication } from './type-collection-rank.ts';

type Window = Readonly<{
  rows: readonly Readonly<{ id: string; key: ScopeNameSortTuple }>[];
  /** Private, independently anchored successor. The Zone must authorize it before issuing Next. */
  lookahead?: string;
  basis: string;
  confirm(allowance: WorkAllowance): Promise<WorkReceipt>;
}>;
export type CompleteBookWindow = (Window & { work: WorkReceipt }) | { work: WorkReceipt };

function unavailable(): never {
  throw new SearchOperationError('semantic_not_ready');
}

// Each original can occupy a separate home. Charge an original cut, privacy
// head and Subject point per key, two changed-home probes, then one cut, owner,
// head, log, command, event, Subject and writer for the single eligible home.
function populationPoints(keys: number) {
  return keys * 3 + 2 + 8;
}

// START and FINAL each admit a single population observation and one three-read
// transaction, including BEGIN and COMMIT. No connection survives either phase.
function phase(allowance: WorkAllowance, engine: OpenSearch, deadline: number) {
  const work = new ScopeWork({
    ...allowance,
    remaining: { ...allowance.remaining, statements: Math.min(6, allowance.remaining.statements) },
  });
  const charge = (cost: Partial<WorkDimensions>) => work.consume({ ...zeroScopeWork(), ...cost });
  const search: OpenSearch = {
    ...engine,
    request<T>(...args: Parameters<OpenSearch['request']>) {
      requireAccessDeadline(deadline);
      const [method, path, body, options] = args;
      charge({ nativePoints: 1, bytes: Buffer.byteLength(path) + taggedDataBytes(options?.query, 'value') });
      return engine.request<T>(method, path, body, {
        ...options,
        work: { deadline, bytes: work.remaining().remaining.bytes, settle: (bytes) => charge({ bytes }) },
      });
    },
  };
  async function run<T>(read: () => Promise<T>) {
    try {
      requireAccessDeadline(deadline);
      const result = await withRequestDeadline(deadline, () =>
        withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            async query(sql, operands, dispatch) {
              if (/^\s*ROLLBACK\b/i.test(sql)) return dispatch();
              requireAccessDeadline(deadline);
              charge({
                statements: 1,
                nativePoints: 1,
                bytes: Buffer.byteLength(sql) + taggedDataBytes(operands, 'value'),
              });
              const reply = await dispatch();
              if (reply && typeof reply === 'object' && 'rows' in reply && Array.isArray(reply.rows))
                charge({ nativeRows: reply.rows.length, bytes: taggedDataBytes(reply.rows, 'value') });
              return reply;
            },
          },
          read,
        ),
      );
      requireAccessDeadline(deadline);
      return result;
    } catch (cause) {
      const error = cause instanceof SearchOperationError ? cause : new SearchOperationError('index_not_ready');
      if (error !== cause && cause instanceof Error) Object.defineProperty(error, 'cause', { value: cause });
      throw Object.assign(error, { work: work.receipt() });
    }
  }
  return { search, charge, run, receipt: () => work.receipt() };
}

/** A complete public Book population, or the next NAME range of an Edition type
 * covered by the saved union. The actual engine order must match the publication. */
export async function readZoneBookWindow(
  runtime: BoundScopeRuntime,
  options: LeafOptions,
  releaseDigest: string,
  pageSize: number,
  allowance: WorkAllowance,
  type: 'schema:Book' | 'bf:Instance' = 'schema:Book',
  after: ScopeNameSortTuple | null = null,
): Promise<CompleteBookWindow> {
  const { pool, client, prefix, source } = runtime;
  const { deadline } = options;
  const start = phase(allowance, client, deadline);
  const editions = type === 'bf:Instance';
  const anchors = source.readBookAnchorsOnSnapshot?.bind(source);
  if (
    (type !== 'schema:Book' && type !== 'bf:Instance') ||
    (after && !editions) ||
    !runtime.publicFilters ||
    !anchors ||
    !options.actor ||
    options.routeKey.length < 32 ||
    !Number.isFinite(deadline) ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100 ||
    !/^sha256:[0-9a-f]{64}$/.test(releaseDigest)
  )
    return { work: start.receipt() };

  // Works must exhaust the type before applying a predicate. Editions seek the
  // same ordered range at START and FINAL. Each phase proves P + 1 rank keys
  // and anchors. The engine supplies P display tuples and, when affordable,
  // a second observation of the rank's independently authorized lookahead.
  const keys = allowance.remaining.candidateKeys;
  const proofLimit = Math.min(32, editions ? pageSize : 2 * pageSize, Math.floor(keys / 5));
  if (proofLimit < 1) return { work: start.receipt() };
  // Outside the configured TypeList bounds a smaller, exhausted set may still fit.
  const canWitnessNext = editions && pageSize + 1 <= 32 && keys >= 5 * pageSize + 4;
  const result = await start.run(async (): Promise<Window | undefined> => {
    if (!runtime.publicFilters?.().publication) return;
    const { active } = await subjectGenerations(start.search, prefix);
    if (active === null) return unavailable();
    const target = subjectIndexName(prefix, active);
    const consumer = subjectConsumer(prefix, active);
    const incarnation = await readCalendarPhysicalIndexUuid(start.search, target);
    const beginPopulation = type === 'schema:Book' ? beginTerminalBookPopulation : beginTerminalEditionPopulation;
    const filter = compileFilter({ type: { in: [type] } }, { prefix: 'f', relationOverflow: true });

    const snapshot = (meter: ReturnType<typeof phase>) =>
      withBoundedReadOnlyTransaction(pool, deadline, async (db) => {
        const rank = await readSingleTypePublication(
          db,
          target,
          incarnation,
          consumer,
          type,
          proofLimit,
          editions ? after : undefined,
        );
        if (!rank) return;
        meter.charge({ candidateKeys: rank.examined });
        if (!rank.hits || (!rank.exhausted && !canWitnessNext) || rank.cut.release !== releaseDigest) return;
        const published = new Map(rank.hits.map((hit) => [hit.id, hit]));
        if (published.size !== rank.hits.length) return unavailable();
        // Stable input only for native evidence, never used as the output order.
        const ids = [...published.keys()].sort();
        meter.charge({ candidateKeys: ids.length, nativePoints: ids.length * 2 });
        const pages = await anchors(db, ids, deadline, rank.positions, type);
        if (pages.size !== rank.positions.size) return unavailable();
        for (const [partition, { epoch, position }] of rank.positions) {
          const page = pages.get(partition);
          if (!page || page.epoch !== epoch || page.position !== position) return unavailable();
          const wanted = ids.filter((id) => published.get(id)!.partition === partition);
          const current = validateRequestSourceAnchors(page, partition, wanted);
          for (const id of wanted) {
            const subject = current.get(id);
            if (
              !subject ||
              subject.type !== type ||
              subject.visibility !== 'visible' ||
              subject.redirect !== null ||
              subject.securityRevision !== published.get(id)!.securityRevision
            )
              return unavailable();
          }
        }
        const identity = await observeListIdentityMappingsInSnapshot(db, ids, (evidence) => {
          const { sourceOwners, sourceRows, controlOwners, pendingRows, currentRows } = evidence;
          meter.charge({
            identityMetadataRows:
              sourceOwners.length + sourceRows.length + controlOwners.length + pendingRows.length + currentRows.length,
          });
        });
        const hits = ids.map((id) => published.get(id)!);
        const admission = admitCanonicalKeyset(hits, identity.mappings);
        if (
          admission.status !== 'ready' ||
          admission.accepted.size !== ids.length ||
          hits.some((hit) => admission.keys.get(hit.id)?.original !== hit.id || admission.canonicalId(hit) !== hit.id)
        )
          return unavailable();
        const evidence = hits.map(({ id, sort, securityRevision }) => [id, sort[1], securityRevision]);
        const basis = createHash('sha256')
          .update(JSON.stringify([rank.cut, identity.basis, evidence]))
          .digest('hex');
        // Only the immutable publication coordinates span ranges. The exact
        // identities and keys are fresh, request-local evidence on every visit.
        const publication = createHash('sha256').update(JSON.stringify(rank.cut)).digest('hex');
        return { basis, publication, published, ids, ordered: rank.hits };
      });

    const opening = await withBoundedIndependentReads(pool, deadline, async () => {
      const cut = await snapshot(start);
      if (!cut) return;
      start.charge({ identityMetadataRows: 64, nativePoints: populationPoints(cut.ids.length) });
      const finish = await beginPopulation(
        pool,
        {
          target,
          incarnation,
          digest: releaseDigest,
          routeDigest: createHash('sha256').update(options.routeKey).digest('hex'),
          dependencies: [
            ...publicFilterCaptureDependencies({ sort: 'name', text: undefined }, filter.leaves),
            { kind: 'field', field: 'id' },
            { kind: 'field', field: 'name_sort' },
            { kind: 'field', field: 'labels' },
          ],
          purpose: 'search',
          deadline,
        },
        cut.ids,
      );
      if (!finish) return unavailable();
      return { ...cut, finish };
    });
    if (!opening) return;
    if (!(await hasSubjectNameOrder(start.search, prefix, active))) return;
    // Check the full sort admission on the same UUID as the ranked publication.
    if ((await readSubjectSortAllocation(start.search, prefix, active)) !== incarnation) return unavailable();
    const lookahead = editions ? opening.ordered[pageSize]?.id : undefined;
    const size = lookahead ? Math.min(pageSize + 1, keys - 4 * opening.ids.length) : proofLimit + 1;
    // The first visitor may reach Books before any text search installs the hit template.
    // Share the service's installation state and charge cold installation to this slot.
    const response = await runtime.runIndexRequest(start.search, () =>
      searchSubjectHits(start.search, prefix, {
        generation: active,
        sort: 'name',
        size,
        ...(after ? { after } : {}),
        filter: filter.query,
      }),
    );
    const { hits } = response;
    start.charge({ candidateKeys: hits.length, nativeRows: hits.length });
    if (response.generation !== active || hits.length !== Math.min(size, opening.published.size)) return unavailable();
    const rows = hits.map((hit, index) => {
      const expected = opening.published.get(hit.id);
      validateScopeOrderedHit('name', hit, target);
      const name = hit.sort[0];
      if (
        !expected ||
        (editions && opening.ordered[index]?.id !== hit.id) ||
        (name !== null && typeof name !== 'string') ||
        expected.partition !== hit.partition ||
        expected.securityRevision !== hit.securityRevision ||
        expected.sort[1] !== name ||
        (index > 0 && compareScopeOrderedTuple('name', hits[index - 1]!.sort, hit.sort) >= 0)
      )
        return unavailable();
      return Object.freeze({ id: hit.id, key: Object.freeze([name, hit.id] as const) });
    });
    let closed = false;
    return {
      rows: Object.freeze(lookahead ? rows.slice(0, pageSize) : rows),
      ...(lookahead ? { lookahead } : {}),
      basis: editions ? opening.publication : opening.basis,
      async confirm(remaining) {
        const final = phase(remaining, client, deadline);
        await final.run(async () => {
          if (closed || allowance.reservationId !== remaining.reservationId) return unavailable();
          closed = true;
          const physical = await readDiscoveryPhysicalIdentity(final.search, target, subjectAlias(prefix));
          if (physical?.uuid !== incarnation || physical.calendarFormat !== CALENDAR_INDEX_FORMAT) return unavailable();
          await withBoundedIndependentReads(pool, deadline, async () => {
            const current = await snapshot(final);
            if (current?.basis !== opening.basis) return unavailable();
            final.charge({ identityMetadataRows: 64, nativePoints: populationPoints(opening.ids.length) });
            if (!(await opening.finish(opening.ids))) return unavailable();
          });
        });
        return final.receipt();
      },
    };
  });
  return result ? { ...result, work: start.receipt() } : { work: start.receipt() };
}
