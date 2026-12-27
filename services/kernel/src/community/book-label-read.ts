import { isDeepStrictEqual } from 'node:util';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { REALM_BOOK_LABEL_LIMIT, type RealmBookLabelPage, type RealmBookLabelQuery } from './contract/book-labels.ts';
import { accessCheck, admitGroup, loadRelatedIdentities, readSubjectSummaryObservation } from './domain-ports.ts';
import { withManagementReadSnapshot } from './management-read-connection.ts';
import { prepareRealmHeadRead } from './realm-read.ts';
import type { RealmDependencies } from './realm.ts';
import books from './book-label-books.sql';
import concepts from './book-label-concepts.sql';
import exact from './book-label-read.sql';

export const READ_BOOK_LABELS_ACTION = 'realm:read_book_labels';

type Candidate = { id: string; decisionId: string | null; endorsed: boolean };
const first = '00000000-0000-0000-0000-000000000000';

/** One pair also prepares an endorsement when neither the Realm nor any catalogue
 * has selected it. Neither a withdrawal nor a missing row is opposition. */
async function windowAt(
  client: AccessClient,
  route: number,
  realm: string,
  query: RealmBookLabelQuery,
  after: string,
): Promise<Candidate[]> {
  const { property, bookId, conceptId } = query;
  if (bookId && conceptId) {
    const head = await exact.run(client, { route, realm, property, book: bookId, concept: conceptId });
    return [{ id: conceptId, decisionId: head?.decisionId ?? null, endorsed: head?.endorsed === true }];
  }
  const page = bookId ? concepts : books;
  const rows = await page.run(client, {
    route,
    realm,
    property,
    anchor: bookId ?? conceptId!,
    after,
    limit: REALM_BOOK_LABEL_LIMIT + 1,
  });
  return rows.map((row) => ({ ...row, endorsed: true }));
}

export async function readRealmBookLabels(
  deps: RealmDependencies,
  actor: AccountActor,
  realmId: string,
  query: RealmBookLabelQuery,
  context: { deadline: number; languages: readonly string[] },
): Promise<RealmBookLabelPage> {
  if (!actor.scopes.includes('realm:read')) throw new ProblemError('forbidden');
  const { property, bookId, conceptId, cursor } = query;
  const anchor = bookId ?? conceptId;
  const point = !!bookId && !!conceptId;
  const route = routeOf(realmId);
  if (!anchor || route === null || (cursor !== undefined && point)) throw new ProblemError('invalid_request');
  const { deadline } = context;
  const realm = { route, id: realmId };
  const binding: ListCursorBinding = {
    route: 'community.realm.book-labels',
    viewer: actor.accountId,
    query: { realmId, property, bookId: bookId ?? null, conceptId: conceptId ?? null },
  };
  const keys = { current: 1, keys: new Map([[1, deps.routeKey]]) };
  let after = first;
  let epoch: number | undefined;
  if (cursor !== undefined) {
    const decoded = await decodeListCursor(keys, binding, cursor, deps.clock());
    if (!decoded.ok) throw new ProblemError('invalid_cursor');
    const [key] = decoded.after;
    if (decoded.after.length !== 1 || typeof key !== 'string' || routeOf(key) === null)
      throw new ProblemError('invalid_cursor');
    epoch = decoded.epoch;
    after = key;
  }

  // A sparse page advances by the last raw candidate. Recheck the same fixed seek
  // after releasing Semantic, including the probe and the empty/withdrawn case.
  async function observe(finalIds?: string[]) {
    const read = await prepareRealmHeadRead(deps, actor, realm, deadline);
    const manage =
      finalIds && (await accessCheck(deps.access, actor, 'realm:manage', realm, { pool: deps.pool, deadline }));
    return withManagementReadSnapshot(deps.pool, deadline, async (client) => {
      const time = await mintReadTime(client, deps.clock);
      try {
        const home = await readPartition(client, partitionOf(realm.route));
        if (!home || home.writeState !== 'active') throw new ProblemError('partition_unavailable');
        const head = await read(client, time);
        if (!head) throw new ProblemError('not_found');
        if (epoch !== undefined && home.epoch !== epoch) throw new ProblemError('stale_cursor');
        const rows = await windowAt(client, realm.route, realmId, query, after);
        const canManage = !!manage && head.ownership_state === 'owned' && (await manage(client, time));
        const identities = finalIds && (await loadRelatedIdentities(client, finalIds));
        return { head, epoch: home.epoch, rows, canManage, identities };
      } finally {
        releaseOperationalTime(time);
      }
    });
  }
  const before = await observe();
  epoch = before.epoch;
  const selected = before.rows.slice(0, REALM_BOOK_LABEL_LIMIT);
  const ids = [anchor, ...selected.map((row) => row.id)];
  const subjects = await readSubjectSummaryObservation(
    { pool: deps.pool, access: deps.access, routeKey: deps.routeKey, actor, deadline },
    ids,
    { languages: context.languages },
  );
  if (!(await subjects.current())) throw new AccessUnavailableError('contention');
  const current = await observe(ids);
  const { head, canManage } = current;
  if (before.head.head_revision_id !== head.head_revision_id || !isDeepStrictEqual(before.rows, current.rows))
    throw new AccessUnavailableError('contention');
  function subject(id: string, type: string) {
    const source = current.identities?.get(id);
    const summary = subjects.summaries.get(id);
    if (source?.visibility !== 'visible' || source.redirect || summary?.id !== id || summary.type !== type) return null;
    return { id, label: summary.label?.value ?? null };
  }
  const origin = subject(anchor, bookId ? 'schema:Book' : 'skos:Concept');
  if (!origin) throw new ProblemError('not_found');
  const items: RealmBookLabelPage['items'] = [];
  for (const { id, endorsed, decisionId } of selected) {
    const target = subject(id, bookId ? 'skos:Concept' : 'schema:Book');
    if (target) items.push({ target, endorsed, decisionId: endorsed || canManage ? decisionId : null });
  }
  if (point && !items.length) throw new ProblemError('not_found');
  const next =
    before.rows.length > selected.length
      ? await encodeListCursor(keys, binding, { epoch, after: [selected.at(-1)!.id] }, deps.clock())
      : null;
  await admitGroup({
    ...deps,
    access: () => deps.access,
    actor,
    group: 'realm_book_labels',
    clientAction: READ_BOOK_LABELS_ACTION,
    deadline,
  });
  return {
    realm: {
      id: realmId,
      title: head.title,
      address: head.address,
      visibility: head.visibility === 'public' ? 'public' : 'protected',
      head: head.head_revision_id,
    },
    canManage,
    property,
    anchor: origin,
    direction: bookId ? 'concepts' : 'books',
    items,
    next,
  };
}
