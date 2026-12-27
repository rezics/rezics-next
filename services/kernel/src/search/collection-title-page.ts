import { createHash } from 'node:crypto';
import { ProblemError } from '../http/problem-error.ts';
import {
  ORDINARY_COLLECTION_PAGE_LIMIT,
  type CollectionTitleIndex,
  type CollectionWitness,
  type OrderedCollectionRow,
  type VisitorCollectionSource,
} from '../library/contract/index.ts';
import { routeOf } from '../route/contract.ts';
import { CollectionCoverageProgress, openCollectionCoverage } from './collection-coverage.ts';
import type { captureTitlePackets, CollectionSelection } from './collection-order.ts';
import type { titleCollectionIdentity } from './collection-ordered-page.ts';
import type { openTitleWindow, TitleLocator, TitleWindowState } from './collection-title-window.ts';
import { scopeOrderedNameKey } from './scope-ordered.ts';
import type { PublicSearchPage } from './service-contract.ts';

type Input = {
  coverage: Omit<Parameters<typeof openCollectionCoverage>[0], 'previous' | 'title' | 'source'>;
  source: VisitorCollectionSource;
  index: CollectionTitleIndex;
  identity: ReturnType<typeof titleCollectionIdentity>;
  window: Awaited<ReturnType<typeof openTitleWindow>>;
  limit: number;
  capture(batches: readonly (readonly CollectionWitness[])[], display: boolean): ReturnType<typeof captureTitlePackets>;
  project(points: CollectionSelection['point'][], next: string | null): Promise<PublicSearchPage>;
  checkCatalogue(): Promise<void>;
  authorize(requireLive: () => void): Promise<void>;
  settleFailure(error: unknown): never;
};

function changed(): never {
  throw new ProblemError('search_restart_required');
}

function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function digest(key: Uint8Array) {
  return createHash('sha256').update(key).digest('hex');
}

function follows(a: Uint8Array, id: string, b: Uint8Array, previous: string) {
  const difference = Buffer.compare(a, b);
  return difference > 0 || (difference === 0 && id > previous);
}

function locate({ terminal, original, occurrence, key }: OrderedCollectionRow): TitleLocator {
  if (
    !(key instanceof Uint8Array) ||
    !key.length ||
    key.length > 1537 ||
    (key[0] !== 0x73 && !(key[0] === 0x7a && key.length === 1))
  )
    unavailable();
  return { terminal, original, occurrence, keyDigest: digest(key) };
}

function matches(a: TitleLocator | undefined, b: TitleLocator) {
  return (
    !!a &&
    a.terminal === b.terminal &&
    a.original === b.original &&
    a.occurrence === b.occurrence &&
    a.keyDigest === b.keyDigest
  );
}

/** Select only a bounded prefix of the exact title order. A short packet can
 * mean a split group or a denial. Only the source proves exhaustion. */
