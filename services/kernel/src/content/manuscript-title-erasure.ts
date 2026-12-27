import { retireDiscovery } from './manuscript-discovery-events.ts';
import type { Pool } from 'pg';
import { AccessUnavailableError, LifecycleDeniedError } from '../access/contract/index.ts';
import { CommandUnavailableError, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { deadlineFor } from '../request/deadline.ts';
import { PARTITIONS, ROUTES, partitionOf, routeOf } from '../route/route.ts';
import { shareAccount } from './access-port.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';
import { lockErasureFence } from './erasure-fence.ts';
import page from './manuscript-title-erasure-page.sql';
import placement from './manuscript-title-erasure-placement.sql';
import releaseBook from './manuscript-title-erasure-release-book.sql';
import releaseHome from './manuscript-title-erasure-release-home.sql';
import release from './manuscript-title-erasure-release.sql';
import reserveHome from './manuscript-title-erasure-reserve-home.sql';
import reserve from './manuscript-title-erasure-reserve.sql';
import source from './manuscript-title-erasure-source.sql';
import terminal from './manuscript-title-erasure-terminal.sql';

function route(id: string) {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Invalid manuscript title identity');
  return value;
}

async function lockPlacement(tx: CommandTransaction, editorPartition: number, bookPartition: number) {
  if (editorPartition === bookPartition) return;
  const result = await tx.query(
    placement.sql,
    nativeQueryValues(placement, { editor_partition: editorPartition, book_partition: bookPartition }),
  );
  if (result.rowCount !== 1) throw new AccessUnavailableError('overloaded');
}

/** Record the target partition before reserving the exact editor locator.
 * Each command rechecks the live opening. The subsequent Book writer must
 * still hold the editor account through commit, including on inherited titles.
 */
export async function reserveManuscriptTitleLocator(
  pool: Pool,
  editorId: string,
  catalogueId: string,
  deadline: number,
): Promise<boolean> {
  const bookRoute = route(catalogueId);
  const editorRoute = route(editorId);
  const bookPartition = partitionOf(bookRoute);
  const editorPartition = partitionOf(editorRoute);
  const home = await runCommand(pool, { maintenance: true, partition: bookPartition, deadline }, async (tx) => {
    const input = { route: bookRoute, catalogue_id: catalogueId, editor_partition: editorPartition };
    const result = await tx.query(reserveHome.sql, nativeQueryValues(reserveHome, input));
    return noEffect(result.rowCount === 1);
  });
  if (!home.value) return false;
  const locator = await runCommand(pool, { maintenance: true, partition: editorPartition, deadline }, async (tx) => {
    await lockPlacement(tx, editorPartition, bookPartition);
    try {
      await shareAccount(tx, editorId);
    } catch (error) {
      if (error instanceof LifecycleDeniedError) return noEffect(false);
      throw error;
    }
    if (await lockErasureFence(tx, editorId)) return noEffect(false);
    const input = { route: editorRoute, editor_id: editorId, book_route: bookRoute, catalogue_id: catalogueId };
    const result = await tx.query(reserve.sql, nativeQueryValues(reserve, input));
    return noEffect(result.rowCount === 1);
  });
  return locator.value;
}

/** Re-read the step on the Book writer before removing any private title.
 * The closed editor fence plus account locks on all copy paths make this
 * prefix shrink monotonically. Retrying a committed page cannot restore it.
 */
export async function eraseManuscriptTitlePage(pool: Pool, editorId: string, step: number) {
  const editorRoute = route(editorId);
  const editorPartition = partitionOf(editorRoute);
  const deadline = deadlineFor(120_000);
  const home = { maintenance: true as const, partition: editorPartition, deadline };
  const editor = { route: editorRoute, editor_id: editorId };
  const first = async (tx: CommandTransaction) => {
    const result = await tx.query<{ catalogue_id: string | null }>(
      source.sql,
      nativeQueryValues(source, { ...editor, step: String(step) }),
    );
    if (!result.rows[0]) throw new Error('Title erasure requires the current terminal editor step');
    return result.rows[0].catalogue_id;
  };
  const { value: catalogueId } = await runCommand(pool, home, async (tx) => {
    const id = await first(tx);
    if (id !== null) await markAccountErasureFound(tx, editorId, 'content');
    return noEffect(id);
  });
  if (catalogueId === null) return { more: false, pending: false };
  const bookRoute = route(catalogueId);
  const bookPartition = partitionOf(bookRoute);
  try {
    const { value: exhausted } = await runCommand(pool, { ...home, partition: bookPartition }, async (tx) => {
      await lockPlacement(tx, editorPartition, bookPartition);
      if ((await first(tx)) !== catalogueId) return noEffect(false);
      const input = { route: bookRoute, catalogue_id: catalogueId, editor_id: editorId };
      const { rows } = await tx.query<{ selected: number; cleared: number; head_revision_id: string | null }>(
        page.sql,
        nativeQueryValues(page, input),
      );
      const row = rows[0];
      if (!row || row.selected !== row.cleared) throw new Error('Incomplete manuscript title disposition');
      if (!row.cleared) return noEffect(true);
      if (!row.head_revision_id) throw new Error('Missing manuscript title security revision');
      return {
        value: row.cleared < 25,
        events: [
          ...(await retireDiscovery(tx, catalogueId, true)),
          {
            type: 'com.rezics.content.manuscript.changed.v1',
            subject: catalogueId,
            data: { catalogueId, documentId: catalogueId, revisionId: row.head_revision_id },
          },
        ],
      };
    });
    if (exhausted) {
      await runCommand(pool, home, async (tx) => {
        if ((await first(tx)) === catalogueId) await release.run(tx, { ...editor, catalogue_id: catalogueId });
        return noEffect(null);
      });
    }
  } catch (error) {
    if (error instanceof AccessUnavailableError || error instanceof CommandUnavailableError)
      return { more: true, pending: true };
    throw error;
  }
  return { more: true, pending: false };
}

/** The terminal Book cannot accept new reservations. Consume each visited
 * partition only after its last editor locator has actually been removed.
 */
export async function disposeManuscriptTitleLocators(pool: Pool, catalogueId: string, deadline: () => number) {
  const book = { route: route(catalogueId), catalogue_id: catalogueId };
  const bookPartition = partitionOf(book.route);
  const first = async (tx: CommandTransaction) => {
    const { rows } = await tx.query<{ editor_partition: number | null }>(
      terminal.sql,
      nativeQueryValues(terminal, book),
    );
    if (!rows[0]) throw new Error('Title locator disposal requires an erased Book without remaining editor titles');
    return rows[0].editor_partition;
  };
  const home = { maintenance: true as const, partition: bookPartition };
  const width = ROUTES / PARTITIONS;
  for (;;) {
    const { value: partition } = await runCommand(pool, { ...home, deadline: deadline() }, async (tx) =>
      noEffect(await first(tx)),
    );
    if (partition === null) return;
    const target = { maintenance: true as const, partition, deadline: deadline() };
    const { value: exhausted } = await runCommand(pool, target, async (tx) => {
      await lockPlacement(tx, partition, bookPartition);
      if ((await first(tx)) !== partition) return noEffect(false);
      const input = {
        catalogue_id: catalogueId,
        first_route: partition * width,
        last_route: (partition + 1) * width - 1,
      };
      const result = await tx.query(releaseBook.sql, nativeQueryValues(releaseBook, input));
      return noEffect(result.rowCount !== 25);
    });
    if (exhausted) {
      await runCommand(pool, { ...home, deadline: deadline() }, async (tx) => {
        await releaseHome.run(tx, { ...book, editor_partition: partition });
        return noEffect(null);
      });
    }
  }
}
