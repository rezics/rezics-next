import { createHash } from 'node:crypto';
import { ProblemError } from '../http/problem-error.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT } from '../library/contract/collection-page-limits.ts';
import type {
  CollectionTitleIndex,
  CollectionTitleKey,
  CollectionTitleRow,
  VisitorCollectionSource,
} from '../library/contract/index.ts';
import { routeOf } from '../route/contract.ts';
import { CollectionCoverageProgress, openCollectionCoverage } from './collection-coverage.ts';
import type { captureTitlePackets, CollectionSelection } from './collection-order.ts';
import type { titleCollectionIdentity } from './collection-ordered-page.ts';
import type { openTitleWindow, TitleLocator, TitleWindowState } from './collection-title-window.ts';
import type { PublicSearchPage } from './service-contract.ts';

type Input = {
  coverage: Omit<Parameters<typeof openCollectionCoverage>[0], 'previous' | 'title' | 'source'>;
  source: VisitorCollectionSource;
  index: CollectionTitleIndex;
  identity: ReturnType<typeof titleCollectionIdentity>;
  window: Awaited<ReturnType<typeof openTitleWindow>>;
  limit: number;
  capture(batches: readonly (readonly TitleLocator[])[], display: boolean): ReturnType<typeof captureTitlePackets>;
  verify(point: CollectionTitleKey, original: string | null): string | null;
  project(points: CollectionSelection['point'][], next: string | null): Promise<PublicSearchPage>;
  checkCatalogue(): Promise<void>;
  /** Close this index and its source, then reauthorize the visit. */
  authorize(requireLive: () => void, index: CollectionTitleIndex): Promise<void>;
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

function locate({ terminal, original, occurrence, key, proof }: CollectionTitleRow): TitleLocator {
  if (
    !(proof instanceof Uint8Array) ||
    proof.length !== 32 ||
    !(key instanceof Uint8Array) ||
    !key.length ||
    key.length > 1537 ||
    (key[0] !== 0x73 && !(key[0] === 0x7a && key.length === 1))
  )
    changed();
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

type TitleInputs = Awaited<ReturnType<typeof captureTitlePackets>>['packets'][number]['inputs'];

function confirm(input: Input, keys: readonly CollectionTitleRow[], inputs: TitleInputs) {
  if (inputs.length !== keys.length) changed();
  for (const [i, { terminal, label, live }] of inputs.entries()) {
    const key = keys[i]!;
    if (key.terminal !== terminal) changed();
    const name = input.verify(key, label);
    if (live !== undefined && live !== name) changed();
  }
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
  // Only live, disclosed keys enter this request. Windows and cursors keep
  // fixed locators, never the normalized title or its input proof.
  const disclosed: (readonly CollectionTitleRow[])[] = [];
  let last: CollectionTitleKey | undefined;
  function locateBatch(witnesses: readonly CollectionTitleRow[], saved?: readonly TitleLocator[]) {
    if (saved && saved.length !== witnesses.length) changed();
    return witnesses.map((row, i) => {
      const locator = locate(row);
      if (saved && !matches(saved[i], locator)) changed();
      if (last && !follows(row.key, row.terminal, last.key, last.terminal)) changed();
      last = row;
      return locator;
    });
  }
  if (state?.ready) {
    batches.push(state.rows.slice(0, limit));
    if (state.rows.length > limit) batches.push(state.rows.slice(limit));
  } else {
    const advance = async (width: number) => {
      const start = after !== null ? { after } : identity.at && { at: identity.at, keyDigest: identity.at.keyDigest };
      const slice = await index.advance(start, width, work.remaining(), cut.reader).catch(settleFailure);
      work.native(slice.work);
      if (
        slice.witnesses.length > width ||
        (slice.next !== null && (!slice.next || slice.next === after || Buffer.byteLength(slice.next) > 2048))
      )
        unavailable();
      after = slice.next;
      batches.push(locateBatch(slice.witnesses));
      disclosed.push(slice.witnesses);
      return slice.witnesses.length;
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
  for (const [i, batch] of batches.entries()) {
    const packet = capture.packets[i]!;
    if (!state?.ready) confirm(input, disclosed[i]!, packet.inputs);
    let passing = 0;
    for (const row of batch) {
      const point = packet.rows[passing]?.point;
      if (!point || point.subject.id !== row.terminal) {
        if (state?.ready) changed();
        continue;
      }
      passing++;
      selected.push(row);
      points.push(point);
    }
    if (passing !== packet.rows.length) changed();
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
  const closing = await capture.finalize();
  for (const [i, batch] of batches.entries()) {
    if (state?.ready) {
      // The authorized lookup is the final pair proof on replay. Check both
      // private captures against its keys before any page or progress escapes.
      const page = await index.hydrate(batch, work.remaining(), cut.reader).catch(settleFailure);
      work.native(page.work);
      locateBatch(page.witnesses, batch);
      confirm(input, page.witnesses, capture.packets[i]!.inputs);
      confirm(input, page.witnesses, closing[i]!);
    } else {
      confirm(input, disclosed[i]!, closing[i]!);
      work.native(await input.source.prove(batch, work.remaining(), cut.reader).catch(settleFailure));
    }
  }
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
    await input.authorize(requireLive, index);
    settling = true;
  }
  async function advance(next: TitleWindowState, requireLive: () => void) {
    await close(requireLive);
    await window.save(next);
    requireLive();
    return { kind: 'advanced', title: true, episode: window.episode, digest: identity.basis } as const;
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