async function readWindow(input: Input, cut: Awaited<ReturnType<typeof openCollectionCoverage>>) {
  const {
    window: { state },
    identity,
    limit,
    index,
    coverage: { work },
    settleFailure,
  } = input;
  const batches: (readonly TitleLocator[])[] = [];
  let after = state?.after ?? null;
  const retained = state && !state.ready ? state.rows : [];
  if (state?.ready) {
    batches.push(state.rows.slice(0, limit));
    if (state.rows.length > limit) batches.push(state.rows.slice(limit));
  } else {
    let last: OrderedCollectionRow | undefined;
    const advance = async (width: number) => {
      const start = after !== null ? { after } : identity.at && { at: identity.at, keyDigest: identity.at.keyDigest };
      const slice = await index.advance(start, width, work.remaining(), cut.reader).catch(settleFailure);
      work.native(slice.work);
      if (
        slice.witnesses.length > width ||
        (slice.next !== null && (!slice.next || slice.next === after || Buffer.byteLength(slice.next) > 2048))
      )
        unavailable();
      const rows = slice.witnesses.map((row) => {
        const locator = locate(row);
        if (last && !follows(row.key, row.terminal, last.key, last.terminal)) changed();
        last = row;
        return locator;
      });
      batches.push(rows);
      after = slice.next;
      return rows.length;
    };
    const width = ORDINARY_COLLECTION_PAGE_LIMIT;
    const n = await advance(state ? width : Math.min(width, limit + 1));
    // Both disclosure calls admit at most 100 pairs. The full Web window
    // still needs a separate useful lookahead, without a mandatory spill.
    if (!state && after !== null && n === limit && limit === width) await advance(1);
  }

  if (batches.length === 2 && batches[0]!.length !== limit) unavailable();
  const all = [...retained, ...batches.flat()];
  if (
    all.some(
      ({ terminal, original, occurrence }) =>
        routeOf(terminal) === null || routeOf(original) === null || routeOf(occurrence) === null,
    ) ||
    new Set(all.map((row) => row.terminal)).size !== all.length ||
    new Set(all.map((row) => row.occurrence)).size !== all.length
  )
    changed();
  if (identity.at && !matches(all[0], identity.at)) changed();

  const selected = [...retained];
  const points: CollectionSelection['point'][] = [];
  const capture = await input.capture(batches, !state || state.ready);
  let prior: Buffer | undefined;
  for (const [packet, batch] of batches.entries()) {
    const result = capture.packets[packet]!;
    // Compare in source order. Sorting the witnesses to fit a fresh
    // selection would conceal a missed rename or inverted boundary.
    const included = new Set(result.rows.map((row) => row.point.subject.id));
    const passing = batch.filter((row) => included.has(row.terminal));
    if (passing.length !== result.rows.length || (state?.ready && passing.length !== batch.length)) changed();
    for (const [i, row] of passing.entries()) {
      const point = result.rows[i]!.point;
      const key = scopeOrderedNameKey(point.name);
      if (
        point.subject.id !== row.terminal ||
        digest(key) !== row.keyDigest ||
        (prior && !follows(key, row.terminal, prior, points.at(-1)!.subject.id))
      )
        changed();
      prior = key;
      points.push(point);
      selected.push(row);
    }
  }
  if (identity.at && !matches(selected[0], identity.at)) changed();
  const rows = selected.slice(0, limit + 1);
  const extra = rows[limit];
  const ready = !!extra || after === null;
  let response: PublicSearchPage | undefined;
  if (ready && (!state || state.ready)) {
    const next = extra ? await identity.next(extra, cut.watermark) : null;
    response = await input.project(points.slice(0, limit), next);
  }
  await capture.finalize();
  for (const batch of batches)
    work.native(await input.source.prove(batch, work.remaining(), cut.reader).catch(settleFailure));
  await input.checkCatalogue();
  const watermark = await cut.close();
  if (watermark !== cut.watermark) changed();
  return { response, next: { rows, ready, after: ready ? null : after, watermark } };
}

/** A saved page is only an ordered set of locators. The next turn reselects
 * and proves all of them, including the extra hit, before publishing it. */
export async function readTitlePage(input: Input) {
  const { index, source, window, coverage, identity } = input;
  const { state } = window;
  const previous = state?.watermark ?? identity.previous;
  let settling = false;
  async function close(requireLive: () => void) {
    requireLive();
    coverage.work.native(await index.close(coverage.work.remaining()).catch(input.settleFailure));
    await input.authorize(requireLive);
    settling = true;
  }
  async function advance(next: TitleWindowState, requireLive: () => void) {
    await close(requireLive);
    await window.save(next);
    requireLive();
    return { kind: 'advanced', title: true, episode: window.episode, digest: identity.observation } as const;
  }
  try {
    let cut;
    try {
      cut = await openCollectionCoverage({ ...coverage, source, title: index, previous });
    } catch (error) {
      if (!(error instanceof CollectionCoverageProgress)) throw error;
      if (error.watermark === previous) unavailable();
      await input.checkCatalogue();
      const pending = state ?? { rows: [], after: null, ready: false };
      return await advance({ ...pending, watermark: error.watermark }, error.requireLive);
    }
    const { response, next } = await readWindow(input, cut);
    if (!response) return await advance(next, cut.requireLive);
    await close(cut.requireLive);
    if (state) await window.finish(next.watermark);
    cut.requireLive();
    return { kind: 'direct', response } as const;
  } catch (error) {
    if (
      !settling &&
      state &&
      error instanceof ProblemError &&
      (error.code === 'search_restart_required' || error.code === 'stale_cursor')
    ) {
      await window.retire().catch((failure: unknown) => {
        if (!(failure instanceof ProblemError && failure.code === 'stale_cursor')) throw failure;
      });
    }
    throw error;
  }
}
