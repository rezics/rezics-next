import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { createCatalogueDelivery } from './catalogue-delivery.ts';
import { nextCatalogueHome, settleCatalogueWithdrawal } from './catalogue-receiver.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { activeRelease } from '../semantic/definitions.ts';
import type { SubjectSourceKeyTraversal as SubjectSourceKeyPages } from '../semantic/subject-source-key-pages.ts';
import type {
  BookViewSettlement,
  PublicFilterConsumerJob,
  PublicFilterConsumerUnavailable,
} from './public-filter-consumer-contract.ts';
import type { GenerationPublicationJob } from './generation-publication.ts';
import type { DefaultPublicFilterRuntime, DiscoveryPopulation } from './public-runtime.ts';
import { releaseStockBookRankPits, stepRetainedObservationErasure } from './public-filter-custody.ts';
import type { OpenSearch } from './opensearch.ts';
import { INDEX_UUID_QUERY, SearchUnavailableError } from './opensearch.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { createSubjectIndex, subjectIndexName, subjectGenerations } from './indices.ts';
import type { SubjectListingSource, SubjectSource } from './source.ts';
import {
  claimDuePublicClose,
  createPublicPreparationStore,
  readPublicClose,
  readExpiredPreparedRepair,
  retireScrubbedBookRankWindow,
  PUBLIC_PREPARATION_BUDGET_MS,
  type PopulationFrontier,
  type PreparationLocator,
  type PreparationRecord,
} from './public-preparation-store.ts';

export type PublicPreparation = ReturnType<typeof createPublicPreparation>;
export type PublicPreparationOptions = {
  pool: Pool;
  search: OpenSearch;
  prefix: string;
  primaryShards?: number;
  maintainCatalogue?: true;
  source: SubjectSource & SubjectSourceKeyPages;
  listing: SubjectListingSource;
  runtime: DefaultPublicFilterRuntime;
};

const publicationTurnsPerDelivery = 4;
// Cold publication and prepared repairs can cross thousands of homes.
// Give verified progress a bounded start window within one delivery.
const progressTurns = 64;
const progressWindowMs = 2_000;
// Reserve time inside the delivery for the frontier commit.
const preparationHandoffMs = 1000;

const databaseLifetimeOptions = {
  deadlineError: () => new SearchUnavailableError('Public preparation database deadline expired'),
  isUncertainSettledQueryError: () => true,
};

/** Resolve actual physical identity before each admitted write. The name alone conveys no readiness. */
async function indexUuid(search: OpenSearch, index: string, signal?: AbortSignal): Promise<string> {
  const { status, body } = await search.request<Record<string, { settings?: { index?: { uuid?: string } } }>>(
    'GET',
    `/${index}/_settings`,
    undefined,
    { ...(signal && { signal }), query: INDEX_UUID_QUERY },
  );
  const uuid = body[index]?.settings?.index?.uuid;
  if (status !== 200 || Object.keys(body).length !== 1 || typeof uuid !== 'string' || !uuid)
    throw new SearchUnavailableError('Public preparation physical identity is unavailable');
  return uuid;
}

