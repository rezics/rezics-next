import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import type { Release } from '@rezics/definitions';
import { routeOf } from '../route/route.ts';
import {
  CREDIT_SEARCH_LIMITS,
  creditSearchFromSnapshot,
  currentCreditSearchMatch,
  projectCreditSearch,
  type CreditSearchEntry,
  type CreditSearchIndexProjection,
  type CreditSearchPage,
  type CreditSearchProjection,
  type CreditSearchSource,
  type CreditSearchWitness,
} from '../search/credit-search.ts';
import { SEARCH_IDENTITY_WRITER_CHUNK } from '../search/writer-limits.ts';
import {
  canonicalCreators,
  type CreditCreatorObservation,
  type CreditCreatorSnapshot,
  type PublicCreator,
} from './credit-search-creators.ts';
import { currentReadSnapshot, withIndependentReadSnapshots, withReadTransaction } from './read.ts';
import { readBookIndexCohortHeaders } from './search-source.ts';
import {
  digestOf,
  emptySelectionObservationOf,
  installedLimits,
  readCursor,
  selectedCursorOf,
  sortQualifiers,
  utf8Bytes,
  type WorkHeader,
} from './credit-search-cut.ts';
import {
  creditPlan,
  currentObservation,
  discloseCredits,
  emptyCreditObservations,
  emptyCreditSelections,
  loadReleases,
  exactCredit,
  observationOf,
  parseCredit,
  parsePage,
  publicWorkCut,
  resumeSelection,
  selectedCredits,
  workCut,
  type ParsedCredit,
  type SelectedCredit,
} from './credit-search-selection.ts';

export type CreditSearchReceipt =
  | Readonly<{ state: 'preparing' | 'unsupported' | 'unavailable' | 'incomplete' | 'changed' }>
  | Readonly<{
      state: 'complete';
      workId: string;
      observation: string;
      names: readonly CreditSearchWitness[];
    }>;
export type CreditSearchMatch = 'current' | 'changed' | 'unavailable';

function entriesOf(
  parsed: readonly ParsedCredit[],
  creators: ReadonlyMap<string, PublicCreator>,
  workId: string,
): CreditSearchEntry[] {
  const entries: CreditSearchEntry[] = [];
  for (const credit of parsed) {
    if (credit.overflowQualifiers) {
      entries.push({
        witness: {
          workId,
          statementId: credit.row.candidate_id,
          revision: credit.row.revision,
          release: credit.row.release,
          property: credit.row.property,
          targetId: credit.targetId,
          direction: 'outgoing',
          qualifiers: credit.qualifiers,
          nameRevision: digestOf(['overflow', credit.row.candidate_id]),
        },
        names: [],
        namesComplete: false,
      });
      continue;
    }
    const creator = creators.get(credit.targetId);
    if (!creator) continue;
    entries.push({
      witness: {
        workId,
        statementId: credit.row.candidate_id,
        revision: credit.row.revision,
        release: credit.row.release,
        property: credit.row.property,
        targetId: credit.targetId,
        direction: 'outgoing',
        qualifiers: credit.qualifiers,
        nameRevision: creator.nameRevision,
      },
      names: creator.names,
      namesComplete: creator.namesComplete,
    });
  }
  return entries;
}

/** One dependency meaning for pages, exact witnesses and the whole currentness window. */
async function expandCredits(
  pool: Pool,
  parsed: readonly ParsedCredit[],
  limits: ReturnType<typeof installedLimits>,
  observation?: CreditCreatorObservation,
) {
  const complete = parsed.filter((credit) => !credit.overflowQualifiers);
  const resolved = await canonicalCreators(
    pool,
    complete.map((credit) => credit.targetId),
    limits,
    complete.flatMap((credit) => credit.itemQualifierIds),
    observation,
  );
  if (resolved.state !== 'current') return resolved;
  return {
    state: 'current' as const,
    creators: resolved.creators,
    credits: parsed.filter(
      (credit) =>
        credit.overflowQualifiers ||
        (resolved.creators.has(credit.targetId) && credit.itemQualifierIds.every((id) => resolved.publicIds.has(id))),
    ),
  };
}

/** The identity writer supplies the entire bounded visible credit selection from this snapshot. */
export async function projectSelectedCreditsInSnapshot(
  pool: Pool,
  snapshot: CreditCreatorSnapshot,
  work: WorkHeader,
  rows: readonly SelectedCredit[],
  releases: ReadonlyMap<string, Release>,
): Promise<CreditSearchIndexProjection> {
  const limits = installedLimits(CREDIT_SEARCH_LIMITS);
  const parsed: ParsedCredit[] = [];
  for (const row of rows) {
    const release = releases.get(row.release);
    if (!release) return { state: 'unavailable' };
    const credit = parseCredit(row, release, limits.qualifiersPerCredit);
    if (credit) parsed.push(credit);
  }
  const resolved = await expandCredits(pool, parsed, limits, { snapshot });
  if (resolved.state !== 'current') return { state: resolved.state };
  return creditSearchFromSnapshot(work.id, entriesOf(resolved.credits, resolved.creators, work.id));
}

