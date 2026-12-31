import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withManagementReadSnapshot } from './management-read-connection.ts';
import {
  MAIN_LIFECYCLE_PAGE_SIZE,
  parseMainLifecyclePage,
  parseMainLifecycleRequest,
  type MainLifecyclePage,
  type MainLifecycleReader,
  type MainLifecycleRequest,
} from './main-lifecycle-contract.ts';
import source from './main-lifecycle-source.sql';
import page from './main-lifecycle-page.sql';
import { CommandUnavailableError } from './unavailable.ts';

/** Each Platform account mutation gets its revision under the home census lock.
 * An abort can leave a gap but a later commit cannot appear behind the cursor.
 * Changed rows move forward, coalescing earlier states including old profile data.
 */
export function readMainLifecycle(
  pool: Pool,
  request: MainLifecycleRequest,
  deadline: number,
): Promise<MainLifecyclePage> {
  const cursor = parseMainLifecycleRequest(request);
  if (!cursor) throw new TypeError('Invalid lifecycle checkpoint');
  const { partition, after } = cursor;
  return withManagementReadSnapshot(pool, deadline, async (client) => {
    const home = await nativeSourceQuery(client, source, { partition_no: partition });
    if (!home) throw new CommandUnavailableError('overloaded', partition);
    if (home.writeState !== 'active')
      throw new CommandUnavailableError(home.writeState === 'moved' ? 'moved' : 'fenced', partition);
    const results = await nativeSourceQuery(client, page, {
      partition_no: partition,
      after_revision: BigInt(after),
      page_size: MAIN_LIFECYCLE_PAGE_SIZE + 1,
    });
    // Do not publish a deletion ahead of an accepted write. Return the
    // prefix before the barrier, then retry at the unchanged checkpoint.
    // A terminal account can consume its full Application Data quota.
    // Receive it alone so missing historical evidence never rolls back
    // unrelated updates ahead of it.
    const terminal = results.findIndex((row) => row.state === 'deleted');
    if (terminal === 0 && results[0]!.blocked) throw new CommandUnavailableError('contention', partition);
    const limit = terminal < 0 ? Math.min(MAIN_LIFECYCLE_PAGE_SIZE, results.length) : Math.max(1, terminal);
    // Retain the 32 KiB transport ceiling even for 4096 escaped control
    // characters. Reserve 1 KiB for the closed outer envelope and nonce.
    let bytes = 0;
    let count = 0;
    while (count < limit) {
      bytes += Buffer.byteLength(JSON.stringify(results[count])) + 1;
      if (bytes > 31 * 1024) break;
      count++;
    }
    if (limit && !count) throw new CommandUnavailableError('overloaded', partition);
    if (count < results.length && results[count - 1]!.revision === results[count]!.revision)
      throw new CommandUnavailableError('overloaded', partition);
    const result = parseMainLifecyclePage({
      partition,
      after,
      epoch: home.epoch,
      rows: results.slice(0, count).map(({ blocked: _blocked, ...row }) => row),
      more: results.length > count,
    });
    if (!result) throw new CommandUnavailableError('overloaded', partition);
    return result;
  });
}

/** The private Platform host imports the reader without loading Main SQL. */
export async function advanceMainLifecycle(
  pool: Pool,
  partition: number,
  read: MainLifecycleReader,
  deadline: number,
): Promise<{ after: string; more: boolean }> {
  const { receiveMainLifecycle } = await import('./main-lifecycle-apply.ts');
  return receiveMainLifecycle(pool, partition, read, deadline);
}

export async function mainLifecycleSweep(pool: Pool, read: MainLifecycleReader) {
  const { lifecycleSweep } = await import('./main-lifecycle-sweep.ts');
  return lifecycleSweep(pool, read);
}
