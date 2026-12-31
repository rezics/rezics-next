import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HandoffExchange } from '../../../ai/handoff';
import { useComparisonNote } from '../../../knowledge/research/comparison';
import { m } from '../../../paraglide/messages.js';
import { PageHeading } from '../../../shell/page-heading';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../../threads/authoring-departure';
import type { Presentation } from './reading';
import {
  approvedIssues,
  comparisonDraft,
  researchContext,
  researchReading,
  type Context,
  type Selection,
} from './research';
import { ChooseEvidence, Entries, Sources, type EvidenceFilter } from './research-evidence';
import { Findings, issueLabels } from './research-review';

type Props = {
  presentation: Presentation | undefined;
  failed: boolean;
  current: () => boolean;
  refresh: () => void;
  close: () => void;
};

export default function ComparisonResearch(props: Props) {
  return (
    <AuthoringDepartureBoundary
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
      navigationMessages={{
        title: m.research_leave_title(),
        unsaved: m.ai_handoff_comparison_leave(),
        pending: m.knowledge_note_leave_pending(),
      }}
    >
      <Visit {...props} />
    </AuthoringDepartureBoundary>
  );
}

type Step = 'choose' | 'ask' | 'review' | 'preview' | 'draft';

/** Each transition uses the same no-store pair read as Compare, including its tab return and abort handling. */
function Visit({ presentation, failed, current, refresh, close }: Props) {
  const reading = useMemo(() => presentation && researchReading(presentation), [presentation]);
  const [stamp, pin] = useState(reading?.stamp);
  const [expired, retire] = useState(false);
  const [step, move] = useState<Step>('choose');
  const [filter, filterBy] = useState<EvidenceFilter>({ query: '', page: 1 });
  const [selected, choose] = useState<number[]>([]);
  const [context, prepare] = useState<Context>();
  const [edits, update] = useState<Selection[]>([]);
  const [error, report] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const note = useComparisonNote();
  const changed = expired || (!!presentation && (!reading || (!!stamp && reading.stamp !== stamp)));
  const active = !!reading && !changed;
  const admitted = useRef(false);
  const departure = useAuthoringDeparture(
    !note.editor && !changed && (step === 'ask' || edits.length > 0),
    false,
    JSON.stringify([step, edits]),
  );

  useLayoutEffect(() => {
    admitted.current = active;
    if (changed) retire(true);
    if (!stamp && reading) pin(reading.stamp);
    return () => {
      admitted.current = false;
    };
  }, [active, changed, stamp, reading]);
  const live = () => admitted.current && !document.hidden && current();

  const focus = changed ? 'changed' : failed ? 'failed' : active ? step : undefined;
  const focused = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (!focus || focused.current === focus || !heading.current) return;
    focused.current = focus;
    heading.current.focus({ preventScroll: true });
    heading.current.scrollIntoView({ block: 'start' });
  }, [focus]);

  function check(next: Step) {
    if (!live()) return;
    report('');
    move(next);
    refresh();
  }
  function restart() {
    if (!reading || !current()) return;
    pin(reading.stamp);
    retire(false);
    filterBy({ query: '', page: 1 });
    choose([]);
    prepare(undefined);
    update([]);
    report('');
    move('choose');
  }

  useLayoutEffect(() => {
    if (step !== 'draft' || note.editor || !context || !live()) return;
    const proposal = approvedIssues(context, edits);
    const draft = proposal && comparisonDraft(context, proposal, m.ai_handoff_comparison_follow(), issueLabels());
    if (draft && note.begin) note.begin(draft);
    else {
      report(m.knowledge_private_invalid());
      move('preview');
    }
  });

  const back = (
    <Button type="button" variant="ghost" className="ui-control-sm" onClick={() => departure.requestNavigation(close)}>
      <ArrowLeft aria-hidden />
      {m.subject_compare_return()}
    </Button>
  );
  if (note.editor)
    return (
      <>
        <div className="mx-auto max-w-3xl">{back}</div>
        {note.editor}
      </>
    );
  const title =
    step === 'choose'
      ? m.ai_handoff_comparison_choose()
      : step === 'ask'
        ? m.ai_handoff_comparison_ask()
        : step === 'review'
          ? m.ai_handoff_comparison_ready()
          : m.ai_handoff_comparison_follow();
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-3xl gap-3 wrap-anywhere">
      <div className="flex flex-wrap-reverse items-center justify-between gap-x-4 gap-y-1">
        <PageHeading ref={heading} tabIndex={-1} className="text-2xl sm:text-3xl">
          {title}
        </PageHeading>
        {back}
      </div>
      {changed ? (
        <>
          <p role="alert">{m.ai_handoff_comparison_changed()}</p>
          {reading && (
            <Button type="button" className="ui-control w-fit" onClick={restart}>
              {m.ai_handoff_comparison_again()}
            </Button>
          )}
        </>
      ) : failed ? (
        <>
          <p role="alert">{m.ai_handoff_comparison_failed()}</p>
          <Button type="button" className="ui-control w-fit" onClick={refresh}>
            {m.subject_section_retry()}
          </Button>
        </>
      ) : !reading ? (
        <p role="status">{m.ai_handoff_comparison_checking()}</p>
      ) : (
        <Entries reading={reading} peers={presentation!.peers} />
      )}
      {active && error && <p role="alert">{error}</p>}
      {active && step === 'choose' && (
        <ChooseEvidence
          rows={reading.rows}
          filter={filter}
          filterBy={filterBy}
          peers={presentation!.peers}
          selected={selected}
          choose={choose}
          next={() => {
            const next = researchContext(reading, selected);
            if (!next) return report(m.ai_handoff_unavailable());
            prepare(next);
            check('ask');
          }}
        />
      )}
      {active && step === 'ask' && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <details className="min-w-0">
              <NativeDisclosureSummary>
                {m.ai_handoff_comparison_selection({ count: selected.length })}
              </NativeDisclosureSummary>
              <Sources rows={selected.map((index) => reading.rows[index]!)} peers={presentation!.peers} />
            </details>
            <Button
              type="button"
              variant="outline"
              className="ui-control-sm"
              onClick={() => departure.requestNavigation(() => move('choose'))}
            >
              {m.subject_compare_chapter_edit()}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{m.ai_handoff_comparison_ask_hint()}</p>
        </>
      )}
      {/* A switch to a personal assistant suspends both public reads. Keep the ticket inert until they agree. */}
      {!changed && step === 'ask' && context && (
        <div hidden={!active} inert={!active}>
          <HandoffExchange
            context={context}
            current={live}
            onReview={(proposal) => {
              if (proposal.kind !== 'comparison' || !live()) return;
              update(proposal.issues.map((item) => ({ ...item, include: false })));
              check('review');
            }}
          />
        </div>
      )}
      {active && (step === 'review' || step === 'preview') && context && (
        <Findings
          reading={reading}
          context={context}
          selected={selected}
          peers={presentation!.peers}
          edits={edits}
          update={update}
          preview={step === 'preview'}
          next={() => check('preview')}
          back={() => {
            if (step === 'preview') move('review');
            else
              departure.requestNavigation(() => {
                update([]);
                check('ask');
              });
          }}
          begin={note.begin ? () => check('draft') : undefined}
        />
      )}
    </section>
  );
}