function creditSearchReader(
  pool: Pool,
  routeKey: Uint8Array | undefined,
  creatorObservation?: CreditCreatorObservation,
) {
  return {
    async page(input) {
      const workId = input.workId;
      if (typeof workId !== 'string' || routeOf(workId) === null) return { state: 'unavailable' };
      const limits = installedLimits(input.limits);
      const after = readCursor(input.after);
      if (after === 'invalid') return { state: 'unavailable' };
      const cut = await workCut(pool, workId);
      if (cut === 'moved' || cut === 'unavailable') return { state: 'unavailable' };
      if (cut.work.visibility !== 'visible' || cut.work.redirect) return { state: 'unavailable' };
      if (!cut.ready) {
        await resumeSelection(pool, cut.work);
        return { state: 'preparing' };
      }
      const plan = await creditPlan(pool, cut.work);
      if (plan === 'unsupported') return { state: 'unsupported' };
      const observation = observationOf(cut);
      if (input.observation !== null && input.observation !== observation)
        return { state: 'current', workId, observation, entries: [], next: null };
      const seek = await selectedCredits(pool, cut.work, plan.properties, after, limits.creditsPerPage + 1);
      if (input.observation === null && after === null && seek.length === 0)
        return {
          state: 'current',
          workId,
          observation: emptySelectionObservationOf(cut),
          entries: [],
          next: null,
        };
      const pageRows = seek.slice(0, limits.creditsPerPage);
      // The lookahead row only proves another page exists. The cursor is the last row returned, because the next
      // seek is strictly after it; a cursor on the lookahead row would skip that credit.
      const next = seek.length > limits.creditsPerPage ? selectedCursorOf(pageRows[pageRows.length - 1]!) : null;
      const visible = await discloseCredits(pool, routeKey, pageRows);
      const parsed = await parsePage(pool, cut.work, visible, plan, limits);
      const creators = await expandCredits(pool, parsed, limits, creatorObservation);
      if (creators.state === 'preparing') return { state: 'preparing' };
      if (creators.state === 'unavailable') return { state: 'unavailable' };
      const entries = entriesOf(creators.credits, creators.creators, workId);
      const page: Extract<CreditSearchPage, { state: 'current' }> = {
        state: 'current',
        workId,
        observation,
        entries,
        next,
      };
      if (utf8Bytes(page) > limits.pageBytes)
        return {
          state: 'current',
          workId,
          observation,
          entries: entries.map((entry) => ({ ...entry, names: [], namesComplete: false })),
          next,
        };
      return page;
    },

    async current(witness, observation) {
      if (witness.direction !== 'outgoing') return 'unavailable';
      const cut = await workCut(pool, witness.workId);
      if (cut === 'moved' || cut === 'unavailable') return 'unavailable';
      if (!currentObservation(cut, observation)) return false;
      const plan = await creditPlan(pool, cut.work);
      if (plan === 'unsupported' || !plan.properties.includes(witness.property)) return false;
      const row = await exactCredit(pool, cut.work, witness.property, witness.statementId);
      if (!row) return false;
      const visible = await discloseCredits(pool, routeKey, [row]);
      if (visible.length !== 1) return false;
      const parsed = await parsePage(pool, cut.work, visible, plan, installedLimits(CREDIT_SEARCH_LIMITS));
      const credit = parsed[0];
      if (!credit || credit.overflowQualifiers) return false;
      if (
        credit.row.revision !== witness.revision ||
        credit.row.release !== witness.release ||
        credit.row.property !== witness.property ||
        credit.targetId !== witness.targetId ||
        !isDeepStrictEqual(sortQualifiers(credit.qualifiers), sortQualifiers(witness.qualifiers))
      )
        return false;
      const creators = await expandCredits(pool, [credit], installedLimits(CREDIT_SEARCH_LIMITS));
      if (creators.state === 'preparing' || creators.state === 'unavailable') return 'unavailable';
      if (creators.credits.length !== 1) return false;
      const creator = creators.creators.get(credit.targetId);
      if (!creator || creator.nameRevision !== witness.nameRevision) return false;
      return creator.names.some((name) => isDeepStrictEqual(name, witness.name));
    },

    async unchanged(workId, observation) {
      const cut = await workCut(pool, workId);
      if (cut === 'moved' || cut === 'unavailable') return false;
      if (emptySelectionObservationOf(cut) === observation) {
        // A truly empty native selection has no foreign creator dependencies.
        // Recheck the exact work and one raw selected key on one fresh snapshot.
        return withReadTransaction(pool, async () => {
          const current = await workCut(pool, workId);
          if (
            current === 'moved' ||
            current === 'unavailable' ||
            !publicWorkCut(current) ||
            emptySelectionObservationOf(current) !== observation
          )
            return false;
          const plan = await creditPlan(pool, current.work);
          return (
            plan !== 'unsupported' && (await selectedCredits(pool, current.work, plan.properties, null, 1)).length === 0
          );
        });
      }
      if (!currentObservation(cut, observation)) return false;
      const plan = await creditPlan(pool, cut.work);
      if (plan === 'unsupported') return false;
      const limits = installedLimits(CREDIT_SEARCH_LIMITS);
      const seek = await selectedCredits(
        pool,
        cut.work,
        plan.properties,
        null,
        limits.pages * limits.creditsPerPage + 1,
      );
      const window = seek.slice(0, limits.pages * limits.creditsPerPage);
      const visible = await discloseCredits(pool, routeKey, window);
      const parsed = await parsePage(pool, cut.work, visible, plan, limits);
      const creators = await expandCredits(pool, parsed, limits, creatorObservation);
      if (creators.state !== 'current') return false;
      const later = await workCut(pool, workId);
      return (
        later !== 'moved' && later !== 'unavailable' && observationOf(later) === observation && publicWorkCut(later)
      );
    },
  } satisfies CreditSearchSource;
}

