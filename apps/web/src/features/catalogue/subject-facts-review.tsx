import { EditionCorrectionIdentity } from './edition-correction-identity';
import { ProposalOutcomeLink } from './proposal-outcome-link';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { quantityText } from '../../subject/quantity-presentation';
import { catalogueReturnFocus } from './catalogue-return-focus';
import { candidateContext } from './candidate-context';
import { pageText } from '../pages/reading-values';
import { StatementReadingProvider, useStatementReading, type StatementReadingPort } from './statement-reading';
import { factChoices, FactDistinction } from './fact-choices';
import { StatementSummary } from './statement-summary';
import type { SnakInput } from './statement-editor-contract';
import { isBookCount, maintainedCount } from './book-counts';
import {
  changedSetFingerprint,
  factHolder,
  factOutcome,
  factLimit,
  includedChanges,
  projectChangedSet,
  type ChangedFactView,
  type FactDraft,
  type FactOutcomeKind,
  type FactsCurrent,
} from './subject-facts';

const batchAction = 'ui-control';

/** A fresh batch needs review of its exact operands and reading. Sealed-only replay keeps its original custody. */
export function useFactBatchReview(drafts: FactDraft[], read: FactsCurrent | undefined) {
  const [review, setReview] = useState<{ read: FactsCurrent; fingerprint: string }>();
  const comparison = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!review) return;
    comparison.current?.focus({ preventScroll: true });
    comparison.current?.scrollIntoView?.({ block: 'start' });
  }, [review]);
  const changed = includedChanges(drafts);
  const fingerprint = changedSetFingerprint(drafts);
  const current = !!review && review.read === read && review.fingerprint === fingerprint;
  const canSubmit = changed.length > 0 && (current || changed.every((draft) => !!draft.command));
  const render = {};
  const latest = useRef(render);
  latest.current = render;
  function open() {
    if (latest.current === render && read && changed.length) setReview({ read, fingerprint });
  }
  return {
    comparison,
    changed: changed.length,
    status: review ? (current ? 'current' : 'stale') : 'closed',
    canSubmit,
    canSend: () => latest.current === render && canSubmit,
    open,
    fieldAction: (draft: FactDraft, locale: string, disabled: boolean) =>
      changed.includes(draft) && (
        <Button type="button" variant="outline" className={batchAction} disabled={disabled} onClick={open}>
          {m.facts_review_title({}, { locale: locale as never })}
        </Button>
      ),
    close: () => setReview(undefined),
  } as const;
}

export function useFactResultsFocus(busy: boolean, drafts: FactDraft[]) {
  const board = useRef<HTMLDivElement>(null);
  const pending = useRef<ReturnType<typeof catalogueReturnFocus> | null>(null);
  useLayoutEffect(() => () => pending.current?.cancel(), []);
  useLayoutEffect(() => {
    if (busy || !pending.current || !board.current) return;
    const focus = pending.current;
    const outcome = board.current.querySelector<HTMLElement>('[data-fact-results]');
    if (outcome) focus.settle(outcome);
    else focus.cancel();
  }, [busy, drafts]);
  return {
    board,
    expectOutcome(target: HTMLElement) {
      pending.current?.cancel();
      pending.current = catalogueReturnFocus(target.ownerDocument, () => !!board.current?.isConnected);
    },
  };
}

