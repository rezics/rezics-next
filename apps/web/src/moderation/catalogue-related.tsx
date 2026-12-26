import { ResourceIdentifier } from '../resource-identifier';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { CATALOGUE_REPORTS_LIMIT, type CatalogueReport, type CatalogueReportKind } from './catalogue-reports-read';
import { ModerationDisclosure } from './presentation';
import { ReportTime, submittedReason } from '../report/submission';
import { isReporterStatusId } from './reporter-status-model';

/** Each report points to its own page-local group. Revision, disposition and evidence stay with each report. */
export function indexCatalogueReports(reports: readonly CatalogueReport[], kind: CatalogueReportKind) {
  const index = new Map<string, readonly CatalogueReport[]>();
  if (reports.length < 2 || reports.length > CATALOGUE_REPORTS_LIMIT) return index;
  // An ambiguous selection could inspect a different row with the same ID.
  if (new Set(reports.map((row) => row.id)).size !== reports.length) return index;
  const groups = new Map<string, CatalogueReport[]>();
  for (const row of reports) {
    if (
      row.target?.kind !== kind ||
      !isReporterStatusId(row.target.id) ||
      !isReporterStatusId(row.id) ||
      ((kind === 'manuscript' || row.revisionId !== null) && !isReporterStatusId(row.revisionId))
    )
      continue;
    const group = groups.get(row.target.id);
    if (group) group.push(row);
    else groups.set(row.target.id, [row]);
  }
  for (const group of groups.values()) {
    if (group.length > 1) for (const report of group) index.set(report.id, group);
  }
  return index;
}

export function RelatedCatalogueReports({
  selected,
  group,
  inspect,
  disabled,
  outcome,
}: {
  selected: CatalogueReport;
  group: readonly CatalogueReport[];
  inspect: (id: string) => void;
  disabled: boolean;
  outcome: (row: CatalogueReport) => string;
}) {
  return (
    <ModerationDisclosure label={m.gapmoddesk_others({ count: String(group.length - 1) })}>
      <ul className="mt-2 max-h-[min(45dvh,26rem)] min-w-0 divide-y overflow-y-auto overscroll-contain px-1 text-sm">
        {group.map((row) =>
          row.id === selected.id ? null : (
            <li key={row.id} className="min-w-0 space-y-2 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{submittedReason(row.reason)}</span>
                <span>{outcome(row)}</span>
                <span className="text-muted-foreground">
                  <ReportTime instant={row.createdAt} />
                </span>
              </div>
              {row.revisionId && selected.revisionId ? (
                <p className="space-x-2">
                  <Badge
                    variant={row.revisionId === selected.revisionId ? 'secondary' : 'outline'}
                    className="h-auto max-w-full whitespace-normal wrap-anywhere"
                  >
                    {row.revisionId === selected.revisionId ? m.gapmoddesk_same() : m.gapmoddesk_different()}
                  </Badge>
                  <ResourceIdentifier
                    label={m.moderation_reported_revision_label()}
                    value={row.revisionId}
                    peers={group.flatMap((item) => (item.revisionId ? [item.revisionId] : []))}
                  />
                </p>
              ) : null}
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-muted-foreground">
                  {m.moderation_queue_details_report_id()}{' '}
                  <ResourceIdentifier
                    label={m.moderation_queue_details_report_id()}
                    value={row.id}
                    peers={group.map((item) => item.id)}
                  />
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  aria-label={m.moderation_workbench_related_case({ id: row.id })}
                  aria-controls="catalogue-inspection"
                  disabled={disabled}
                  onClick={() => inspect(row.id)}
                >
                  {m.moderation_case_open()}
                </Button>
              </div>
            </li>
          ),
        )}
      </ul>
    </ModerationDisclosure>
  );
}
