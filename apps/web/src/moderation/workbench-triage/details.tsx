import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { WorkbenchCase } from '../workbench-queue/read';
import { workbenchTriageTime } from './labels';
import { WorkbenchTriageSummary } from './summary';
import { moderationControl } from '../presentation';

const control = moderationControl;

function Reference({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">
        <code dir="ltr" className="select-text break-all">
          {value}
        </code>
      </dd>
    </div>
  );
}

export function WorkbenchTriageCase({
  item,
  identity,
  locale = getLocale(),
}: {
  item: WorkbenchCase;
  identity: string;
  locale?: string;
}) {
  const report = item.kind === 'report';
  const time = workbenchTriageTime(item.createdAt, locale);
  const text = report ? item.evidence : item.statement;
  const textLabel = report ? m.moderation_submitted_evidence_label() : m.moderation_appeal_reason_label();
  const panelId = useId();
  const headingId = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const identityRef = useRef(identity);
  const returnFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [boundIdentity, setBoundIdentity] = useState(identity);
  identityRef.current = identity;
  let visible = open;
  if (boundIdentity !== identity) {
    setBoundIdentity(identity);
    setOpen(false);
    visible = false;
    returnFocus.current = false;
  }

  useEffect(() => {
    if (!visible) return;
    const panel = panelRef.current;
    panel?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const active = event.target;
      if (active instanceof Node && panel && !panel.contains(active) && active !== openerRef.current) return;
      event.preventDefault();
      returnFocus.current = true;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible]);

  useEffect(() => {
    if (visible) return;
    if (!returnFocus.current) return;
    returnFocus.current = false;
    const token = identity;
    queueMicrotask(() => {
      if (identityRef.current !== token) return;
      openerRef.current?.focus();
    });
  }, [visible, identity]);

  function close() {
    returnFocus.current = true;
    setOpen(false);
  }

  return (
    <div className="min-w-0 space-y-2">
      <WorkbenchTriageSummary item={item} time={time} />
      {text && !visible ? (
        <p className="line-clamp-3 max-w-prose text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
          <span className="sr-only">{textLabel} </span>
          {text}
        </p>
      ) : null}
      <Button
        ref={openerRef}
        type="button"
        variant="ghost"
        className={`${control} justify-start text-muted-foreground`}
        aria-expanded={visible}
        aria-controls={panelId}
        onClick={() => {
          if (visible) close();
          else setOpen(true);
        }}
      >
        {visible ? m.moderation_workbench_triage_close() : m.moderation_workbench_triage_inspect()}
      </Button>
      {visible ? (
        <section
          ref={panelRef}
          id={panelId}
          tabIndex={-1}
          aria-labelledby={headingId}
          className="mt-3 min-w-0 border-l-2 pl-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <h3 id={headingId} className="text-sm font-semibold">
            {m.moderation_workbench_triage_details()}
          </h3>
          <dl className="mt-3 grid gap-3 text-sm xl:grid-cols-2 xl:gap-x-6">
            {text ? (
              <div className="min-w-0 xl:col-span-2">
                <dt className="text-muted-foreground">{textLabel}</dt>
                <dd className="mt-1 max-w-prose leading-6 whitespace-pre-wrap wrap-anywhere">{text}</dd>
              </div>
            ) : null}
            <Reference
              label={report ? m.moderation_queue_details_report_id() : m.moderation_case_details_appeal_id()}
              value={item.id}
            />
            <Reference label={m.moderation_case_details_target_id()} value={item.target.id} />
            {!report ? (
              item.decisionId ? (
                <Reference label={m.moderation_case_details_decision_id()} value={item.decisionId} />
              ) : (
                <div>
                  <dt className="text-muted-foreground">{m.moderation_case_details_decision_id()}</dt>
                  <dd>{m.moderation_workbench_triage_decision_unavailable()}</dd>
                </div>
              )
            ) : null}
            {time ? <Reference label={m.moderation_workbench_triage_exact_time()} value={time.iso} /> : null}
          </dl>
          <Button type="button" variant="outline" className={`${control} mt-4 justify-start`} onClick={close}>
            {m.moderation_workbench_triage_close()}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