export function FactBatchReviewControls({
  drafts,
  read,
  locale,
  review,
  surface,
  disabled,
  busy,
  onSubmit,
  children,
  actions,
}: {
  drafts: FactDraft[];
  read: FactsCurrent;
  locale: string;
  review: ReturnType<typeof useFactBatchReview>;
  surface: RefObject<HTMLElement | null>;
  disabled: boolean;
  busy: boolean;
  onSubmit: () => void;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const o = { locale: locale as never };
  const { board, expectOutcome } = useFactResultsFocus(busy, drafts);
  if (!drafts.length && !actions) return null;
  const hasPending = drafts.some((draft) => !draft.result?.ok);
  function openField(holder: string) {
    const target = [...(surface.current?.querySelectorAll<HTMLElement>('[data-fact-holder]') ?? [])].find(
      (element) => element.dataset.factHolder === holder,
    );
    if (!target || target.closest('[hidden]')) return;
    review.close();
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start' });
  }
  return (
    <ContentItemFrame as="div" className="min-w-0 space-y-3 rounded-xl bg-card p-4 sm:p-5">
      {review.status !== 'closed' && (
        <FactsChangedReview
          comparison={review.comparison}
          items={projectChangedSet(drafts)}
          read={read}
          locale={locale}
          stale={review.status === 'stale'}
          onJump={openField}
        />
      )}
      <div ref={board} className="empty:hidden">
        <FactsResultBoard
          drafts={drafts}
          read={read}
          locale={locale}
          busy={busy}
          onJump={disabled ? undefined : (draft) => openField(factHolder(draft))}
        />
      </div>
      {!disabled &&
        drafts.some((draft) => draft.included && draft.result?.ok === false && draft.result.reason === 'uncertain') && (
          <p className="text-sm">{m.facts_uncertain({}, o)}</p>
        )}
      {hasPending && (
        <ContentItemHeading level={2} className="text-lg font-semibold">
          {m.facts_selection({ count: review.changed, limit: factLimit }, o)}
        </ContentItemHeading>
      )}
      {children}
      <div className="flex min-w-0 flex-col flex-wrap gap-2 sm:flex-row">
        {hasPending && (
          <>
            {review.status !== 'current' && (
              <Button
                type="button"
                variant="outline"
                className={batchAction}
                disabled={disabled || busy || !review.changed}
                onClick={review.open}
              >
                {m.facts_review({}, o)}
              </Button>
            )}
            <Button
              type="button"
              className={batchAction}
              disabled={disabled || busy || !review.canSubmit}
              onClick={(event) => {
                expectOutcome(event.currentTarget);
                onSubmit();
              }}
            >
              {busy ? m.correction_saving({}, o) : m.facts_submit({}, o)}
            </Button>
          </>
        )}
        {actions}
      </div>
    </ContentItemFrame>
  );
}

export function FactReviewIdentity({ read, locale }: { read: FactsCurrent; locale: string }) {
  const o = { locale: locale as never };
  const title = pageText(read.public.subject.labels, locale);
  const kind = pageText(read.release.types[read.public.subject.type]?.labels, locale);
  return (
    <p className="min-w-0 wrap-anywhere">
      <bdi className="font-medium" lang={title.lang}>
        {title.text || m.subject_value_unlabelled({}, o)}
      </bdi>
      {kind.text && (
        <>
          {' '}
          · <bdi lang={kind.lang}>{kind.text}</bdi>
        </>
      )}
      {read.public.subject.context === candidateContext && <> · {m.context_global({}, o)}</>}
      <EditionCorrectionIdentity reading={read.public} locale={locale} />
    </p>
  );
}

/** Count comparisons show totals. Keep the original statement for evidence and technical details. */
function reviewValue(part: SnakInput, read: FactsCurrent, locale: string) {
  const { type } = read.public.subject;
  if (
    (type === 'schema:Book' || type === 'bf:Instance') &&
    isBookCount(read, part.property.id) &&
    part.value.type === 'value'
  ) {
    const total = quantityText(part.property.id, part.value.content, read.public.related, locale, true);
    if (total && /^\d+$/u.test(total))
      return { primary: <bdi className="block text-base font-medium tabular-nums">{total}</bdi> };
  }
  return { labelled: true };
}

export function FactsChangedReview({
  countSource,
  proposedReading,
  comparison,
  items,
  read,
  locale,
  stale,
  onJump,
  returnTargets = false,
}: {
  comparison?: RefObject<HTMLElement | null>;
  countSource?: ReactNode;
  proposedReading?: StatementReadingPort | undefined;
  items: ChangedFactView[];
  read: FactsCurrent;
  locale: string;
  stale: boolean;
  onJump: (holder: string) => void;
  returnTargets?: boolean;
}) {
  const reading = useStatementReading();
  const o = { locale: locale as never };
  return (
    <section
      ref={comparison}
      data-fact-review
      tabIndex={-1}
      className="min-w-0 scroll-mt-20 space-y-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:scroll-mt-24 sm:space-y-4"
      aria-label={m.facts_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.facts_review_title({}, o)}
      </ContentItemHeading>
      <FactReviewIdentity read={read} locale={locale} />
      {countSource ||
        (items.length === 1 && items[0]?.countChange ? null : (
          <p className="text-sm text-muted-foreground">
            {items.some((item) => item.countChange) ? m.book_count_intro({}, o) : m.facts_review_independent({}, o)}
          </p>
        ))}
      {stale && (
        <p role="status" className="text-sm">
          {m.facts_review_stale({}, o)}
        </p>
      )}
      {!items.length && <p className="text-sm text-muted-foreground">{m.facts_review_none({}, o)}</p>}
      <ol className="min-w-0 space-y-4">
        {items.map((item) => {
          const definition = read.release.properties[item.property];
          const label = pageText(definition?.labels, locale).text || m.subject_value_unlabelled({}, o);
          const selected = read.public.subject.statements[item.property] ?? [];
          const choices = factChoices(read, item.property, locale);
          const maintained = item.countChange && maintainedCount(read, item.property, item.source);
          // A correction compares one exact statement. An addition leaves every current value in place.
          const existing =
            item.source && !item.countChange ? selected.filter((statement) => statement.id === item.source) : selected;
          const proposed = item.countChange
            ? m.book_count_after({}, o)
            : !item.source && existing.length
              ? m.facts_addition({}, o)
              : m.facts_review_proposed({}, o);
          return (
            <li key={item.holder}>
              <ContentItemFrame as="div" className="min-w-0 space-y-2 border-t border-border py-2 sm:space-y-3 sm:py-4">
                <ContentItemHeading
                  level={3}
                  data-fact-comparison={returnTargets ? item.holder : undefined}
                  tabIndex={returnTargets ? -1 : undefined}
                  className="scroll-mt-24 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                  lang={pageText(definition?.labels, locale).lang}
                >
                  {label}
                </ContentItemHeading>
                <div className="grid min-w-0 gap-4 md:grid-cols-2 md:gap-8">
                  <section aria-label={m.facts_review_current({}, o)} className="min-w-0 space-y-2">
                    <h4 className="text-sm font-semibold text-muted-foreground">{m.facts_review_current({}, o)}</h4>
                    {existing.map((value) => (
                      <div key={value.id} className="min-w-0 space-y-2 wrap-anywhere [&+div]:border-t [&+div]:pt-2">
                        <FactDistinction choice={choices.get(value.id)} locale={locale} />
                        <StatementSummary
                          {...reviewValue(value, read, locale)}
                          statement={value}
                          read={read}
                          locale={locale}
                        />
                      </div>
                    ))}
                    {!existing.length && (
                      <p className="text-sm text-muted-foreground">
                        {item.source && !item.countChange ? m.facts_source_unavailable({}, o) : m.facts_no_value({}, o)}
                      </p>
                    )}
                  </section>
                  <section aria-label={proposed} className="min-w-0 space-y-2 border-s-2 border-primary ps-4">
                    <h4 className="text-sm font-semibold">{proposed}</h4>
                    <StatementReadingProvider port={proposedReading ?? reading}>
                      {maintained && item.countChange === 'keep' ? (
                        <p>{m.book_count_keep({}, o)}</p>
                      ) : item.countChange === 'clear' ? (
                        <p>{m.book_count_removal({}, o)}</p>
                      ) : (
                        <StatementSummary
                          {...reviewValue(item.statement, read, locale)}
                          source={item.source}
                          statement={item.statement}
                          read={read}
                          locale={locale}
                        />
                      )}
                      {maintained && item.countChange !== 'keep' && (
                        <p className="text-sm">{m.book_count_stop({}, o)}</p>
                      )}
                    </StatementReadingProvider>
                  </section>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ui-control-sm"
                  onClick={() => onJump(item.holder)}
                >
                  {m.facts_review_open_field({}, o)}
                </Button>
              </ContentItemFrame>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const outcomeMessage: Record<FactOutcomeKind, (locale: string) => string> = {
  proposed: (locale) => m.facts_result_proposed({}, { locale: locale as never }),
  selected: (locale) => m.facts_result_selected({}, { locale: locale as never }),
  refused: (locale) => m.facts_result_refused({}, { locale: locale as never }),
  uncertain: (locale) => m.facts_result_uncertain({}, { locale: locale as never }),
  editable: (locale) => m.facts_result_editable({}, { locale: locale as never }),
};

function draftLabel(draft: FactDraft, read: FactsCurrent, locale: string) {
  const label = pageText(read.release.properties[draft.property]?.labels, locale).text || draft.property;
  const values = read.public.subject.statements[draft.property] ?? [];
  const index = values.findIndex((value) => value.id === draft.source);
  if (values.length < 2 || index < 0) return label;
  const cue =
    draft.property === 'schema:image'
      ? m.facts_selected_value({ number: index + 1 }, { locale: locale as never })
      : factChoices(read, draft.property, locale).get(values[index]!.id)?.label;
  return [label, cue].filter(Boolean).join(' · ');
}

export function FactReviewPath({
  draft,
  drafts,
  read,
  locale,
  busy,
  onJump,
  onReturn,
  comparing,
}: {
  draft: FactDraft;
  drafts: FactDraft[];
  read: FactsCurrent;
  locale: string;
  busy: boolean;
  onJump: (draft: FactDraft) => void;
  onReturn: (draft: FactDraft) => void;
  comparing: boolean;
}) {
  const o = { locale: locale as never };
  const index = drafts.indexOf(draft);
  // Editing clears the current outcome. Keep its place in draft order and skip completed or excluded siblings.
  const next = [...drafts.slice(index + 1), ...drafts.slice(0, index)].find(
    (item) => item.included && item.result && !item.result.ok,
  );
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      <Button type="button" variant="outline" className={batchAction} disabled={busy} onClick={() => onReturn(draft)}>
        {comparing ? m.facts_compare({}, o) : m.rwfactboard_return({}, o)}
      </Button>
      {next && (
        <Button type="button" variant="outline" className={batchAction} disabled={busy} onClick={() => onJump(next)}>
          {m.rwfactboard_next({ field: draftLabel(next, read, locale) }, o)}
        </Button>
      )}
    </div>
  );
}

export function FactsResultBoard({
  drafts,
  read,
  locale,
  onJump,
  submittedDetail,
  busy = false,
}: {
  drafts: FactDraft[];
  read: FactsCurrent;
  locale: string;
  onJump?: ((draft: FactDraft) => void) | undefined;
  submittedDetail?: (draft: FactDraft) => { field: string; detail: ReactNode } | null;
  busy?: boolean;
}) {
  const o = { locale: locale as never };
  const groups: Record<FactOutcomeKind, FactDraft[]> = {
    proposed: [],
    selected: [],
    refused: [],
    uncertain: [],
    editable: [],
  };
  for (const draft of drafts) {
    const kind = factOutcome(draft, read);
    if (kind) groups[kind].push(draft);
    if (kind === 'refused' && !draft.command && draft.included && draft.result && !draft.result.ok)
      groups.editable.push(draft);
  }
  if (!drafts.some((draft) => draft.result)) return null;
  return (
    <section
      data-fact-results
      tabIndex={-1}
      className="min-w-0 scroll-my-24 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
      aria-label={m.facts_result_board({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.facts_result_board({}, o)}
      </ContentItemHeading>
      {(Object.keys(groups) as FactOutcomeKind[]).map(
        (kind) =>
          groups[kind].length > 0 && (
            <div key={kind} className="min-w-0 space-y-1">
              <h3 className="text-sm font-semibold">{outcomeMessage[kind](locale)}</h3>
              <ul className="list-disc space-y-1 ps-5 text-sm">
                {groups[kind].map((draft) => {
                  const submitted = draft.result?.ok ? submittedDetail?.(draft) : null;
                  const field = submitted?.field ?? draftLabel(draft, read, locale);
                  return (
                    <li key={`${kind}:${factHolder(draft)}`} className="wrap-anywhere">
                      {submitted?.detail}
                      <div className="flex min-w-0 flex-wrap items-center gap-x-5">
                        {onJump && !(kind === 'editable' && draft.result) ? (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="ui-control-sm justify-start px-0 text-start underline underline-offset-4"
                            disabled={busy}
                            onClick={() => onJump(draft)}
                          >
                            {draft.result?.ok ? m.facts_open_result({ field }, o) : m.rwfactboard_open({ field }, o)}
                          </Button>
                        ) : (
                          <span>
                            {pageText(read.release.properties[draft.property]?.labels, locale).text || draft.property}
                          </span>
                        )}
                        {draft.result?.ok && (
                          <ProposalOutcomeLink
                            subject={read.public.subject}
                            locale={locale}
                            revision={draft.result.revision}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ),
      )}
    </section>
  );
}
