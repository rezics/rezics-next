import { matchesHandoff } from '@rezics/operations/agent-handoff';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HandoffExchange } from '../../../ai/handoff';
import { readWithin } from '../../../kernel/read-deadline';
import { m } from '../../../paraglide/messages.js';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import type { GraphEdge, GraphTruncation } from './index';
import {
  coordinates,
  graphChoices,
  matchesInspection,
  sameAnchor,
  sameChoice,
  type Choice,
  type GraphReading,
  type GraphReview,
  type Pin,
  type Verified,
} from './evidence';
import { Checks, ChooseStatements, SelectedStatements, distinctions, type Check } from './checklist-rows';

type Props = {
  read: GraphReading;
  expansion: GraphTruncation | undefined;
  owner: GraphReview;
  ready: boolean;
  inspect: (edge: GraphEdge, pin: Pin) => void;
  reload: (opener: HTMLElement) => void;
};

type Step = 'choose' | 'ask' | 'review' | 'kept';
type Status = 'active' | 'checking' | 'failed' | 'expired';

function agrees(read: GraphReading, selected: Choice[], next: Verified, prior: Verified | undefined) {
  if (
    !sameAnchor(read, next.anchor) ||
    next.context.edges.length !== selected.length ||
    next.proofs.length !== selected.length
  )
    return false;
  return next.context.edges.every((fact, i) => {
    const proof = next.proofs[i]!;
    return (
      sameChoice(selected[i]!, fact) &&
      (!prior || (prior.proofs[i] === proof && JSON.stringify(fact) === JSON.stringify(prior.context.edges[i]))) &&
      (read.detail?.statement?.id !== fact.statementId || matchesInspection(read, { fact, proof, anchor: next.anchor }))
    );
  });
}

