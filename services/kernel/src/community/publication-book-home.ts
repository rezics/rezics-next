import { t } from 'elysia';
import { classifyUnavailability } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { deadlineClient, readItemTypes } from './domain-ports.ts';
import { preparePublicationSubject } from './publication-preparation-subject.ts';
import { observePublicationPlacement } from './publication-preparation.ts';
import type { PublicationDependencies, PublicationReadContext } from './publication.ts';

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
      items: t.Array(t.Object({ realmId: t.String(), title: t.Union([t.String(), t.Null()]) }, closed), {
        maxItems: max,
      }),
    },
    closed,
  ),
]);

export async function readPublicationBookHome(
  deps: PublicationDependencies,
  subjectId: string,
  context: PublicationReadContext,
) {
  const route = routeOf(subjectId);
  if (route === null || context.actor.kind !== 'account') return null;
  try {
    const book = await preparePublicationSubject(deps, subjectId, context);
    if (!book || book.currentId !== subjectId) return null;
    const home = partitionOf(route);
    const start = home * 16;
    const read = () =>
      withBoundedReadOnlyTransaction(deps.pool, context.deadline, async (connection) => {
        const client = deadlineClient(connection, context.deadline);
        if ((await readItemTypes(client, [subjectId])).get(subjectId) !== 'schema:Book') return false as const;
        const state = (
          await client.query<{ generation: string; position: string }>(
            `SELECT a.generation, p.position::text FROM core.partition p
         JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no
         WHERE p.partition_no=$1 AND p.write_state='active'`,
            [home],
          )
        ).rows[0];
        if (!state) return null;
        const rows = (
          await client.query<{ realm_id: string; publication_id: string }>(
            `SELECT realm_id, publication_id FROM community.publication_head
         WHERE subject_id=$1::uuid AND route BETWEEN $2 AND $3 AND verdict='adopt'
         ORDER BY route, realm_id LIMIT 21`,
            [subjectId, start, start + 15],
          )
        ).rows;
        return { state, rows };
      });
    const before = await read();
    if (before === false) return null;
    if (!before || before.rows.length > max) return pending;
    const items: { realmId: string; title: string | null }[] = [];
    const observations = [];
    for (const row of before.rows) {
      const point = await observePublicationPlacement(deps, row.realm_id, subjectId, context);
      if (point && point.item.verdict === 'adopt') {
        items.push({ realmId: point.item.realmId, title: point.item.title });
        observations.push(point);
      }
    }
    for (const point of observations) if (!(await point.current())) return pending;
    if (!(await book.current()) || JSON.stringify(before) !== JSON.stringify(await read())) return pending;
    return { scope: 'same-home', allRealms: 'preparing', state: 'ready', items } as const;
  } catch (error) {
    if (classifyUnavailability(error)) return pending;
    throw error;
  }
}
