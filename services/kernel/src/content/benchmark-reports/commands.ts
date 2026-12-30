import { registerTrash } from '../../command/trash.ts';
import type { BenchmarkReportCommand } from '@rezics/document/benchmark-reports';
import { jsonParameter } from '../../database/json.ts';
import type { AccountActor } from '../../request/access.ts';
import { benchmarkChange, requireChange } from '../benchmark-shared/change.ts';
import { verifySubjects, type Sources } from '../benchmark-shared/disclosure.ts';
import { invalid, missing, query } from '../benchmark-shared/model.ts';
import type { KnowledgeCommandContext } from '../knowledge-model.ts';
import { collectReport } from './ingestion.ts';
import report from './report.sql';
import withdrawReport from './withdraw-report.sql';

export async function changeBenchmarkReport(
  deps: Sources,
  actor: AccountActor,
  owner: string,
  command: BenchmarkReportCommand,
  context: KnowledgeCommandContext,
) {
  const change = await benchmarkChange(deps, actor, owner, command, context);
  const publication = command.kind === 'report' ? (collectReport(command) ?? invalid()) : null;
  const id = command.kind === 'report' ? Bun.randomUUIDv7() : command.id;
  return change.commit(owner, id, {
    async prepare() {
      // A contributor may still withdraw a report after a referenced Subject becomes unavailable.
      if (publication)
        await verifySubjects(
          deps,
          publication.subjectId,
          publication.evidence.results.map((row) => row.releaseId),
          context.deadline,
        );
    },
    async write(tx, route) {
      const db = query<{ id: string }>(tx);
      if (!publication) {
        const item = await registerTrash(tx, { route, ownerId: owner, kind: 'benchmark_report', id });
        if (!(await db(withdrawReport, { id, owner, route, at: item.deletedAt })).rowCount) missing();
        return;
      }
      requireChange(
        await db(report, {
          id,
          owner,
          route,
          subject: publication.subjectId,
          public: publication.public,
          evidence: jsonParameter(publication.evidence),
        }),
      );
    },
  });
}
