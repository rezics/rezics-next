import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { openSubjectPage } from './subject-page-progress.ts';
import type { PublicFilterConsumerJob, PublicSuggestionCaptureInput } from './public-filter-consumer-contract.ts';
import { readPublicSearchPage, type DefaultPublicFilterRuntime } from './public-runtime.ts';
import type { IndexedSubject } from './source.ts';
import type { SearchHit } from './query.ts';

/** A residual predicate can reject an arbitrarily long run. Keep the original PIT, never a
 * public cursor, and advance only at FINAL. An interrupted request cannot publish a short page.
 */
export async function readScopedSuggestionPage<T>(options: {
  pool: Pool;
  runtime: DefaultPublicFilterRuntime;
  context: { deadline: number };
  plan: PublicSuggestionCaptureInput & { pageSize: number };
  individualMembership?: true;
  release: string;
  binding: unknown;
  viewer?: string;
  prepare?: (job: PublicFilterConsumerJob) => Promise<void>;
  check(hits: readonly SearchHit[]): Promise<ReadonlyMap<SearchHit, IndexedSubject>>;
  verify(): Promise<void>;
  deliver(values: readonly IndexedSubject[], finish: () => Promise<void>): Promise<T>;
  readSource<R>(operation: () => Promise<R>): Promise<R>;
  readIndex<R>(operation: () => Promise<R>): Promise<R>;
}): Promise<T> {
  const { pool, runtime, context, plan, release, binding, readSource, readIndex } = options;
  const pending = await readSource(() =>
    openSubjectPage(pool, context.deadline, { plan, release, binding }, plan.pageSize, false, true),
  );
  const continuation = pending.prior?.continuation;
  if (options.viewer) pending.track(options.viewer);
  const check = (hits: readonly SearchHit[]) => {
    for (const hit of hits) pending.track(hit.id);
    return options.check(hits);
  };
  try {
    const capture = continuation
      ? undefined
      : await readIndex(() => runtime.bindRequest({ plan, snapshot: 'pit' }, context));
    const operations =
      capture?.operations ?? (await readIndex(() => runtime.resumeRequest(continuation!.queried, context)));
    try {
      const result = await readIndex(() =>
        readPublicSearchPage<IndexedSubject>({
          operations,
          context,
          plan,
          snapshot: 'pit',
          ...(capture && { capture: capture.capture }),
          ...(options.prepare && { prepare: options.prepare }),
          ...(continuation && { continuation }),
          check,
          canonicalId: (subject) => subject.id,
          pendingPage: {
            ids: pending.prior?.ids ?? [],
            ...(options.individualMembership && { singleWindow: true as const }),
            ...(pending.complete && { complete: pending.complete }),
            async restore(hits) {
              const current = await check(hits);
              return hits.map((hit) => {
                const subject = current.get(hit);
                if (!subject || subject.id !== hit.id) throw new ProblemError('search_restart_required');
                return subject;
              });
            },
            async checkpoint(next, values) {
              const settlement = await readSource(() =>
                pending.checkpoint(
                  next,
                  values.map(({ id }) => id),
                ),
              );
              await options.verify();
              return settlement;
            },
          },
        }),
      );
      try {
        return await options.deliver(result.page.values, async () => {
          await result.finalize();
          // The only public success is terminal, even when more native rows exist.
          await result.release();
        });
      } finally {
        await result.dispose();
      }
    } finally {
      await operations.close();
    }
  } catch (error) {
    if (pending.prior && error instanceof ProblemError && error.code === 'search_restart_required')
      await readSource(pending.discard);
    throw error;
  }
}
