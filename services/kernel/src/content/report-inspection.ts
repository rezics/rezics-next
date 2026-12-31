import { canInspectOriginal } from './report-restricted-original.ts';
import { routeOf } from '../route/route.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import type { TriageNotes } from './report-triage-schemas.ts';
import notesPage from './report-triage-notes.sql';
import type { Anchored, ReportId } from './model.ts';
import {
  readModerationReportReference,
  readRelatedReportCases,
  readReportActionAdvice,
  readReportTargetInspection,
  type RelatedReportCase,
  type ReportDependencies,
  type ReportReadContext,
  type ReportTargetInspection,
  type ReportView,
} from './reports.ts';

export type ReportInspection = Readonly<{
  reportedRevision: ReportTargetInspection;
  currentTarget: ReportTargetInspection;
  viewer: Readonly<{
    canDismiss: boolean;
    canTakeDown: boolean;
    canRestrictRevision?: true;
    canInspectRestricted?: true;
  }>;
  notes?: TriageNotes;
  relatedCases?: readonly RelatedReportCase[];
}>;

export type InspectedReport = Readonly<{ report: ReportView; inspection: ReportInspection }>;

function sameSource(left: ReportView, right: ReportView): boolean {
  return (
    left.id === right.id &&
    left.triage?.revision === right.triage?.revision &&
    left.triage?.assigneeId === right.triage?.assigneeId &&
    left.triage?.offeredTo === right.triage?.offeredTo &&
    left.transactionId === right.transactionId &&
    left.target.kind === right.target.kind &&
    left.target.id === right.target.id &&
    left.revisionId === right.revisionId &&
    left.reporterId === right.reporterId &&
    left.createdAt === right.createdAt &&
    left.outcome === right.outcome &&
    left.resolvedAt === right.resolvedAt
  );
}

/** One bounded exact report read with independently observed evidence, target
 * context and current command advice. None of the advice authorizes a writer. */
export async function readReportInspection(
  dependencies: ReportDependencies,
  reportId: ReportId,
  context: ReportReadContext,
  includeRelatedCases = false,
): Promise<Anchored<InspectedReport | null>> {
  const selected = await readModerationReportReference(dependencies, reportId, context);
  if (!selected.value) return { ...selected, value: null };
  const target = await readReportTargetInspection(dependencies, selected.value, context);
  const advice = await readReportActionAdvice(dependencies, selected.value, target.current, context);
  const relatedCases =
    includeRelatedCases && target.current.state === 'available'
      ? await readRelatedReportCases(dependencies, reportId, context)
      : undefined;
  const route = routeOf(reportId)!;
  const currentNotes = async () => selected.value?.triage
    ? (
        await moderationReadSnapshot(dependencies.pool, route, context.deadline, (client) =>
          notesPage.run(client, { route, report_id: reportId }),
        )
      ).value.map((row) => {
        if (!row.actor_id || !row.written_at || row.note === null) throw new Error('Incomplete report note');
        return { revision: row.revision, actorId: row.actor_id, writtenAt: row.written_at, text: row.note };
      })
    : [];
  const notes = await currentNotes();
  const inspectRestricted =
    target.reportedRevision.state !== 'available' && (await canInspectOriginal(dependencies, selected.value, context));
  const final = await readModerationReportReference(dependencies, reportId, context);
  // Erasure can remove an older private note without changing the head revision.
  if (!final.value || !sameSource(selected.value, final.value) ||
      (notes.length && JSON.stringify(notes) !== JSON.stringify(await currentNotes())))
    return { ...final, value: null };
  return {
    ...final,
    value: {
      report: final.value,
      inspection: {
        reportedRevision: target.reportedRevision,
        currentTarget: target.current,
        viewer: {
          canDismiss: advice.dismiss,
          ...(inspectRestricted ? { canInspectRestricted: true as const } : {}),
          canTakeDown: advice.takeDown,
          ...(advice.takeDown && target.unrestrictedPostRevision ? { canRestrictRevision: true as const } : {}),
        },
        ...(notes.length ? { notes } : {}),
        ...(relatedCases == null ? {} : { relatedCases }),
      },
    },
  };
}
