import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { ChoiceSourceError, closed, encodeChoiceCursor } from '../reading-sources/page.ts';
import {
  exampleOf,
  membership,
  placement,
  seriesIdentity,
  type SeriesPlacement,
  type SeriesWindow,
} from './series-contract.ts';
import {
  seekPlacement,
  compareOrder,
  links,
  nativeLimit,
  readEvidence,
  readSeries,
  seriesEdition,
  seriesPlacement,
  seriesSource,
} from './series-evidence.ts';
import { reviewDigest } from './subject-preview.ts';

const native = t.String({ minLength: 1, maxLength: nativeLimit });
const continuation = t.Object(
  {
    binding: t.String({ pattern: '^[0-9a-f]{64}$' }),
    series: seriesIdentity,
    members: t.Optional(native),
    previous: t.Optional(placement),
    editions: t.Optional(t.Object({ member: placement, cursor: native }, closed)),
  },
  closed,
);
type Position = Static<typeof continuation>;

function resume(cursor: string, binding: string, seriesId: string) {
  let value: unknown;
  try {
    value = JSON.parse(cursor);
  } catch {
    throw new ChoiceSourceError(400);
  }
  if (
    !Value.Check(continuation, value) ||
    value.binding !== binding ||
    value.series.subjectId !== seriesId ||
    (!value.members && !value.editions) ||
    (value.previous && value.editions)
  )
    throw new ChoiceSourceError(409);
  return value;
}

/** Keep the parent seek until the last edition page. An empty native page can advance either index. */
export async function seriesWindow(client: KernelClient, accountId: string, input: SeriesWindow) {
  const { seriesId, language, cursor } = input;
  const binding = await reviewDigest([accountId, seriesId, language]);
  const state = cursor ? resume(cursor, binding, seriesId) : undefined;
  const source = seriesSource(language);
  const { series } = await readSeries(client, source, seriesId, state?.series);
  const { members, previous, editions } = state ?? {};
  const page = await links(client, source, seriesId, membership, members ? { cursor: members } : {});
  const [row] = page.links;
  const member = row && seriesPlacement(row, seriesId);
  if (editions && (!member || !Value.Equal(member, editions.member))) throw new ChoiceSourceError(409);
  const next = (position: Position) => {
    const token = encodeChoiceCursor(position);
    if (token === cursor) throw new ChoiceSourceError(502);
    return token;
  };
  const advance = (last?: SeriesPlacement) =>
    page.next ? next({ binding, series, members: page.next, ...(last && { previous: last }) }) : null;
  const header = () => readSeries(client, source, seriesId, series);

  if (!member) {
    return {
      ...(await header()),
      rows: [],
      unavailable: row ? 1 : 0,
      orderNote: null,
      editions: null,
      next: advance(row ? undefined : previous),
    };
  }

  const workId = member.work.subjectId;
  const children = await links(client, source, workId, exampleOf, editions ? { cursor: editions.cursor } : {}).catch(
    (error: unknown) => {
      if (error instanceof ChoiceSourceError && [403, 404, 308].includes(error.status)) return null;
      throw error;
    },
  );
  const candidates = (children?.links ?? []).map((link) => seriesEdition(link, member)).filter((item) => item !== null);
  const [work, ...checked] = await readEvidence(client, source, [member, ...candidates]);
  if (!work) {
    if (editions) throw new ChoiceSourceError(409);
    return { ...(await header()), rows: [], unavailable: 1, orderNote: null, editions: null, next: advance() };
  }
  if (!(await seekPlacement(client, source, seriesId, member))) throw new ChoiceSourceError(409);
  const orderNote = compareOrder(previous, member);
  if (orderNote) {
    const boundary = await seekPlacement(client, source, seriesId, orderNote.previous);
    // A newly visible intervening book invalidates the pair. A sparse seek can end before the next row.
    if (!boundary || (!boundary.moreAfterCurrent && !Value.Equal(boundary.orderNote, orderNote)))
      throw new ChoiceSourceError(409);
  }
  const available = checked.filter((item) => item !== null);
  return {
    ...(await header()),
    rows: [work, ...available],
    unavailable: children ? children.links.length - available.length : 1,
    orderNote,
    editions: children ? { continued: !!editions, more: children.next !== null } : null,
    next: children?.next
      ? next({ binding, series, ...(members && { members }), editions: { member, cursor: children.next } })
      : advance(member),
  };
}
