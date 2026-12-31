import { isDeepStrictEqual } from 'node:util';
import { relationFacetProperty, type FilterDocument, type FilterRelease } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { checkHits, type FactClause } from './disclosure/check.ts';
import { compileFilter } from './filter.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import { collectRetainedUsefulPage } from './useful-page.ts';
import type { PublicFilterCoveragePage } from './public-filter-coverage-page.ts';
import type { SearchHit as NativeSearchHit } from './query.ts';
import type { IndexedSubject, SubjectSource } from './source.ts';
import type { SuggestionResource } from './suggestion-resource.ts';
import { ScopeWork } from './scope-work.ts';
import type { PreparedSearchScope } from './scope-source.ts';
import type { createSearchScopeForService } from './service-scope.ts';

type ScopeRuntime = ReturnType<typeof createSearchScopeForService>;
type SuggestedSubject = { id: string; type: string; labels: Record<string, string> };
type SuggestedPage = { subjects: SuggestedSubject[]; as_of: string };

function notReady(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function restart(): never {
  throw new ProblemError('search_restart_required');
}

function scopeReservation(work: ScopeWork, rawKeys: number) {
  const allowance = work.remaining();
  const remaining = allowance.remaining;
  return {
    rawKeys,
    native: {
      points: remaining.nativePoints,
      witnesses: remaining.witnessKeys,
      rows: remaining.nativeRows,
      bytes: remaining.bytes,
      emptySeeks: remaining.emptySeeks,
    },
    allowance,
  };
}

/** Apply the same current predicate and scope to each ordered native prefix window. */
export async function executeScopedSuggestions(options: {
  readProgress?(callbacks: {
    check(hits: readonly NativeSearchHit[]): Promise<ReadonlyMap<NativeSearchHit, IndexedSubject>>;
    verify(): Promise<void>;
    deliver(values: readonly IndexedSubject[], finish: () => Promise<void>): Promise<SuggestedPage>;
  }): Promise<SuggestedPage>;
  readTerminal?(
    receive: (hits: readonly NativeSearchHit[], exhausted: boolean) => Promise<number>,
  ): Promise<{ finish(): Promise<boolean> } | undefined>;
  readRetained(
    read: (input: {
      coverage: Pick<PublicFilterCoveragePage, 'query' | 'consume' | 'finish'>;
      queried: PublicFilterQueriedObservation;
      prepare(): Promise<void>;
    }) => Promise<SuggestedPage>,
  ): Promise<SuggestedPage>;
  deadline: number;
  limit: number;
  generation: number;
  filter?: FilterDocument;
  resource?: SuggestionResource;
  release: FilterRelease;
  source: SubjectSource;
  currentText: (subject: IndexedSubject) => Promise<boolean>;
  scope?: ScopeRuntime;
  preparedScope?: PreparedSearchScope;
  scopeWork?: ScopeWork;
  readSource<T>(operation: () => Promise<T>): Promise<T>;
  project(subject: IndexedSubject): SuggestedSubject;
  asOf(): Promise<string>;
  freshGeneration(): Promise<number>;
  releaseIsCurrent(): Promise<boolean>;
  complete?(page: SuggestedPage): Promise<void>;
  admitCanonical?(subjects: readonly IndexedSubject[]): Promise<readonly IndexedSubject[]>;
}): Promise<SuggestedPage> {
  if (options.scope && (!options.preparedScope || !options.scopeWork)) notReady();

  const compiled =
    options.preparedScope || !options.filter
      ? undefined
      : compileFilter(options.filter, { prefix: 's', relationOverflow: true });
  const clauses = new Map<string, FactClause>(compiled?.leaves.map((leaf) => [leaf.name, leaf]));
  const overflowProperties = [
    ...new Set(compiled?.leaves.flatMap((leaf) => (leaf.facet === 'statement' ? [leaf.property] : []))),
  ];
  const relationProperties = overflowProperties.filter((property) => relationFacetProperty(options.release, property));
  const hitsById = new Map<string, NativeSearchHit>();

  const check = async (hits: readonly NativeSearchHit[]): Promise<ReadonlyMap<NativeSearchHit, IndexedSubject>> => {
    const { passed, relationRejected, textRejected } = await options.readSource(() =>
      checkHits(options.source, hits, clauses, {
        ...(options.preparedScope || !options.filter
          ? {}
          : { filter: options.filter, relationProperties, bookPrefix: true as const }),
        candidateTermsDeadline: options.deadline,
        currentText: options.currentText,
      }),
    );
    if (relationRejected || textRejected) notReady();
    const acceptedById = new Map(passed.map(({ hit, subject }) => [hit.id, subject]));
    let accepted = new Map(
      hits.flatMap((hit) => {
        const subject = acceptedById.get(hit.id);
        return subject ? [[hit, subject] as const] : [];
      }),
    );
    if (options.scope && options.preparedScope && options.scopeWork) {
      const ids = passed.map(({ subject }) => subject.id);
      const evaluated = await options.readSource(() =>
        options.scope!.evaluate(options.preparedScope!, ids, scopeReservation(options.scopeWork!, ids.length)),
      );
      options.scopeWork.native(options.scope.work(evaluated));
      if (
        evaluated.basis.canonical !== options.preparedScope.basis.canonical ||
        evaluated.values.length !== ids.length ||
        evaluated.progress !== null ||
        evaluated.values.includes('not_proven')
      )
        notReady();
      const acceptedScope = new Set(ids.filter((_, index) => evaluated.values[index] === true));
      accepted = new Map([...accepted].filter(([, subject]) => acceptedScope.has(subject.id)));
    }
    if (options.resource) {
      const candidates = [...accepted];
      const values = await options.readSource(() =>
        options.resource!.evaluate(candidates.map(([, subject]) => subject.id)),
      );
      if (values.length !== candidates.length) notReady();
      accepted = new Map(candidates.filter((_, index) => values[index] === true));
    }
    if (!options.admitCanonical) return accepted;
    const terminals = new Set((await options.admitCanonical([...accepted.values()])).map((subject) => subject.id));
    return new Map([...accepted].filter(([, subject]) => terminals.has(subject.id)));
  };

  function remember(accepted: ReadonlyMap<NativeSearchHit, IndexedSubject>) {
    for (const [hit, subject] of accepted) if (!hitsById.has(subject.id)) hitsById.set(subject.id, hit);
  }

  async function verify(recheck: { hits: readonly NativeSearchHit[]; accepted: ReadonlyMap<string, string> }) {
    const current = await check(recheck.hits);
    if (
      current.size !== recheck.accepted.size ||
      [...current].some(([hit, subject]) => recheck.accepted.get(hit.id) !== subject.id)
    )
      restart();
    return current;
  }
  async function verifyBinding() {
    const revalidate = options.resource?.revalidate;
    if (revalidate) await options.readSource(revalidate);
    if (!(await options.releaseIsCurrent())) restart();
    if ((await options.freshGeneration()) !== options.generation) restart();
  }

  async function complete(
    values: readonly IndexedSubject[],
    finish: () => Promise<void>,
    recheck?: { hits: readonly NativeSearchHit[]; accepted: ReadonlyMap<string, string> },
  ) {
    const response: SuggestedPage = {
      subjects: values.map(options.project),
      as_of: await options.asOf(),
    };
    await options.complete?.(response);

    const shownHits = values.map((subject) => {
      const hit = hitsById.get(subject.id);
      if (!hit) return restart();
      return hit;
    });
    const current = recheck ? await verify(recheck) : await check(shownHits);
    for (const [index, hit] of shownHits.entries()) {
      const subject = current.get(hit);
      if (!subject || !isDeepStrictEqual(options.project(subject), response.subjects[index])) restart();
    }
    await verifyBinding();
    await finish();
    return response;
  }

  if (options.readProgress) {
    const recheck = { hits: [] as NativeSearchHit[], accepted: new Map<string, string>() };
    return options.readProgress({
      async check(hits) {
        const accepted = await check(hits);
        remember(accepted);
        recheck.hits.push(...hits);
        for (const [hit, subject] of accepted) recheck.accepted.set(hit.id, subject.id);
        return accepted;
      },
      async verify() {
        await verify(recheck);
        await verifyBinding();
      },
      deliver: (values, finish) => complete(values, finish, recheck),
    });
  }
  if (options.readTerminal) {
    const hits: NativeSearchHit[] = [];
    const acceptedIds = new Map<string, string>();
    const values = new Map<string, IndexedSubject>();
    let exhausted = false;
    let examined = false;
    const terminal = await options.readTerminal(async (batch, end) => {
      examined = true;
      exhausted = end;
      hits.push(...batch);
      const accepted = await check(batch);
      remember(accepted);
      for (const hit of batch) {
        const subject = accepted.get(hit);
        if (!subject) continue;
        acceptedIds.set(hit.id, subject.id);
        if (values.size < options.limit && !values.has(subject.id)) values.set(subject.id, subject);
      }
      return options.limit - values.size;
    });
    if (terminal) {
      if (!examined || (!exhausted && values.size < options.limit)) notReady();
      return complete(
        [...values.values()],
        async () => {
          if (!(await terminal.finish())) notReady();
        },
        { hits, accepted: acceptedIds },
      );
    }
    if (examined) notReady();
  }
  return options.readRetained(async ({ coverage, queried, prepare }) => {
    const page = await collectRetainedUsefulPage<IndexedSubject>({
      limit: options.limit,
      read: async (size, continuation) => {
        const result = await coverage.query(queried, continuation ? { ...continuation, size } : undefined);
        if (result.status !== 'queried') {
          if (result.status === 'preparing') await prepare();
          notReady();
        }
        queried = result.queried;
        return {
          execution: result.execution,
          hits: result.result.hits,
          window: result.window,
        };
      },
      check: async (hits) => {
        const accepted = await check(hits);
        remember(accepted);
        return accepted;
      },
      canonicalId: (subject) => subject.id,
      consume: ({ execution, consumed }) => coverage.consume(execution, consumed),
    });
    if (page.status === 'preparing') {
      await prepare();
      notReady();
    }

    return complete(page.values, () => coverage.finish());
  });
}