/** Native CreditSearchSource. Pages admit selected outgoing credits before nested creator expansion. */
export function createCreditSearchSource(pool: Pool, routeKey?: Uint8Array): CreditSearchSource {
  const reader = creditSearchReader(pool, routeKey);
  const indexReader = creditSearchReader(pool, routeKey, { indexReplay: true });
  const source: CreditSearchSource = {
    ...reader,
    projectForIndex: (workId) => projectCreditSearch(indexReader, workId),
    async confirmEmptyBookForIndex(origin, partition, workId, opening) {
      // Decorators own their credit semantics. Only this producer can reuse a cut from its Pool.
      if (this !== source || origin !== pool || currentReadSnapshot(pool)) return;
      return withIndependentReadSnapshots(
        async () => opening,
        async (first) => (await emptyCreditObservations(pool, partition, [workId])).get(workId) === first,
      );
    },
    async confirmEmptyBookIndexCohort(origin, openings) {
      if (this !== source || origin !== pool || currentReadSnapshot(pool)) return;
      return withReadTransaction(pool, async (client) => {
        const accepted = new Set<string>();
        const selection = await readBookIndexCohortHeaders(client, [...openings.keys()]);
        if (!selection?.cuts.length) return accepted;
        const releases = await loadReleases(
          client,
          selection.cuts.flatMap(({ work }) => (work.currentRelease ? [work.currentRelease] : [])),
        );
        const current = await emptyCreditSelections(client, null, selection.cuts, releases);
        for (const [id, opening] of openings) if (current.get(id) === opening) accepted.add(id);
        return accepted;
      });
    },
    async projectEmptyForIndex(partition, workIds) {
      const projections = new Map<string, CreditSearchIndexProjection>();
      if (!workIds.length || workIds.length > SEARCH_IDENTITY_WRITER_CHUNK || currentReadSnapshot(pool))
        return projections;
      return withIndependentReadSnapshots(
        () => emptyCreditObservations(pool, partition, workIds),
        async (initial) => {
          if (!initial.size) return projections;
          const rechecked = await emptyCreditObservations(pool, partition, [...initial.keys()]);
          for (const [id, observation] of initial)
            projections.set(
              id,
              rechecked.get(id) === observation ? { state: 'complete', names: [] } : { state: 'restart' },
            );
          return projections;
        },
      );
    },
  };
  return source;
}

/** Search paging stays the owner; this maps restart onto changed for native receiving. */
export async function receiveCreditSearch(source: CreditSearchSource, workId: string): Promise<CreditSearchReceipt> {
  const projection = await projectCreditSearch(source, workId);
  if (projection.state === 'restart') return { state: 'changed' };
  if (projection.state === 'complete') return projection;
  return { state: projection.state };
}

export async function receiveCreditSearchMatch(
  source: CreditSearchSource,
  projection: CreditSearchProjection,
  matched: CreditSearchWitness,
): Promise<CreditSearchMatch> {
  const result = await currentCreditSearchMatch(source, projection, matched);
  return result === 'restart' ? 'changed' : result;
}
