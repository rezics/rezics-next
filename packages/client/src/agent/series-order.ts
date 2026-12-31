import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { ChoiceSourceError } from '../reading-sources/page.ts';
import type { BookSource } from '../reading-shelf.ts';
import {
  membership,
  seriesOrderCursor,
  volumeNumber,
  type SeriesIdentity,
  type SeriesItem,
  type SeriesPlacement,
} from './series-contract.ts';
import { compareOrder, links, seekPlacement, seriesPlacement } from './series-evidence.ts';
import { reviewDigest } from './subject-preview.ts';

type PendingOrder = { kind: 'incomplete'; previous: SeriesPlacement; next: string | null };
export type OrderNote = ReturnType<typeof compareOrder> | PendingOrder;

// Bind the opaque Kernel position to one reader and the exact chosen work or edition.
// This comparison detects mixed visits. Native reads still decide visibility.
function binding(accountId: string, language: string, series: SeriesIdentity, item: SeriesItem, cursor: string) {
  const { work, edition, position } = item;
  return reviewDigest([
    accountId,
    language,
    series.subjectId,
    series.revision,
    series.release,
    position,
    work.subjectId,
    work.statementId,
    work.revision,
    work.release,
    edition && [edition.subjectId, edition.statementId, edition.revision, edition.release],
    cursor,
  ]);
}

/** Resume only after matching the exact anchor again. Never infer adjacency from the user's selection. */
export async function readOrder(
  client: KernelClient,
  source: BookSource,
  accountId: string,
  series: SeriesIdentity,
  item: SeriesItem,
  cursor?: string,
): Promise<{ orderNote: OrderNote } | null> {
  const resume = cursor?.slice(65);
  const bind = (native: string) => binding(accountId, source.language, series, item, native);
  if (
    cursor !== undefined &&
    (!Value.Check(seriesOrderCursor, cursor) || !resume || (await bind(resume)) !== cursor.slice(0, 64))
  )
    throw new ChoiceSourceError(409);
  const anchor = await seekPlacement(client, source, series.subjectId, item);
  if (!anchor) return null;
  const { current } = anchor;
  if (!volumeNumber(current)) return { orderNote: null };

  let { neighbor, next } = anchor;
  // Revisit the bounded prefix on resumption too. A newly visible intervening book wins.
  const seen = new Set<string>();
  async function follow(start: string) {
    if (seen.has(start)) throw new ChoiceSourceError(409);
    next = start;
    for (let step = 0; step < 2 && next && !neighbor; step++) {
      seen.add(next);
      const page = await links(client, source, series.subjectId, membership, { cursor: next });
      neighbor = page.links[0];
      next = page.next;
      if (next && seen.has(next)) throw new ChoiceSourceError(409);
    }
  }
  if (!neighbor && next) await follow(next);
  if (!neighbor && next && resume) await follow(resume);
  if (neighbor) {
    const placement = seriesPlacement(neighbor, series.subjectId);
    if (placement && volumeNumber(placement)) return { orderNote: compareOrder(current, placement) };
    // An unreadable or unnumbered neighbor cannot be skipped to manufacture a numbered pair.
    return { orderNote: { kind: 'incomplete', previous: current, next: null } };
  }
  if (!next) return { orderNote: null };
  const token = (await bind(next)) + ':' + next;
  if (cursor === token) throw new ChoiceSourceError(409);
  return { orderNote: { kind: 'incomplete', previous: current, next: token } };
}
