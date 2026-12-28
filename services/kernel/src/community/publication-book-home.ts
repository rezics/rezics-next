import { t } from 'elysia';
import { classifyUnavailability } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { deadlineClient, readItemTypes } from './domain-ports.ts';
import page from './publication-book-home-page.sql';
import partition from './publication-book-home-state.sql';
import { preparePublicationSubject } from './publication-preparation-subject.ts';
import { observePublicationPlacement } from './publication-preparation.ts';
import { publicationInventoryCursorBinding } from './publication-subject-inventory-page.ts';
import { PublicationCursorError, type PublicationDependencies, type PublicationReadContext } from './publication.ts';

const closed = { additionalProperties: false };
const max = 20;
const common = { scope: t.Literal('same-home'), allRealms: t.Literal('preparing') };
const pending = { scope: 'same-home', allRealms: 'preparing', state: 'preparing' } as const;
// Keep the wire shape independent of internal partition and raw candidate state.
export const PublicationBookHomeSchema = t.Union([
  t.Object({ ...common, state: t.Literal('preparing') }, closed),
  t.Object(
    {
      ...common,
      state: t.Literal('ready'),
      next: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
      items: t.Array(t.Object({ realmId: t.String(), title: t.Union([t.String(), t.Null()]) }, closed), {
        maxItems: max,
      }),
    },
    closed,
  ),
]);

export async function readPublicationBookHome(
  deps: PublicationDependencies & { tokens: KeyRing },
  subjectId: string,
  context: PublicationReadContext,
  cursor?: string,
) {
  const route = routeOf(subjectId);
  if (route === null || context.actor.kind !== 'account') return null;
  try {
    const book = await preparePublicationSubject(deps, subjectId, context);
    if (!book || book.currentId !== subjectId) return null;
    const home = partitionOf(route);
    const start = home * 16;
    const binding = {
      ...publicationInventoryCursorBinding(context.actor, subjectId, String(home), context.languages ?? []),
      route: 'community.publication.book_same_home',
    };
    const continuation =
      cursor === undefined ? null : await decodeListCursor(deps.tokens, binding, cursor, deps.clock());
    if (continuation && !continuation.ok) throw new PublicationCursorError(continuation.reason);
    let afterRoute = start - 1;
    let afterRealm = '00000000-0000-0000-0000-000000000000';
    if (continuation) {
      const [generation, realm] = continuation.after;
      const key = typeof realm === 'string' ? routeOf(realm) : null;
      if (
        continuation.after.length !== 2 ||
        typeof generation !== 'string' ||
        typeof realm !== 'string' ||
        key === null ||
        partitionOf(key) !== home
      )
        throw new PublicationCursorError('invalid');
      afterRoute = key;
      afterRealm = realm;
    }
    const read = () =>
      withBoundedReadOnlyTransaction(deps.pool, context.deadline, async (connection) => {
        const client = deadlineClient(connection, context.deadline);
        if ((await readItemTypes(client, [subjectId])).get(subjectId) !== 'schema:Book') return false as const;
        const state = await partition.run(client, { home });
        if (!state) return null;
        if (continuation && (continuation.epoch !== state.epoch || continuation.after[0] !== state.generation))
          throw new PublicationCursorError('stale');
        const rows = await page.run(client, {
          subject: subjectId,
          firstRoute: start,
          lastRoute: start + 15,
          afterRoute,
          afterRealm,
        });
        return { state, rows };
      });
    const before = await read();
    if (before === false) return null;
    if (!before) return pending;
    const items: { realmId: string; title: string | null }[] = [];
    const observations = [];
    for (const row of before.rows.slice(0, max)) {
      const point = await observePublicationPlacement(deps, row.realm_id, subjectId, context);
      if (point && point.item.verdict === 'adopt') {
        items.push({ realmId: point.item.realmId, title: point.item.title });
        observations.push(point);
      }
    }
    for (const point of observations) if (!(await point.current())) return pending;
    if (!(await book.current()) || JSON.stringify(before) !== JSON.stringify(await read())) return pending;
    // Advance over examined keys even if none of their Realm identities may be disclosed.
    const next =
      before.rows.length > max
        ? await encodeListCursor(
            deps.tokens,
            binding,
            {
              epoch: before.state.epoch,
              after: [before.state.generation, before.rows[max - 1]!.realm_id],
            },
            deps.clock(),
          )
        : null;
    return { scope: 'same-home', allRealms: 'preparing', state: 'ready', items, next } as const;
  } catch (error) {
    if (classifyUnavailability(error)) return pending;
    throw error;
  }
}
