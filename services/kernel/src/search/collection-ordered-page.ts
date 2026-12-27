import { createHash, createHmac } from 'node:crypto';
import canonicalize from 'canonicalize';
import { ProblemError } from '../http/problem-error.ts';
import type {
  CollectionWitness,
  OrderedCollectionReader,
  OrderedCollectionRead,
  OrderedCollectionRow,
} from '../library/contract/index.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/contract.ts';
import type { CollectionSelection, openCollectionPage } from './collection-order.ts';
import type { TitleLocator } from './collection-title-window.ts';
import { encodeSearchCursor } from './cursor.ts';
import { scopeOrderedNameKey } from './scope-ordered.ts';
import type { AdmittedSearchRequest } from './service-contract.ts';

type Page = Awaited<ReturnType<typeof openCollectionPage>>;
type Order = AdmittedSearchRequest['sort'];

function changed(): never {
  throw new ProblemError('search_restart_required');
}

/** Keep request text and filter literals out of Members. Presentation and page
 * size still bind the transport cursor, but do not define the derived order. */
export function orderedCollectionIdentity(
  page: Page,
  reader: AccountActor,
  collectionId: string,
  admission: AdmittedSearchRequest,
  observation: string,
  generation: number,
) {
  const { cursors } = page.options;
  const key = cursors.keys.get(cursors.current);
  if (!key || key.byteLength < 32) throw new TypeError('Missing Collection commitment key');
  const { filter, population, text } = admission.bindingRequest;
  const scope = ['search.collection.ordered.v1', cursors.current, collectionId, admission.sort];
  const commitment = createHmac('sha256', key)
    .update(
      canonicalize([scope, reader, filter, population ?? null, admission.spoilerThreshold ?? null, text ?? null])!,
    )
    .digest('base64url');
  const basis = canonicalize([...scope, commitment])!;
  return resumeOrder(page, 'ordered', basis, observation, generation);
}

/** The same anonymous principal can have many independent visits. Commit the
 * complete page request and visit secret before crossing the storage boundary. */
function visitorCommitments(page: Page, nonce: string, collectionId: string, domain: string) {
  const { cursors, binding } = page.options;
  const key = cursors.keys.get(cursors.current);
  if (!key || key.byteLength < 32) throw new TypeError('Missing Collection commitment key');
  if (!/^[0-9a-f]{64}$/.test(nonce)) changed();
  const commit = (purpose: string, values: readonly unknown[]) =>
    createHmac('sha256', key)
      .update(canonicalize([domain, cursors.current, purpose, ...values])!)
      .digest('hex');
  const basis = commit('request', [nonce, collectionId, binding]);
  return { commit, basis };
}

export function visitorCollectionIdentity(
  page: Page,
  nonce: string,
  collectionId: string,
  current: string,
  generation: number,
) {
  const { commit, basis } = visitorCommitments(page, nonce, collectionId, 'search.collection.visit.v1');
  return resumeOrder(page, 'visitor', basis, commit('observation', [basis, current]), generation);
}

export const TITLE_VISIT = 'title-v2';

/** A title cursor names the first unconsumed match. It cannot skip a split
 * support group by replaying the raw scan frontier or a materialized offset. */
export function titleCollectionIdentity(
  page: Page,
  nonce: string,
  collectionId: string,
  current: string,
  generation: number,
) {
  // One replacement slot per visit. The private page and continuation bind
  // the exact publication, release and, for text, live allocation as well.
  const { commit, basis: slot } = visitorCommitments(page, nonce, collectionId, 'search.collection.title.v2');
  const basis = commit('publication', [slot, current, generation]);
  const { cursor, options } = page;
  let at: TitleLocator | null = null;
  let previous: string | null = null;
  if (cursor) {
    const [tag, prior, watermark, terminal, original, occurrence, keyDigest] = cursor.after;
    if (
      cursor.generation !== generation ||
      cursor.indexUuid !== undefined ||
      cursor.after.length !== 7 ||
      tag !== TITLE_VISIT ||
      prior !== basis ||
      typeof watermark !== 'string' ||
      !/^[0-9a-f]{64}\.[1-9][0-9]{0,18}$/.test(watermark) ||
      typeof terminal !== 'string' ||
      routeOf(terminal) === null ||
      typeof original !== 'string' ||
      routeOf(original) === null ||
      typeof occurrence !== 'string' ||
      routeOf(occurrence) === null ||
      typeof keyDigest !== 'string' ||
      !/^[0-9a-f]{64}$/.test(keyDigest)
    )
      changed();
    at = { terminal, original, occurrence, keyDigest };
    previous = watermark;
  }
  return {
    slot,
    basis,
    page: commit('page', [basis, cursor?.after ?? null]),
    at,
    previous,
    next({ terminal, original, occurrence, keyDigest }: TitleLocator, watermark: string) {
      return encodeSearchCursor(
        options.cursors,
        options.binding,
        {
          generation,
          after: [TITLE_VISIT, basis, watermark, terminal, original, occurrence, keyDigest],
        },
        options.now,
      );
    },
  };
}

