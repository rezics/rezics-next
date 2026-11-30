import { isDeepStrictEqual } from 'node:util';
import { classifyUnavailability, requireAccessDeadline } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { deadlineClient } from './domain-ports.ts';
import { preparePublicationSubject } from './publication-preparation-subject.ts';
import { observePublicationPlacement } from './publication-preparation.ts';
import {
  decodePublicationInventoryCursor,
  encodePublicationInventoryCursor,
  provePublicationInventoryPage,
  publicationInventoryCursorBinding,
  PUBLICATION_INVENTORY_OBSERVATIONS,
} from './publication-subject-inventory-page.ts';
import type { PublicationDependencies, PublicationReadContext } from './publication.ts';

const observationsInFlight = 4;
type WorkCut = { node: string; epoch: number; generation: string; position: string };
type Candidate = { realmId: string; seekKey: string };

/** The authoritative installation and live coverage owner must supply this proof. */
export type PublicationInventoryCoverage = Readonly<{
  generation: string;
  current(): Promise<boolean>;
}>;

async function readWorkCut(client: AccessClient, partition: number): Promise<WorkCut | null> {
  const result = await client.query<WorkCut>(
    `SELECT p.node,p.epoch,a.generation,p.position::text
     FROM core.partition p
     JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no
     WHERE p.partition_no=$1 AND p.write_state='active'`,
    [partition],
  );
  return result.rows[0] ?? null;
}

async function mapSelected<T, U>(rows: readonly T[], read: (row: T) => Promise<U>): Promise<U[]> {
  const result: U[] = [];
  for (let offset = 0; offset < rows.length; offset += observationsInFlight)
    result.push(...(await Promise.all(rows.slice(offset, offset + observationsInFlight).map(read))));
  return result;
}

/** Private inventory preparation. No transport is bound to this reader. */
export async function readPublicationSubjectInventory(
  deps: PublicationDependencies & { tokens: KeyRing },
  subjectId: string,
  context: PublicationReadContext,
  coverage: PublicationInventoryCoverage | null,
  cursor?: string,
) {
  const { actor, deadline } = context;
  const route = routeOf(subjectId);
  if (actor.kind !== 'account' || route === null) return { kind: 'denied' } as const;
  requireAccessDeadline(deadline);
  const languages = [...(context.languages ?? [])];
  const subject = await preparePublicationSubject(deps, subjectId, context);
  if (!subject || subject.currentId !== subjectId) return { kind: 'denied' } as const;
  if (!coverage) return { kind: 'preparing' } as const;
  const generation = coverage.generation;
  if (!(await coverage.current())) return { kind: 'stale' } as const;

  const partition = partitionOf(route);
  const selected = await withBoundedReadOnlyTransaction(deps.pool, deadline, async (connection) => {
    const client = deadlineClient(connection, deadline);
    const cut = await readWorkCut(client, partition);
    if (!cut) return { kind: 'stale' } as const;
    const binding = publicationInventoryCursorBinding(actor, subjectId, `${generation}:${cut.generation}`, languages);
    const continuation =
      cursor === undefined ? null : await decodePublicationInventoryCursor(deps.tokens, binding, cursor, deps.clock());
    if (cursor !== undefined && !continuation) return { kind: 'invalid-cursor' } as const;
    if (continuation && continuation.epoch !== cut.epoch) return { kind: 'stale' } as const;
    const { rows } = await client.query<Candidate>(
      `SELECT realm_id::text AS "realmId",seek_key::text AS "seekKey"
       FROM community.publication_subject_candidate
       WHERE route=$1 AND subject_id=$2 AND seek_key>COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000')
       ORDER BY seek_key LIMIT ${PUBLICATION_INVENTORY_OBSERVATIONS + 1}`,
      [route, subjectId, continuation?.seekKey ?? null],
    );
    return { kind: 'selected', cut, binding, rows } as const;
  });
  if (selected.kind !== 'selected') return selected;

  const undetermined = { kind: 'undetermined' } as const;
  try {
    const observations = await mapSelected(
      selected.rows.slice(0, PUBLICATION_INVENTORY_OBSERVATIONS),
      async ({ realmId, seekKey }) => {
        const point = await observePublicationPlacement(deps, realmId, subjectId, context);
        return point ? { ...point, seekKey } : null;
      },
    );
    const visible = observations.filter((row) => row !== null);
    // The disclosed lookahead carries exactly the same native authority as any returned row.
    const current = await mapSelected(visible, (row) => row.current());
    if (current.some((valid) => !valid)) return undetermined;
    if (!(await subject.current()) || !(await coverage.current()) || coverage.generation !== generation)
      return { kind: 'stale' } as const;
    const workCut = await withBoundedReadOnlyTransaction(deps.pool, deadline, (connection) =>
      readWorkCut(deadlineClient(connection, deadline), partition),
    );
    if (
      !isDeepStrictEqual(workCut, selected.cut) ||
      context.actor.kind !== 'account' ||
      !isDeepStrictEqual(
        publicationInventoryCursorBinding(
          context.actor,
          subjectId,
          `${generation}:${selected.cut.generation}`,
          context.languages ?? [],
        ),
        selected.binding,
      )
    )
      return { kind: 'stale' } as const;
    const page = provePublicationInventoryPage(visible, selected.rows.length <= PUBLICATION_INVENTORY_OBSERVATIONS);
    if (page.kind === 'undetermined') return page;
    const next =
      page.anchor === null
        ? null
        : await encodePublicationInventoryCursor(
            deps.tokens,
            selected.binding,
            { epoch: selected.cut.epoch, seekKey: page.anchor },
            deps.clock(),
          );
    requireAccessDeadline(deadline);
    return {
      kind: 'private-page',
      items: page.rows.map(({ item }) => item),
      components: [...subject.components, ...page.rows.map(({ component }) => component)],
      next,
    } as const;
  } catch (error) {
    if (classifyUnavailability(error)) return undetermined;
    throw error;
  }
}
