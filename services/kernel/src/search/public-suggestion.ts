import { randomUUID } from 'node:crypto';
import { INDEX_UUID_QUERY } from './opensearch.ts';
import { ownsNativePopulationPage } from './native-bindings.ts';
import { isDeepStrictEqual } from 'node:util';
import { ProblemError } from '../http/problem-error.ts';
import { BoundedReadDeadlineError, withBoundedReadConnection } from '../database/pool.ts';
import type { PublicFilterNativeSource } from '../semantic/index.ts';
import type { PublicFilterCost, PublicFilterSource } from '../semantic/index.ts';
import { openPublicFilterCoveragePage, type PublicFilterCoveragePage } from './public-filter-coverage-page.ts';
import { createPublicFilterConsumerOperations, standaloneSuggestionWork } from './public-filter-consumer.ts';
import { createPublicFilterCustody, encodeCustodyExecution } from './public-filter-custody.ts';
import type { CustodyUse } from './public-filter-custody-contract.ts';
import { encode, encodeRetainedWindow } from './public-filter-codec.ts';
import type {
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerCapture,
  PublicFilterConsumerContext,
  PublicFilterConsumerOperationsFactory,
  PublicFilterConsumerStatus,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
  PublicSuggestionCaptureInput,
  PublicSuggestionQuery,
} from './public-filter-consumer-contract.ts';
import { validatePublicSuggestionInput, compilePublicSuggestion } from './public-suggestion-input.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { admitSuggestPayload } from './query-payload.ts';
import type { SubjectHit } from './query.ts';
import { sourceObservationIsDisclosable } from './query-privacy-observation.ts';