/** Operational continuation only. Source/consumer producers own membership, repair and native publication evidence. */
export function createPublicPreparation(options: PublicPreparationOptions) {
  const store = createPublicPreparationStore(options.pool, options.prefix);
  const readRelease = (deadline: number) =>
    withBoundedReadConnection(options.pool, deadline, (client) => activeRelease(client), databaseLifetimeOptions);
  const searchWithin = (deadline: number): OpenSearch => ({
    ...options.search,
    async request<T = unknown>(...args: Parameters<OpenSearch['request']>) {
      const [method, path, body, requestOptions] = args;
      const remaining = deadline - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0)
        throw new SearchUnavailableError('Public preparation search deadline expired');
      const controller = new AbortController();
      const abort = () => controller.abort(requestOptions?.signal?.reason);
      if (requestOptions?.signal?.aborted) abort();
      else requestOptions?.signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(
        () => controller.abort(new SearchUnavailableError('Public preparation search deadline expired')),
        Math.ceil(remaining),
      );
      try {
        return await options.search.request<T>(method, path, body, { ...requestOptions, signal: controller.signal });
      } finally {
        clearTimeout(timer);
        requestOptions?.signal?.removeEventListener('abort', abort);
      }
    },
  });
  let paused = false;
  let stopped = false;
  const running = new Set<Promise<unknown>>();
  type PublicationPhase = 'prepare' | 'step' | 'activate';
  const unavailable = new Map<PublicationPhase, string>();
  let recoveringClose = false;
  const failures = new Map<PreparationLocator['kind'] | 'close' | 'catalogue', string>();
  const reportFailure = (kind: PreparationLocator['kind'] | 'close' | 'catalogue', error: unknown) => {
    const name = error instanceof Error ? error.name : 'Error';
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    const state = `${name}:${message}`;
    if (failures.get(kind) === state) return;
    failures.set(kind, state);
    console.warn(
      JSON.stringify({ event: 'search.public_preparation.failed', prefix: options.prefix, kind, name, message }),
    );
  };
  const catalogue = options.maintainCatalogue
    ? createCatalogueDelivery({
        seek: (index, after, deadline) => nextCatalogueHome(options.pool, index, after, deadline),
        async settle(index, home, deadline) {
          const settled = await settleCatalogueWithdrawal(options.pool, searchWithin(deadline), index, home, deadline);
          if (settled) failures.delete('catalogue');
          return settled;
        },
        report: (error) => reportFailure('catalogue', error),
      })
    : undefined;
  const reportUnavailable = (
    phase: PublicationPhase,
    generation: number,
    result: Pick<PublicFilterConsumerUnavailable, 'reason'>,
  ) => {
    const state = `${generation}:${result.reason}`;
    if (unavailable.get(phase) === state) return;
    unavailable.set(phase, state);
    console.warn(
      JSON.stringify({
        event: 'search.public_preparation.unavailable',
        prefix: options.prefix,
        generation,
        phase,
        reason: result.reason,
      }),
    );
  };
  const track = <T>(deadline: number, operation: () => Promise<T>): Promise<T> => {
    const promise = withRequestDeadline(deadline, operation);
    running.add(promise);
    void promise.finally(() => running.delete(promise)).catch(() => {});
    return promise;
  };
  async function enqueueRepair(job: PublicFilterConsumerJob, deadline = deadlineFor(30_000)): Promise<void> {
    // No reservation/output/grant is created here: this is the producer's already-admitted job locator.
    await store.retainRepair(job, deadline);
  }
  function bookPublicationUnavailable(error: unknown) {
    return (
      error instanceof SearchUnavailableError || (error instanceof ProblemError && error.code === 'deadline_exceeded')
    );
  }
  async function observeBookPublication(target: DiscoveryTarget, deadline: number, settlement?: BookViewSettlement) {
    if (paused || stopped || deadline <= Date.now()) return { status: 'waiting' } as const;
    try {
      return await track(deadline, () => options.runtime.publishBookView(target, { deadline }, settlement));
    } catch (error) {
      if (bookPublicationUnavailable(error)) return { status: 'waiting' } as const;
      throw error;
    }
  }
  async function attemptBookPublication(target: DiscoveryTarget, deadline: number, repairDeadline = deadline) {
    const result = await observeBookPublication(target, deadline);
    if (result.status === 'repair' && !paused && !stopped && repairDeadline > Date.now()) {
      try {
        await track(repairDeadline, () => enqueueRepair(result.job, repairDeadline));
      } catch (error) {
        if (!bookPublicationUnavailable(error)) throw error;
      }
    }
    return result.status;
  }
  // The delayed successor carries its backoff through worker restarts. An observed change or actual
  // source progress resets it immediately. The persisted revision still owns the only delivery.
  function retryAfter(locator: PreparationLocator, reason: string, minimum = 1000) {
    return {
      reason,
      delayMs: locator.retry?.reason === reason ? Math.min(locator.retry.delayMs * 2, 30_000) : minimum,
    };
  }
  async function continueBookPublication(
    record: PreparationRecord,
    locator: Extract<PreparationLocator, { kind: 'repair' }>,
    publication: NonNullable<typeof locator.bookView>,
    deadline: number,
  ) {
    const verificationDeadline = deadline - preparationHandoffMs;
    const result = await observeBookPublication(
      publication.target,
      publication.settlement ? verificationDeadline : Math.min(Date.now() + 3_000, verificationDeadline),
      publication.settlement,
    );
    if (result.status === 'waiting') {
      const retry = retryAfter(locator, 'book-publication');
      const successor = Date.now() + retry.delayMs < publication.retryUntil ? { ...locator, retry } : null;
      await store.advance(record, successor, retry.delayMs, deadline);
      return;
    }
    if (result.status === 'repair') {
      if (
        result.job.job === locator.job.job &&
        result.job.consumer.physicalTarget === locator.job.consumer.physicalTarget
      ) {
        // This delivery owns the canonical repair revision. Retaining it separately would share its lease.
        const retry = retryAfter(locator, 'book-checkpoint');
        await store.advance(
          record,
          { kind: 'repair', key: locator.key, job: result.job, retry },
          retry.delayMs,
          deadline,
        );
        return;
      }
      await enqueueRepair(result.job, deadline);
    }
    await store.advance(record, null, 0, deadline);
  }
  async function population(
    record: PreparationRecord,
    state: PopulationFrontier,
    deliveryDeadline: number,
    mayContinue: (sourceAdvanced: boolean, coldPublication: boolean) => boolean,
  ): Promise<string | undefined> {
    const context = { deadline: deliveryDeadline - preparationHandoffMs };
    let coldPublication = false;
    const advance = async (
      locator: PopulationFrontier | null,
      delayMs = 0,
      ready = false,
      sourceAdvanced = false,
      waiting?: string,
    ) => {
      if (locator) {
        const { retry: _prior, ...frontier } = locator;
        if (waiting) {
          const retry = retryAfter(state, waiting, delayMs);
          locator = { ...frontier, retry };
          delayMs = retry.delayMs;
        } else if (
          ready &&
          !sourceAdvanced &&
          state.retry?.reason.startsWith('activate:') &&
          state.phase === 'native' &&
          locator.phase === 'activate'
        ) {
          locator = { ...frontier, retry: state.retry };
        } else locator = frontier;
      }
      const continueInline = ready && mayContinue(sourceAdvanced, coldPublication);
      const revision = await store.advance(record, locator, delayMs, deliveryDeadline);
      return continueInline ? (revision ?? undefined) : undefined;
    };
    const search = searchWithin(context.deadline);
    const index = subjectIndexName(options.prefix, state.generation);
    if ((await indexUuid(search, index)) !== state.uuid)
      return advance(state, 5000, false, false, 'incarnation_changed');
    // Resume the original native job directly. Re-registering from today's Source definition
    // can replace its consumer and strand a retained fence or ambiguous alias intent.
    if (state.publication === null) {
      // prepare commits before this scheduler saves its locator. Recover that original
      // job too when interruption falls between those two durable writes.
      const existing = (
        await withBoundedReadConnection(
          options.pool,
          context.deadline,
          (client) =>
            client.query<{ job: string }>(
              `SELECT job FROM search.generation_publication
         WHERE partition_no=0 AND physical_target=$1 AND native_incarnation=$2 AND consumer->>'meaningDigest'=$3
         ORDER BY (fence IS NOT NULL) DESC,activated_at,job LIMIT 1`,
              [index, state.uuid, state.meaning],
            ),
          databaseLifetimeOptions,
        )
      ).rows[0];
      if (existing) return advance({ ...state, publication: existing.job, phase: 'native' }, 0, true);
      const release = await readRelease(context.deadline);
      if (!release) return advance(state, 5000, false, false, 'release_missing');
      if (release.digest !== state.meaning) {
        // No native publication has been admitted for this frontier. Move its
        // typed locator to the active release; advance fences any older delivery.
        return advance({
          ...state,
          meaning: release.digest,
          publication: null,
          partition: 0,
          epoch: null,
          through: null,
          after: null,
          phase: 'native',
          pending: null,
        });
      }
      const prepared = await options.runtime.preparePublication(state.generation, context);
      if (prepared.status !== 'preparing') {
        reportUnavailable('prepare', state.generation, prepared);
        return advance(state, 1000, false, false, `prepare:${prepared.reason}`);
      }
      unavailable.delete('prepare');
      return advance({ ...state, publication: prepared.job.job, phase: 'native' }, 0, true);
    }
    const retained = await withBoundedReadConnection(
      options.pool,
      context.deadline,
      (client) =>
        client.query<{ consumer: GenerationPublicationJob['consumer']; subscription_protocol: number }>(
          `SELECT consumer,subscription_protocol FROM search.generation_publication
       WHERE partition_no=0 AND job=$1 AND physical_target=$2`,
          [state.publication, index],
        ),
      databaseLifetimeOptions,
    );
    const job: GenerationPublicationJob = { job: state.publication, consumer: retained.rows[0]!.consumer };
    // Publication already enumerates complete native key pages, repairs through the ordinary
    // writer and reconciles engine extras. The retired fixed-cut scan was a second population
    // frontier whose Source adapter is unavailable; it must not gate this existing lifecycle.
    if (state.phase !== 'activate') {
      // The claimed revision already points to this native job. Its independently
      // committed Source and receiver cursors are the recovery point after each step.
      const reconciliation =
        retained.rows[0]!.subscription_protocol === 1
          ? await options.runtime.enrollPublication(job, context, () => !paused && !stopped)
          : await options.runtime.publication.step(job, context, { enrollSource: true });
      if (reconciliation.status === 'unavailable') reportUnavailable('step', state.generation, reconciliation);
      else unavailable.delete('step');
      const ready = reconciliation.status === 'progress' || reconciliation.status === 'reconciled';
      coldPublication =
        ready && 'allowColdContinuation' in reconciliation && reconciliation.allowColdContinuation === true;
      return advance(
        { ...state, phase: reconciliation.status === 'reconciled' ? 'activate' : 'native' },
        ready ? 0 : 1000,
        ready,
        ready && reconciliation.sourceAdvanced === true,
        'reason' in reconciliation ? `step:${reconciliation.reason}` : undefined,
      );
    }
    const activated = await options.runtime.publication.activate(job, context, { batchSource: true });
    if (activated.status === 'unavailable') reportUnavailable('activate', state.generation, activated);
    else unavailable.delete('activate');
    if (activated.status === 'activated' || activated.status === 'superseded') return advance(null);
    if (activated.status === 'preparing') {
      coldPublication = activated.allowColdContinuation === true;
      const next = { ...state, phase: activated.next === 'activate' ? ('activate' as const) : ('native' as const) };
      return advance(
        next,
        activated.advanced ? 0 : 1000,
        activated.advanced === true,
        activated.sourceAdvanced === true,
        activated.advanced ? undefined : `activation:${next.phase}`,
      );
    }
    if (activated.reason === 'deadline') return advance(state, 1000, false, false, 'activate:deadline');
    // An unready activation can have durably restarted reconciliation. The subsequent step
    // will resolve its native phase, including a retained fence or ambiguous alias intent.
    return advance({ ...state, phase: 'native' }, 1000, false, false, `activate:${activated.reason}`);
  }

  return {
    enqueueRepair,
    ...(catalogue && { wakeCatalogue: catalogue.wake, stopCatalogue: catalogue.stop }),
    async publishBookView(target: DiscoveryTarget, deadline: number) {
      return (await attemptBookPublication(target, deadline)) === 'published';
    },
    prepareDefaultHome(target: DiscoveryTarget, deadline: number, population: DiscoveryPopulation = 'home') {
      if (paused || stopped || deadline <= Date.now()) return Promise.resolve(false);
      return track(deadline, async () => {
        try {
          if (
            population === 'book-filters' &&
            (await attemptBookPublication(target, Math.min(deadline, Date.now() + 3_000), deadline)) === 'repair'
          )
            return false;
          const job = await options.runtime.prepareDefaultHome(target, { deadline }, population);
          if (!job || paused || stopped) return false;
          await enqueueRepair(job, deadline);
          return true;
        } catch (error) {
          if (error instanceof ProblemError && error.code === 'deadline_exceeded') return false;
          throw error;
        }
      });
    },
    async resolveDefaultHomeCandidateRegistration(
      target: DiscoveryTarget,
      registry: Parameters<DefaultPublicFilterRuntime['resolveDefaultHomeCandidateRegistration']>[1],
      deadline: number,
    ) {
      if (paused || stopped || deadline <= Date.now()) return;
      return track(deadline, () =>
        options.runtime.resolveDefaultHomeCandidateRegistration(target, registry, { deadline }),
      );
    },
    async readBookCandidateCoverage(target: DiscoveryTarget, deadline: number) {
      if (paused || stopped || deadline <= Date.now()) return;
      return track(deadline, () => options.runtime.readBookCandidateCoverage(target, { deadline }));
    },
    initialize(generation: number, signal?: AbortSignal, deadline = deadlineFor(30_000)): Promise<string> {
      return track(deadline, async () => {
        const ensureLive = () => {
          if (stopped || signal?.aborted || Date.now() >= deadline)
            throw new SearchUnavailableError('Public preparation initialization was cancelled');
        };
        ensureLive();
        const current = await readRelease(deadline);
        ensureLive();
        if (!current) throw new SearchUnavailableError('Public preparation release is unavailable');
        const search = searchWithin(deadline);
        const state = await subjectGenerations(search, options.prefix, undefined, signal);
        ensureLive();
        if (!state.generations.includes(generation)) {
          if (state.generations.length >= 3) throw new SearchUnavailableError('Public generation limit reached');
          await createSubjectIndex(search, options.prefix, generation, signal, options.primaryShards);
          ensureLive();
        }
        const uuid = await indexUuid(search, subjectIndexName(options.prefix, generation), signal);
        ensureLive();
        return store.retain(
          {
            kind: 'population',
            key: String(generation),
            generation,
            uuid,
            meaning: current.digest,
            publication: null,
            partition: 0,
            epoch: null,
            through: null,
            after: null,
            phase: 'native',
            pending: null,
          },
          Date.now() + 24 * 60 * 60 * 1000,
          deadline,
        );
      });
    },
    async run(...delivery: [] | [id: string, revision: string, deadline?: number]): Promise<boolean> {
      let [id, revision] = delivery;
      const deadline = delivery[2] ?? deadlineFor(PUBLIC_PREPARATION_BUDGET_MS);
      let claimed = false;
      const context = {
        deadline: Math.min(
          deadline,
          deadlineFor(PUBLIC_PREPARATION_BUDGET_MS),
          Date.now() + PUBLIC_PREPARATION_BUDGET_MS,
        ),
      };
      await track(context.deadline, async () => {
        const progressWindowEnd = Date.now() + progressWindowMs;
        let longestTurnMs = 0;
        let held: PreparationRecord | undefined;
        for (let turn = 1; !paused && !stopped; turn++) {
          const started = Date.now();
          const continuingLease = held !== undefined;
          const record: PreparationRecord | null =
            held ??
            (id === undefined || revision === undefined
              ? await store.claimDue(context.deadline)
              : await store.claim(id, revision, context.deadline));
          held = undefined;
          if (!record) return;
          claimed = true;
          id = record.id;
          if (Number(record.expires_at) <= Date.now()) {
            if (
              record.locator.kind === 'repair' &&
              record.locator.job.job.startsWith('0:bootstrap:') &&
              record.locator.job.consumer.physicalTarget.startsWith(`${options.prefix}subjects-g`)
            ) {
              const outcome = await options.runtime.retireExpiredInput(record.locator.job, {
                deadline: context.deadline - preparationHandoffMs,
              });
              if (outcome !== 'done') {
                const retry = outcome === 'drain' ? undefined : retryAfter(record.locator, 'input-retirement');
                const { retry: _prior, ...locator } = record.locator;
                await store.advance(
                  record,
                  { ...locator, ...(retry && { retry }) },
                  retry?.delayMs ?? 0,
                  context.deadline,
                );
                return;
              }
            }
            await store.advance(record, null, 0, context.deadline);
            return;
          }
          try {
            const mayContinue = (sourceAdvanced: boolean, boundedProgress = false) => {
              const now = Date.now();
              longestTurnMs = Math.max(longestTurnMs, now - started);
              return (
                !paused &&
                !stopped &&
                (turn < publicationTurnsPerDelivery ||
                  sourceAdvanced ||
                  (boundedProgress && turn < progressTurns && now + 2 * longestTurnMs < progressWindowEnd)) &&
                now + 2 * longestTurnMs < context.deadline - preparationHandoffMs
              );
            };
            let next: string | undefined;
            if (record.locator.kind === 'population') {
              next = await population(record, record.locator, context.deadline, mayContinue);
            } else if (record.locator.bookView) {
              await continueBookPublication(record, record.locator, record.locator.bookView, context.deadline);
            } else {
              const mixed = record.locator.job.consumer.physicalTarget.startsWith(`${options.prefix}discovery-g`);
              const valueFacet = record.locator.assetFacet ?? record.locator.bookFacet;
              const repairDeadline = context.deadline - preparationHandoffMs;
              const outcome = await options.runtime.repair(
                record.locator.job,
                record.locator.assetFacet
                  ? { deadline: Math.min(Number(record.expires_at), repairDeadline) }
                  : mixed || continuingLease || valueFacet
                    ? { deadline: repairDeadline }
                    : context,
                valueFacet,
              );
              if (outcome.status === 'replaced') {
                // Retain the new locator before releasing the old delivery. A
                // lost reply reopens the same registered work on the next turn.
                await enqueueRepair(outcome.job, context.deadline);
                await store.advance(record, null, 0, context.deadline);
                return;
              }
              if (!mixed && 'reason' in outcome && outcome.reason !== 'deadline') {
                const expired = await readExpiredPreparedRepair(
                  options.pool,
                  record.locator.job,
                  context.deadline,
                  valueFacet,
                );
                if (expired) {
                  for (const queried of expired) await options.runtime.closeRetainedObservation(queried, context);
                  await store.advance(record, null, 0, context.deadline);
                  return;
                }
              }
              const bookView = outcome.status === 'settled' ? outcome.bookView : undefined;
              const bookFacet = outcome.status === 'settled' && !valueFacet ? outcome.bookFacet : undefined;
              const preparationProgress =
                outcome.status === 'progress' &&
                (outcome.preparationAdvanced === true || outcome.typeFacetPage === true) &&
                !record.locator.retry &&
                isDeepStrictEqual(outcome.job, record.locator.job);
              // A saved Type page can share the ordinary four turns, never the extended window.
              const extended = preparationProgress && outcome.preparationAdvanced === true && !outcome.typeFacetPage;
              // One revision hands enrollment to the original value builder.
              // A value batch already spends the full finite step allowance.
              const inline =
                !valueFacet &&
                (outcome.status === 'progress' || bookView !== undefined || bookFacet !== undefined) &&
                mayContinue(mixed, extended);
              // Native progress is durable under this fixed job. A crash leaves the
              // same lease to expire and resume from the last committed frontier.
              if ((mixed || preparationProgress) && inline && outcome.status === 'progress' && !record.locator.retry) {
                failures.delete(record.locator.kind);
                held = record;
                continue;
              }
              const { retry: _prior, ...locator } = record.locator;
              const retry = 'reason' in outcome ? retryAfter(record.locator, outcome.reason) : undefined;
              const completed = outcome.status === 'settled' || outcome.status === 'retired';
              const successor = await store.advance(
                record,
                bookView
                  ? {
                      ...locator,
                      bookView: { ...bookView, retryUntil: Number(record.expires_at) },
                    }
                  : bookFacet
                    ? { ...locator, bookFacet }
                    : completed
                      ? null
                      : { ...locator, ...(retry && { retry }) },
                retry?.delayMs ?? 0,
                context.deadline,
              );
              if (inline && successor) next = successor;
            }
            failures.delete(record.locator.kind);
            if (next === undefined) return;
            revision = next;
          } catch (error) {
            reportFailure(record.locator.kind, error);
            throw error;
          }
        }
      });
      return claimed;
    },
    discover(deadline = deadlineFor(30_000), active?: number | null) {
      if (active !== undefined)
        catalogue?.discover(active === null ? undefined : subjectIndexName(options.prefix, active));
      if (paused || stopped) return Promise.resolve();
      return track(deadline, async () => {
        if (paused || stopped || recoveringClose) return;
        // Closing can wait for a live reference. Keep that wait off the generation
        // discovery turn, but drain the worker-owned task on pause and shutdown.
        recoveringClose = true;
        const closeDeadline = Date.now() + PUBLIC_PREPARATION_BUDGET_MS;
        void track(closeDeadline, async () => {
          while (!paused && !stopped && Date.now() < closeDeadline) {
            const receipt = await claimDuePublicClose(options.pool, options.prefix, closeDeadline);
            if (!receipt) break;
            const stock = receipt.locator.stockWindow;
            if (stock && Date.now() < stock.expiresAt) {
              const queried = await readPublicClose(options.pool, receipt.locator, closeDeadline);
              if (
                !queried ||
                (await releaseStockBookRankPits(options.pool, queried, stock.execution, options.search, {
                  deadline: closeDeadline,
                }))
              )
                await receipt.deferUntil(stock.expiresAt);
              continue;
            }
            const window = stock ?? receipt.locator.bookWindow;
            if (window) {
              let removed = false;
              while (!paused && !stopped && Date.now() < closeDeadline) {
                const result = await stepRetainedObservationErasure(
                  options.pool,
                  {
                    partition: 0,
                    observation: receipt.locator.observation,
                    registration: window.registration,
                    incarnation: window.incarnation,
                    expiry: { queriedDigest: receipt.locator.key, expiresAt: window.expiresAt },
                  },
                  stock ? options.search : undefined,
                  { deadline: closeDeadline },
                );
                if (result.state === 'more') continue;
                removed = result.state === 'removed';
                break;
              }
              if (
                removed &&
                (!('build' in window) || (await retireScrubbedBookRankWindow(options.pool, window, closeDeadline)))
              )
                await receipt.complete();
              continue;
            }
            const queried = await readPublicClose(options.pool, receipt.locator, closeDeadline);
            if (queried) {
              await options.runtime.closeRetainedObservation(
                queried,
                { deadline: closeDeadline },
                receipt.locator.book,
              );
            } else if (receipt.locator.book) {
              throw new Error('Exact fenced Book close was not found');
            }
            await receipt.complete();
            failures.delete('close');
          }
        })
          .catch((error) => reportFailure('close', error))
          .finally(() => {
            recoveringClose = false;
          });
      });
    },
    async pause() {
      paused = true;
      await Promise.allSettled([catalogue?.pause(), ...running]);
    },
    resume() {
      if (stopped) return;
      paused = false;
      catalogue?.resume();
    },
    async stop() {
      stopped = true;
      paused = true;
      await Promise.allSettled([catalogue?.stop(), ...running]);
    },
  };
}
