import { IdentifierDetail } from '../../resource-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { ResourceDetails } from '../../resource-details';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ruleReferences } from '../cited-rule';
import type { WorkbenchCase } from '../workbench-queue/read';
import { workbenchTriageTime } from './labels';
import { WorkbenchTriageSummary } from './summary';

export function WorkbenchTriageCase({
  item,
  identity,
  action,
  children,
  locale = getLocale(),
}: {
  item: WorkbenchCase;
  identity: string;
  action?: ReactNode;
  children?: ReactNode;
  locale?: string;
}) {
  const report = item.kind === 'report';
  const time = workbenchTriageTime(item.createdAt, locale);
  const submission = report ? item.evidence : item.statement;
  const text = submission?.trim() ? submission : null;
  const textLabel = report ? m.moderation_submitted_evidence_label() : m.moderation_appeal_reason_label();
  return (
    <div className="min-w-0 space-y-2">
      <WorkbenchTriageSummary item={item} time={time} />
      {text ? (
        <p className="line-clamp-3 max-w-prose text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
          <span className="sr-only">{textLabel} </span>
          {text}
        </p>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {action}
        <ResourceDetails
          key={identity}
          label={m.moderation_workbench_triage_details()}
          locale={locale}
          renderMenu={([entry], triggerRef) =>
            entry?.type === 'item' ? (
              <Button ref={triggerRef} type="button" variant="ghost" className="ui-control" onClick={entry.onSelect}>
                {entry.label}
              </Button>
            ) : null
          }
        >
          <dl className="mt-3 grid gap-3 text-sm xl:grid-cols-2 xl:gap-x-6">
            {text ? (
              <div className="min-w-0 xl:col-span-2">
                <dt className="text-muted-foreground">{textLabel}</dt>
                <dd className="mt-1 max-w-prose leading-6 whitespace-pre-wrap wrap-anywhere">{text}</dd>
              </div>
            ) : null}
            <IdentifierDetail
              label={report ? m.moderation_queue_details_report_id() : m.moderation_case_details_appeal_id()}
              value={item.id}
            />
            <IdentifierDetail label={m.moderation_case_details_target_id()} value={item.target.id} />
            {ruleReferences(item.ruleRef).map(({ label, value }) => (
              <IdentifierDetail key={label} label={label} value={value} />
            ))}
            {!report && item.decisionId ? (
              <IdentifierDetail label={m.moderation_case_details_decision_id()} value={item.decisionId} />
            ) : null}
            {time ? (
              <div>
                <dt className="text-muted-foreground">{m.moderation_workbench_triage_exact_time()}</dt>
                <dd>
                  <time dateTime={time.iso}>{time.iso}</time>
                </dd>
              </div>
            ) : null}
          </dl>
        </ResourceDetails>
        {children}
      </div>
    </div>
  );
}