function resumeOrder(page: Page, mode: 'ordered' | 'visitor', basis: string, observation: string, generation: number) {
  const digest = createHash('sha256')
    .update(canonicalize([basis, observation])!)
    .digest('hex');
  const cursor = page.cursor;
  const identity = { mode, basis, observation, digest, generation };
  if (!cursor) return { ...identity, episode: undefined, count: undefined, delivered: 0, after: null };
  const [tag, episode, count, delivered, after, previous] = cursor.after;
  if (
    cursor.generation !== generation ||
    cursor.after.length !== 6 ||
    tag !== mode ||
    previous !== digest ||
    typeof episode !== 'string' ||
    !episode ||
    typeof after !== 'string' ||
    !after ||
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    typeof delivered !== 'number' ||
    !Number.isSafeInteger(delivered) ||
    delivered <= 0 ||
    delivered >= count ||
    delivered % page.options.limit !== 0
  )
    changed();
  return { ...identity, episode, count, delivered, after };
}

/** Nonnegative finite native scores sort descending by complemented big-endian
 * IEEE bytes. A score of zero always precedes an unscored figure. */
function descending(score: number) {
  if (!Number.isFinite(score) || score < 0) changed();
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleBE(score === 0 ? 0 : score);
  return invert(bytes);
}

function invert(bytes: Buffer) {
  for (let i = 0; i < bytes.length; i++) bytes[i] = bytes[i]! ^ 255;
  return bytes;
}

function orderKey(order: Order, { key, point }: CollectionSelection) {
  if (order === 'relevance') {
    const { id, securityRevision } = point.subject;
    if (typeof key[0] !== 'number' || !Number.isSafeInteger(securityRevision) || securityRevision < 0) changed();
    const revision = Buffer.alloc(8);
    revision.writeBigUInt64BE(BigInt(securityRevision));
    // Put the exact terminal before its revision. The latter is a witness,
    // never a tiebreaker between two different equally relevant Subjects.
    return Buffer.concat([descending(key[0]), Buffer.from(id), revision]);
  }
  const name = scopeOrderedNameKey(point.name);
  if (order === 'name') return name;
  if (order !== 'rating') changed();
  return point.score === null
    ? Buffer.concat([Buffer.of(1), name])
    : Buffer.concat([Buffer.of(0), descending(point.score), name]);
}

/** Read only the immutable score. Every key byte, including the security
 * revision, is checked against current results before projecting a page. */
export function sealedCollectionScores(rows: readonly OrderedCollectionRow[]) {
  const scores = new Map<string, number>();
  for (const { terminal, key } of rows) {
    if (scores.has(terminal) || key.length !== 16 + Buffer.byteLength(terminal)) changed();
    const score = invert(Buffer.from(key.subarray(0, 8))).readDoubleBE();
    if (!Number.isFinite(score) || score < 0) changed();
    scores.set(terminal, score);
  }
  return scores;
}

export function orderedCollectionRows(
  order: Order,
  witnesses: readonly CollectionWitness[],
  rows: readonly CollectionSelection[],
) {
  const pending = new Map(witnesses.map((witness) => [witness.terminal, witness]));
  if (pending.size !== witnesses.length) changed();
  return rows.map((row): OrderedCollectionRow => {
    const terminal = row.point.subject.id;
    const witness = pending.get(terminal) ?? changed();
    pending.delete(terminal);
    return { terminal, original: witness.original, occurrence: witness.occurrence, key: orderKey(order, row) };
  });
}

export async function seekCollectionPage(
  { options }: Page,
  identity: ReturnType<typeof orderedCollectionIdentity>,
  turn: OrderedCollectionRead,
  reader: OrderedCollectionReader,
) {
  const { limit, binding, cursors, now } = options;
  const { episode, count, after, delivered, generation, digest } = identity;
  if (
    !Number.isSafeInteger(turn.count) ||
    turn.count < 0 ||
    !turn.episode ||
    (episode !== undefined && (episode !== turn.episode || turn.count !== count))
  )
    changed();
  const rows = await turn.seek(after, limit, reader);
  if (rows.length !== Math.min(limit, turn.count - delivered) || rows.some((row) => row.terminal === after)) changed();
  const position = delivered + rows.length;
  const next =
    position === turn.count
      ? null
      : await encodeSearchCursor(
          cursors,
          binding,
          {
            generation,
            after: [identity.mode, turn.episode, turn.count, position, rows.at(-1)!.terminal, digest],
          },
          now,
        );
  return { rows, next };
}

export function verifyCollectionPage(
  order: Order,
  rows: readonly OrderedCollectionRow[],
  selected: readonly CollectionSelection[],
) {
  if (rows.length !== selected.length) changed();
  for (const [i, row] of rows.entries()) {
    const current = selected[i]!;
    if (current.point.subject.id !== row.terminal || !orderKey(order, current).equals(row.key)) changed();
  }
}