/** Keep drafts and the ticket only in this graph visit. The parent owns filters, branch, reader and navigation. */
export default function GraphChecklist({ read, expansion, owner, ready, inspect, reload }: Props) {
  const rows = useMemo(() => graphChoices(read), [read]);
  const peers = useMemo(() => distinctions(rows), [rows]);
  const [open, show] = useState(false);
  const [step, move] = useState<Step>('choose');
  const [status, setStatus] = useState<Status>('active');
  const [selected, select] = useState<Choice[]>([]);
  const [verified, bind] = useState<Verified>();
  const [checks, edit] = useState<Check[]>([]);
  const request = useRef<AbortController | undefined>(undefined);
  const admitted = useRef(false);
  const inspecting = useRef(false);
  const retryIndex = useRef<number | undefined>(undefined);
  const title = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const visible = selected.every((row) =>
    rows.some((current) => current.number === row.number && sameRow(current, row)),
  );
  const expired = status === 'expired' || !visible;
  const enabled = ready && open && !expired && status === 'active';
  const current = () => admitted.current && owner.current() && !document.hidden;

  useLayoutEffect(() => {
    admitted.current = enabled;
    if (expired) setStatus('expired');
    return () => {
      admitted.current = false;
    };
  }, [enabled, expired, step, verified]);
  useLayoutEffect(() => {
    if (!open || status === 'checking') return;
    if (panel.current) panel.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [open, step, status]);

  function cancel() {
    admitted.current = false;
    request.current?.abort();
    request.current = undefined;
  }

  /** Retry a complete selection. Never advance with a partially successful batch or a retired reply. */
  async function confirm(next: Exclude<Step, 'choose'>, inspectIndex?: number) {
    if (!ready || !owner.current() || document.hidden || expired) return;
    cancel();
    const controller = new AbortController();
    request.current = controller;
    retryIndex.current = inspectIndex;
    setStatus('checking');
    move(next);
    const result = await readWithin(
      (signal) => owner.verify({ ...read.query, edges: selected.map(coordinates), expansion }, signal),
      controller.signal,
      searchReadTimeout,
    ).catch(() => undefined);
    if (controller.signal.aborted || request.current !== controller || document.hidden) return;
    request.current = undefined;
    if (!owner.current()) return setStatus('expired');
    if (!result || (!result.ok && result.reason === 'unavailable' && !result.clearPrivate)) return setStatus('failed');
    if (!result.ok || !agrees(read, selected, result, verified)) return setStatus('expired');
    bind(result);
    setStatus('active');
    if (inspectIndex !== undefined) {
      inspecting.current = true;
      show(false);
      inspect(coordinates(selected[inspectIndex]!), {
        fact: result.context.edges[inspectIndex]!,
        proof: result.proofs[inspectIndex]!,
        anchor: result.anchor,
      });
    }
  }

  // Switching to a personal assistant must preserve the ticket, but suspend every operation until fresh admission.
  const suspend = useEffectEvent(() => {
    if (!open || step === 'choose' || expired) return;
    cancel();
    setStatus('checking');
  });
  const resume = useEffectEvent(() => {
    if (open && step !== 'choose' && !expired && !document.hidden) void confirm(step);
  });
  // History can replace a selected detail in the same branch while the dialog remains open.
  useLayoutEffect(() => {
    if (ready) resume();
    return () => request.current?.abort();
  }, [read, owner, ready]);
  useEffect(() => {
    const visibility = () => (document.hidden ? suspend() : resume());
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) resume();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', restored);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', restored);
    };
  }, []);

  function chooseAgain() {
    cancel();
    bind(undefined);
    edit([]);
    move('choose');
    setStatus('active');
  }
  function toggle(next: boolean) {
    if (next) {
      if (!ready || !owner.current()) return;
      inspecting.current = false;
      if (step === 'review' || step === 'kept') void confirm(step);
    } else {
      cancel();
      if (step === 'ask' && !expired) chooseAgain();
    }
    show(next);
  }

  if (!rows.length && !open) return null;
  const kept = checks.filter(({ keep }) => keep);
  const accepted =
    !!verified &&
    kept.length > 0 &&
    matchesHandoff(verified.context, {
      kind: 'graph',
      issues: kept.map(({ text, category, sources }) => ({ text: text.trim(), category, sources })),
    });
  const heading =
    step === 'choose'
      ? m.ai_handoff_graph_choose()
      : step === 'ask'
        ? m.ai_handoff_graph_ask()
        : step === 'review'
          ? m.ai_handoff_graph_review()
          : m.ai_handoff_graph_follow();
  const description =
    step === 'choose'
      ? m.ai_handoff_graph_choose_help()
      : step === 'ask'
        ? m.ai_handoff_graph_disclosure()
        : step === 'review'
          ? m.ai_handoff_graph_review_help()
          : m.ai_handoff_graph_return();
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger
        render={<Button type="button" variant="outline" disabled={!ready} className="ui-control-sm px-2" />}
      >
        {step === 'kept'
          ? m.ai_handoff_graph_kept({ count: kept.length })
          : step === 'review'
            ? m.ai_handoff_graph_follow()
            : m.ai_handoff_graph_action()}
      </DialogTrigger>
      <DialogContent
        ref={panel}
        initialFocus={title}
        finalFocus={() => !inspecting.current}
        className="max-h-[90dvh] min-w-0 auto-rows-max grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto p-4 wrap-anywhere sm:max-w-2xl sm:p-6"
      >
        <DialogTitle ref={title} tabIndex={-1} className="pe-9 text-xl outline-none">
          {heading}
        </DialogTitle>
        {expired ? (
          <>
            <DialogDescription role="alert">{m.ai_handoff_graph_changed()}</DialogDescription>
            <Button
              type="button"
              className="ui-control w-fit"
              onClick={(event) => {
                inspecting.current = true;
                toggle(false);
                reload(event.currentTarget);
              }}
            >
              {m.graph_explore_reload_graph()}
            </Button>
          </>
        ) : status === 'failed' ? (
          <>
            <DialogDescription role="alert">{m.ai_handoff_graph_failed()}</DialogDescription>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="ui-control"
                onClick={() => step !== 'choose' && void confirm(step, retryIndex.current)}
              >
                {m.graph_explore_retry()}
              </Button>
              <Button type="button" className="ui-control" variant="outline" onClick={chooseAgain}>
                {m.ai_handoff_graph_reset()}
              </Button>
            </div>
          </>
        ) : !enabled ? (
          <DialogDescription role="status">{m.ai_handoff_graph_checking()}</DialogDescription>
        ) : (
          <DialogDescription>{description}</DialogDescription>
        )}
        {enabled && step === 'choose' && (
          <ChooseStatements
            rows={rows}
            peers={peers}
            selected={selected}
            select={select}
            review={() => void confirm('ask')}
          />
        )}
        {step === 'ask' && verified && !expired && (
          <div hidden={!enabled} inert={!enabled} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <details className="min-w-0 flex-1 basis-48">
                <NativeDisclosureSummary>
                  {m.ai_handoff_graph_selection({ count: selected.length })}
                </NativeDisclosureSummary>
                <SelectedStatements selected={selected} facts={verified.context.edges} peers={peers} />
              </details>
              <Button type="button" variant="outline" className="ui-control-sm" onClick={chooseAgain}>
                {m.ai_handoff_graph_change()}
              </Button>
            </div>
            <HandoffExchange
              context={verified.context}
              current={current}
              onReview={(proposal) => {
                if (proposal.kind !== 'graph' || !current()) return;
                edit(proposal.issues.map((issue) => ({ ...issue, keep: false })));
                void confirm('review');
              }}
            />
          </div>
        )}
        {enabled && verified && (step === 'review' || step === 'kept') && (
          <>
            <Checks
              checks={checks}
              selected={selected}
              peers={peers}
              facts={verified.context.edges}
              kept={step === 'kept'}
              change={edit}
              inspect={(index) => void confirm(step, index)}
            />
            {step === 'review' && kept.length > 0 && !accepted && <p role="alert">{m.ai_handoff_graph_invalid()}</p>}
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {step === 'review' ? (
                <>
                  {!!checks.length && (
                    <Button
                      type="button"
                      className="ui-control"
                      disabled={!accepted}
                      onClick={() => void confirm('kept')}
                    >
                      {m.ai_handoff_graph_show_list({ count: kept.length })}
                    </Button>
                  )}
                  <Button type="button" className="ui-control" variant="outline" onClick={chooseAgain}>
                    {m.ai_handoff_graph_reset()}
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" className="ui-control" onClick={() => move('review')}>
                    {m.ai_handoff_graph_edit()}
                  </Button>
                  <Button
                    type="button"
                    className="ui-control"
                    variant="ghost"
                    onClick={() => {
                      select([]);
                      chooseAgain();
                    }}
                  >
                    {m.ai_handoff_graph_remove()}
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function sameRow(a: Choice, b: Choice) {
  return (
    a.statement === b.statement &&
    a.from === b.from &&
    a.to === b.to &&
    a.property === b.property &&
    a.fromLabel === b.fromLabel &&
    a.toLabel === b.toLabel &&
    a.relation === b.relation
  );
}
