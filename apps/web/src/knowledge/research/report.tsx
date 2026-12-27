import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../shell/origin';
import { CopyDelivery } from '../memo-visitor-delivery';
import type { VisitorMemoExport } from '../memo-visitor-export';
import { knowledgeControl } from '../workspace';
import { locator } from './citations';
import { exclusions, prepareEvidenceReport, versionLabel, type EvidenceSelection } from './report-text';

export function EvidenceReport(selection: EvidenceSelection) {
  const [open, setOpen] = useState(false);
  const writing = selection.claim || selection.conclusion || selection.rows.some((row) => row.observation);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <section className="space-y-2 border-t border-border pt-5">
      <h2 className="font-semibold">{m.research_report_title()}</h2>
      <p className="text-sm text-muted-foreground">
        {writing && <>{m.research_report_choose()} </>}
        {m.research_report_hint({ transfer: m.notes_transfer_title(), files: m.notes_transfer_import() })}
      </p>
      <Button
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        variant="outline"
        className={knowledgeControl}
        onClick={() => setOpen(true)}
      >
        {m.research_report_preview({ count: selection.rows.length })}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.research_report_title()}
        description={
          writing
            ? m.research_report_privacy()
            : m.research_report_checked({
                date: new Intl.DateTimeFormat(getLocale(), {
                  dateStyle: 'medium',
                  timeStyle: 'long',
                  timeZone: 'UTC',
                }).format(new Date(selection.checkedAt)),
              })
        }
        finalFocus={() => trigger.current ?? false}
        closeLabel={m.editor_workbench_close()}
      >
        {open && <ReportReview selection={selection} close={() => setOpen(false)} />}
      </ResponsiveDialog>
    </section>
  );
}

function ReportReview({ selection, close }: { selection: EvidenceSelection; close: () => void }) {
  const [included, setIncluded] = useState<string[]>([]);
  const peers = selection.rows.map((row) => row.revisionId);
  function choice(id: string, label: string, text: string, number?: number) {
    if (!text) return null;
    return (
      <label className="ui-control flex min-w-0 cursor-pointer items-start gap-3 py-2 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={included.includes(id)}
          onCheckedChange={(checked) =>
            setIncluded((prev) => (checked ? [...prev, id] : prev.filter((value) => value !== id)))
          }
        />
        <span className="min-w-0">
          <span className="block font-medium">
            {number && <span className="sr-only">[{number}] </span>}
            {label}
          </span>
          <bdi className="whitespace-pre-wrap text-muted-foreground">{text}</bdi>
        </span>
      </label>
    );
  }
  const approved = {
    ...selection,
    rows: selection.rows.map((row) => ({ ...row, observation: included.includes(row.path) ? row.observation : '' })),
    claim: included.includes('claim') ? selection.claim : '',
    conclusion: included.includes('conclusion') ? selection.conclusion : '',
  };
  return (
    <div className="min-w-0 divide-y divide-border text-sm [overflow-wrap:anywhere]">
      {choice('claim', m.research_claim(), selection.claim)}
      {selection.rows.map((row) => (
        <section key={row.path} className="py-2">
          <h3 className="font-medium">
            [{row.number}] <bdi>{row.title}</bdi> · <bdi>{locator(row)}</bdi>
          </h3>
          <p className={row.version === 'current' ? 'text-muted-foreground' : 'font-medium'}>
            {row.publishedAt.slice(0, 10)} ·{' '}
            <bdi className="font-mono text-xs" dir="ltr">
              {shortenIdentifier(row.revisionId, peers)}
            </bdi>{' '}
            · {versionLabel(row.version)}
          </p>
          {choice(row.path, m.research_report_observation(), row.observation, row.number)}
        </section>
      ))}
      {selection.excluded.length > 0 && (
        <section className="py-2">
          <h3 className="font-medium">{m.research_report_excluded()}</h3>
          {exclusions(selection).map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </section>
      )}
      {choice('conclusion', m.research_conclusion(), selection.conclusion)}
      <div className="pt-3">
        <ReportDelivery key={JSON.stringify(included)} selection={approved} close={close} />
      </div>
    </div>
  );
}

function ReportDelivery({ selection, close }: { selection: EvidenceSelection; close: () => void }) {
  const [copy, setCopy] = useState<{
    selection: EvidenceSelection;
    result: VisitorMemoExport;
    current: () => boolean;
  }>();
  useLayoutEffect(() => {
    const controller = new AbortController();
    void prepareEvidenceReport(selection, browserPublicOrigin(), controller.signal).then((next) => {
      const current = () => !controller.signal.aborted;
      if (current()) setCopy({ selection, result: next, current });
    });
    return () => controller.abort();
  }, [selection]);
  if (copy?.selection !== selection) return <p role="status">{m.knowledge_reference_loading()}</p>;
  const { result, current } = copy;
  if (result.state !== 'ready' && result.state !== 'copy-only') return <p role="alert">{m.notes_visitor_limit()}</p>;
  return <CopyDelivery result={result} json={false} current={current} confirm={close} />;
}
