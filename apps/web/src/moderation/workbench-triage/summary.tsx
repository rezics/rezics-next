import { Badge } from '@rezics/ui/shadcn/badge';
import { m } from '../../paraglide/messages.js';
import type { WorkbenchCase } from '../workbench-queue/read';
import {
  workbenchTriageOutcome,
  workbenchTriageReason,
  workbenchTriageTargetKind,
  workbenchTriageType,
} from './labels';

export function WorkbenchTriageSummary({
  item,
  time,
}: {
  item: WorkbenchCase;
  time: { iso: string; readable: string } | null;
}) {
  const outcome = item.kind === 'report' ? workbenchTriageOutcome(item.outcome) : null;
  const reason = item.kind === 'report' ? workbenchTriageReason(item.reason) : null;
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{workbenchTriageType(item.kind)}</span>
        <span aria-hidden="true">·</span>
        <span>{workbenchTriageTargetKind(item.target.kind)}</span>
        {outcome ? (
          <Badge variant="secondary" className="h-auto min-h-5 max-w-full whitespace-normal wrap-anywhere">
            {outcome.value}
          </Badge>
        ) : null}
        <span className="basis-full sm:ms-auto sm:basis-auto">
          <span className="sr-only">{m.moderation_workbench_triage_created()} </span>
          {time ? (
            <time dateTime={time.iso} dir="ltr" className="inline-block max-w-full tabular-nums wrap-anywhere">
              {time.readable}
            </time>
          ) : (
            m.moderation_workbench_triage_time_unavailable()
          )}
        </span>
      </div>
      {reason ? (
        <p className={reason.presence === 'present' ? 'text-base font-semibold wrap-anywhere' : 'text-muted-foreground'}>
          <span className="sr-only">{m.moderation_reason_label()} </span>
          {reason.value}
        </p>
      ) : null}
    </div>
  );
}
