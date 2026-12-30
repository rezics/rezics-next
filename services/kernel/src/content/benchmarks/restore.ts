import { consumeTrash, type TrashContext, type TrashItem } from '../../command/trash.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { benchmarkChange, requireChange } from '../benchmark-shared/change.ts';
import { verifySubjects } from '../benchmark-shared/disclosure.ts';
import { missing, query } from '../benchmark-shared/model.ts';
import { verify } from './disclosure.ts';
import type { Version } from './model.ts';
import lock from './lock.sql';
import target from './restore-target.sql';
import entry from './restore-entry.sql';
import version from './restore-version.sql';
import reportTarget from '../benchmark-reports/restore-target.sql';
import report from '../benchmark-reports/restore-report.sql';

type Target = Pick<Version, 'owner_id' | 'info' | 'tasks'> & { release_id: string | null; opponent_id: string | null };
type Report = { subject_id: string; evidence: { results: { releaseId: string }[] } };

/** Re-establish the original publication checks and lock an entry's containing version. */
export async function restoreBenchmark(item: TrashItem, ctx: TrashContext) {
  const { id, route, ownerId: owner, parentId: parent, kind, deletionId } = item;
  const { actor, deadline, pool } = ctx;
  const address = { id, route, owner };
  const command = { kind: 'restore', ...address, parent, deletionId };
  const change = await benchmarkChange(ctx, actor, owner, command, ctx);
  if (kind === 'benchmark_report') {
    return change.commit(owner, id, {
      async prepare() {
        const source = await withReadTransaction(
          pool,
          async (tx) => (await query<Report>(tx)(reportTarget, address)).rows[0],
          deadline,
        );
        if (!source) missing();
        await verifySubjects(
          ctx,
          source.subject_id,
          source.evidence.results.map((row) => row.releaseId),
          deadline,
        );
      },
      async write(tx) {
        requireChange(await query(tx)(report, address));
        if (!(await consumeTrash(tx, item))) missing();
      },
    });
  }
  const source = await withReadTransaction(
    pool,
    async (tx) => (await query<Target>(tx)(target, { ...address, parent })).rows[0],
    deadline,
  );
  if (!source) missing();
  const releases = [source.release_id, source.opponent_id].filter((s): s is string => !!s);
  return change.commit(source.owner_id, parent ?? id, {
    prepare: () => verify(ctx, source.info, source.tasks, releases, deadline),
    async write(tx) {
      if (parent) {
        requireChange(await query(tx)(lock, { id: parent, route }));
        requireChange(await query(tx)(entry, { version: parent, owner, id }));
      } else requireChange(await query(tx)(version, address));
      if (!(await consumeTrash(tx, item))) missing();
    },
  });
}