export type { PublicSuggestionCaptureInput, PublicSuggestionQuery } from './public-filter-consumer-contract.ts';
export interface PublicSuggestionOperations {
  capture(
    request: PublicSuggestionCaptureInput,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture>;
  query(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext): Promise<PublicSuggestionQuery>;
  /** Transfers the original capture and its work allowance to the scoped page. */
  withScopedPage<T>(
    capture: Extract<PublicFilterConsumerCapture, { status: 'captured' }>,
    context: PublicFilterConsumerContext,
    read: (coverage: PublicFilterCoveragePage) => Promise<T>,
  ): Promise<T>;
  readStatus(
    request: Readonly<{ queried: PublicFilterQueriedObservation; execution?: string }>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerStatus>;
  retireObservation?(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext): Promise<void>;
  closeObservation(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext): Promise<void>;
  close(context?: PublicFilterConsumerContext): Promise<void>;
}
const emptyCost = (): PublicFilterCost => ({
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
});
function nativeSource(source: PublicFilterSource): source is PublicFilterNativeSource {
  return 'resolvePublicFilterDefinition' in source && typeof source.resolvePublicFilterDefinition === 'function';
}

/** Prefix uses the ordinary capture registry, native Source binding and execution custody.
 * The factory cannot turn an absent binding into an empty successful suggestion response.
 */
export async function createPublicSuggestionOperations(
  config: Parameters<PublicFilterConsumerOperationsFactory>[0],
  requestHandle?: PublicDiscoveryConsumerOperations,
): Promise<PublicSuggestionOperations> {
  const operations = requestHandle ?? (await createPublicFilterConsumerOperations(config));
  const custody = createPublicFilterCustody(config.pool);
  const pending = new Set<Promise<unknown>>();
  // Shared factories outlive HTTP handles. Keep the handle's original captures
  // until exact close or durable transfer, including a deadline after capture.
  const captures = new Map<string, { queried: PublicFilterQueriedObservation; deadline: number }>();
  // The HTTP handle owns one verified raw query until it has hydrated and rechecked
  // the response. Its exact token can leave custody with the terminal close receipt.
  let retainedUse: { use: CustodyUse; queried: PublicFilterQueriedObservation; deadline: number } | undefined;
  function takeUse(queried: PublicFilterQueriedObservation) {
    if (!retainedUse || !isDeepStrictEqual(retainedUse.queried, queried)) return;
    const { use } = retainedUse;
    retainedUse = undefined;
    return use;
  }
  let closed = false;
  let closing: Promise<void> | undefined;
  function track<T>(run: () => Promise<T>): Promise<T> {
    if (closed) return Promise.reject(new Error('Public suggestion operations are closed'));
    const promise = run();
    pending.add(promise);
    void promise.finally(() => pending.delete(promise)).catch(() => {});
    return promise;
  }
  return {
    capture(request, incoming) {
      const context = { deadline: incoming.deadline };
      validatePublicSuggestionInput(request);
      // Copy before asynchronous native admission; no subsequent caller mutation changes the plan.
      const plan = structuredClone(request);
      return track(async () => {
        const capture = await operations.capture({ plan, snapshot: 'pit' }, context);
        if (requestHandle && capture.status === 'captured')
          captures.set(capture.queried.snapshot.observation, {
            queried: structuredClone(capture.queried),
            deadline: context.deadline,
          });
        return capture;
      });
    },
    query(input, incoming) {
      const queried = structuredClone(input);
      const context = { deadline: incoming.deadline };
      return track(async () => {
        const cost: { -readonly [Key in keyof PublicFilterCost]: number } = emptyCost();
        const add = (next: PublicFilterCost) => {
          cost.inputKeys += next.inputKeys;
          cost.candidates += next.candidates;
          cost.accessPoints += next.accessPoints;
          cost.dependencyPoints += next.dependencyPoints;
          cost.engineSearches += next.engineSearches;
          cost.engineIteratorSteps += next.engineIteratorSteps;
          cost.outputSlots += next.outputSlots;
          cost.resultWrites += next.resultWrites;
          cost.frontierWrites += next.frontierWrites;
        };
        const unavailable = (reason: PublicFilterConsumerUnavailable['reason']): PublicFilterConsumerUnavailable => ({
          status: 'unavailable',
          reason,
          cost,
        });
        const preparing = (): PublicSuggestionQuery => ({ status: 'preparing', queried, cost });
        if (!Number.isSafeInteger(context.deadline) || context.deadline <= Date.now()) return unavailable('deadline');
        if (!nativeSource(config.source)) return unavailable('source_pending');
        const acquired = await custody.acquire(queried, context, true);
        add(acquired.cost);
        if (acquired.status !== 'acquired') return unavailable('observation_lost');
        let transferred = false;
        try {
          const retained = await custody.read({ queried }, context);
          add(retained.cost);
          if (retained.status !== 'found') return unavailable('observation_lost');
          const plan = retained.definition.capture;
          if (!('purpose' in plan)) return unavailable('registration_missing');
          validatePublicSuggestionInput(plan);
          if (queried.snapshot.kind !== 'pit') return unavailable('observation_lost');
          if (
            queried.consumer.physicalTarget !== config.physicalTarget ||
            retained.definition.meaning.digest !== config.meaning.digest
          )
            return unavailable('incarnation_changed');
          // Method presence grants nothing: resolve the actual current native binding and compare it
          // with the immutable custody definition before using this PIT.
          const binding = await config.source.resolvePublicFilterDefinition(
            { meaning: config.meaning, capture: plan },
            context,
          );
          add(binding.cost);
          if (binding.status !== 'bound') return unavailable('source_pending');
          if (
            !isDeepStrictEqual(binding.definition.source, retained.definition.source) ||
            binding.definition.readDefinition !== retained.definition.readDefinition ||
            !isDeepStrictEqual(binding.definition.capture, plan) ||
            !isDeepStrictEqual(binding.definition.dependencyKeys, retained.definition.dependencyKeys)
          )
            return unavailable('registration_missing');
          const started = await config.source.readPrivacyReductionHeads(
            { kind: 'queried', phase: 'start', queried },
            context,
          );
          add(started.cost);
          if (started.status !== 'observed') return unavailable('source_pending');
          if (!sourceObservationIsDisclosable(started)) return preparing();
          const match = /^(.*)subjects-g([1-9][0-9]*)$/.exec(config.physicalTarget);
          if (!match) return unavailable('incarnation_changed');
          const prefix = match[1]!;
          const generation = Number(match[2]);
          if (!Number.isSafeInteger(generation) || (plan.generation !== undefined && plan.generation !== generation))
            return unavailable('incarnation_changed');
          async function sameIncarnation(): Promise<boolean> {
            if (context.deadline <= Date.now()) return false;
            const response = await config.search.request<Record<string, { settings?: { index?: { uuid?: string } } }>>(
              'GET',
              `/${config.physicalTarget}/_settings`,
              undefined,
              { timeoutMs: Math.max(1, context.deadline - Date.now()), query: INDEX_UUID_QUERY },
            );
            add({ ...emptyCost(), engineSearches: 1 });
            return (
              response.status === 200 &&
              Object.keys(response.body).length === 1 &&
              response.body[config.physicalTarget]?.settings?.index?.uuid === queried.consumer.incarnation
            );
          }
          const initialIncarnation = await sameIncarnation();
          if (context.deadline <= Date.now()) return unavailable('deadline');
          if (!initialIncarnation) return unavailable('incarnation_changed');
          const response = await config.search.request<{
            pit_id?: string;
            hits: {
              hits: { _id: string; _index: string; _source: { partition: number; security_revision: number } }[];
            };
          }>(
            'POST',
            '/_search/template',
            {
              id: `${prefix}subjects-suggest-v2`,
              params: {
                query: compilePublicSuggestion(plan),
                size: plan.size,
                // The released Mustache toJson tag emits a scalar string verbatim.
                pit: JSON.stringify(queried.snapshot.pit),
              },
            },
            { query: { allow_partial_search_results: false }, timeoutMs: Math.max(1, context.deadline - Date.now()) },
          );
          add({ ...emptyCost(), engineSearches: 1 });
          // A changed native PIT locator is an owned resource even when the response cannot be used.
          // This port never substitutes an unretained successor into an immutable observation.
          if (typeof response.body?.pit_id === 'string' && response.body.pit_id !== queried.snapshot.pit) {
            const successor = await custody.retainPit(
              { queried, use: acquired.use, pit: response.body.pit_id },
              context,
            );
            add(successor.cost);
            return unavailable('observation_lost');
          }
          assertCompleteSearch(response.body);
          admitSuggestPayload(response.body, plan.size, prefix, generation);
          if (response.body.pit_id !== undefined && response.body.pit_id !== queried.snapshot.pit)
            return unavailable('observation_lost');
          const hits: SubjectHit[] = response.body.hits.hits.map((hit) => ({
            id: hit._id,
            index: hit._index,
            partition: hit._source.partition,
            securityRevision: hit._source.security_revision,
          }));
          add({ ...emptyCost(), candidates: hits.length, outputSlots: hits.length });
          if (new Set(hits.map((hit) => hit.id)).size !== hits.length) return unavailable('observation_lost');
          const ownRows: { original: string; terminal: string }[] = [];
          // The prefix definition depends only on intrinsic Subject fields. Bind every
          // engine candidate, including those later rejected by current text or Access.
          const readIdentities = ownsNativePopulationPage?.(config.binding, config.source)
            ? config.source.readPublicFilterSubjectIdentities
            : undefined;
          const remaining = 1000 - cost.inputKeys;
          if (remaining < hits.length) return preparing();
          const identities =
            readIdentities && hits.length
              ? await readIdentities({
                  subjects: hits.map((hit) => hit.id),
                  meaning: config.meaning,
                  inputLimit: remaining,
                  context,
                })
              : undefined;
          if (identities) {
            add(identities.cost);
            if (identities.status !== 'observed' || identities.rows.length !== hits.length || cost.inputKeys > 1000)
              return preparing();
          }
          const bySubject =
            identities?.status === 'observed' ? new Map(identities.rows.map((row) => [row.subject, row])) : undefined;
          for (const hit of hits) {
            if (context.deadline <= Date.now()) return unavailable('deadline');
            let source = bySubject?.get(hit.id);
            if (!bySubject) {
              const inputLimit = 1000 - cost.inputKeys;
              if (inputLimit < 1) return preparing();
              const page = await config.source.readPublicFilterProjectionPage({
                subject: hit.id,
                meaning: config.meaning,
                inputLimit,
                frontier: null,
                context,
              });
              add(page.cost);
              if (cost.inputKeys > 1000 || page.status !== 'complete') return preparing();
              source = page.source;
            }
            if (
              !source ||
              source.subject !== hit.id ||
              source.partition !== hit.partition ||
              source.securityRevision !== String(hit.securityRevision) ||
              source.currentRelease !== config.meaning.digest
            )
              return preparing();
            ownRows.push({ original: hit.id, terminal: source.terminal });
          }
          const execution = randomUUID();
          const retainedExecution = { id: execution, start: started.start, ownRows };
          if (context.deadline <= Date.now()) return unavailable('deadline');
          // Keep every admitted native candidate, including an empty window. Own rows
          // alone cannot establish which bounded engine response this execution covered.
          // The v2 template supplies no sort tuples, so this window cannot seed refill.
          const window = encodeRetainedWindow({
            parent: null,
            consumed: 0,
            before: undefined,
            raw: hits,
            exhausted: hits.length < plan.size,
            rounds: 1,
            charged: hits.length,
            continuation: false,
          });
          const claim = standaloneSuggestionWork(acquired.consumerWork, queried, execution);
          if (claim === null) return unavailable('observation_lost');
          const retainWindow = {
            text: `WITH locked AS MATERIALIZED (
              SELECT o.partition_no,o.observation FROM search.public_filter_observation o
              JOIN search.public_filter_reference f USING (partition_no,observation)
              WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3
                AND o.state='open' AND o.expires_at>$4 AND f.token=$5 AND f.expires_at>$4
              FOR UPDATE OF o), retained AS (
            INSERT INTO search.public_filter_execution AS e(partition_no,observation,id,execution,consumer_window)
            SELECT partition_no,observation,$6,$7,$8 FROM locked
            ON CONFLICT (partition_no,observation,id) DO UPDATE SET consumer_window=EXCLUDED.consumer_window
            WHERE e.execution=EXCLUDED.execution AND e.consumer_window IS NULL AND e.page_id IS NULL
            RETURNING e.id)
            ${
              claim
                ? `, owned AS MATERIALIZED (
              SELECT c.partition_no,c.registration,c.bootstrap FROM search.public_filter_pit_claim c
              JOIN retained e ON e.id=$6 WHERE (c.partition_no,c.registration,c.bootstrap)=($1,$9,substring($2 from 3)::uuid)
                AND c.state='handed' AND c.deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint FOR UPDATE OF c
            ), saved AS (
              UPDATE search.public_filter_observation o SET consumer_work=$11 FROM owned c
              WHERE (o.partition_no,o.registration,o.observation)=(c.partition_no,c.registration,$2)
                AND o.consumer_bootstrap=$2 AND o.consumer_work=$10 AND o.queried=$3 AND o.state='open'
              RETURNING c.partition_no,c.bootstrap
            ) DELETE FROM search.public_filter_pit_claim c USING saved s
              WHERE (c.partition_no,c.bootstrap)=(s.partition_no,s.bootstrap) RETURNING c.bootstrap`
                : 'SELECT id FROM retained'
            }`,
            values: [
              Number(queried.snapshot.observation.split(':')[0]),
              queried.snapshot.observation,
              encode(queried),
              Date.now(),
              acquired.use.token,
              execution,
              encodeCustodyExecution(retainedExecution),
              window,
              ...(claim ? [claim.registration, claim.previous, claim.next] : []),
            ],
          };
          const windowKeys = claim ? 6 : 3;
          if (cost.inputKeys + windowKeys > 1000) return preparing();
          add({ ...emptyCost(), inputKeys: windowKeys, dependencyPoints: windowKeys, resultWrites: claim ? 3 : 1 });
          const retainedWindow = await withBoundedReadConnection(
            config.pool,
            context.deadline,
            (client) => client.query(retainWindow),
            { isUncertainSettledQueryError: () => true },
          );
          if (retainedWindow.rowCount !== 1) return unavailable('observation_lost');
          if (context.deadline <= Date.now()) return unavailable('deadline');
          const final = await config.source.readPrivacyReductionHeads(
            { kind: 'queried', phase: 'final', queried, execution },
            context,
          );
          add(final.cost);
          if (cost.inputKeys > 1000) return preparing();
          if (final.status !== 'observed') return unavailable('source_pending');
          if (!sourceObservationIsDisclosable(final)) return preparing();
          const finalIncarnation = await sameIncarnation();
          if (context.deadline <= Date.now()) return unavailable('deadline');
          if (!finalIncarnation) return unavailable('incarnation_changed');
          if (requestHandle?.retireObservation && !retainedUse && !closed) {
            retainedUse = { use: acquired.use, queried: structuredClone(queried), deadline: context.deadline };
            transferred = true;
          }
          return { status: 'queried', queried, execution, start: started.start, result: hits, cost };
        } catch (error) {
          if (error instanceof BoundedReadDeadlineError) return unavailable('deadline');
          throw error;
        } finally {
          if (!transferred) add((await custody.release(acquired.use, context)).cost);
        }
      });
    },
    withScopedPage(capture, context, read) {
      return track(async () => {
        const page = openPublicFilterCoveragePage(operations, context, capture);
        try {
          let completed = false;
          try {
            const result = await read(page);
            completed = true;
            return result;
          } finally {
            const cleanup = page.dispose();
            // A cleanup refusal cannot replace the original authority or readiness error.
            if (completed) await cleanup;
            else await cleanup.catch(() => {});
          }
        } catch (error) {
          // Unknown and owner-specific errors retain their original identity.
          const failure = page.failure(error);
          throw new ProblemError(failure.reason === 'deadline' ? 'deadline_exceeded' : 'index_not_ready', {
            headers: { 'retry-after': '1' },
          });
        }
      });
    },
    readStatus(request, context) {
      return track(() => operations.readStatus(request, context));
    },
    retireObservation(queried, context) {
      return track(async () => {
        const use = takeUse(queried);
        try {
          if (operations.retireObservation) await operations.retireObservation(queried, context, use);
          else await operations.closeObservation(queried, context);
          captures.delete(queried.snapshot.observation);
        } catch (error) {
          if (use) await custody.release(use, context);
          throw error;
        }
      });
    },
    closeObservation(queried, context) {
      return track(async () => {
        const use = takeUse(queried);
        if (use) await custody.release(use, context);
        await operations.closeObservation(queried, context);
        captures.delete(queried.snapshot.observation);
      });
    },
    close(context) {
      if (closing) return closing;
      closed = true;
      return (closing = (async () => {
        await Promise.allSettled([...pending]);
        try {
          if (retainedUse) {
            const { use, deadline } = retainedUse;
            retainedUse = undefined;
            await custody.release(use, context ?? { deadline });
          }
          try {
            const drained = await Promise.allSettled(
              [...captures.values()].map(({ queried, deadline }) =>
                operations.closeObservation(queried, context ?? { deadline }),
              ),
            );
            const failed = drained.find((result) => result.status === 'rejected');
            if (failed?.status === 'rejected') throw failed.reason;
          } finally {
            await operations.close(context);
          }
        } finally {
          await custody.close();
        }
      })());
    },
  };
}
