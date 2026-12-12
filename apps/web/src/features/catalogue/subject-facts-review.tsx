import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/data';
import { StatementSummary } from './statement-summary';
import { statementInput } from './statement-editor';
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

const wrap = 'h-auto min-h-7 max-md:min-h-11 pointer-coarse:min-h-11 max-w-full whitespace-normal break-words';
const batchAction = 'h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]';

/** A fresh batch needs review of its exact operands and reading. Sealed-only replay keeps its original custody. */
export function useFactBatchReview(drafts: FactDraft[], read: FactsCurrent | undefined) {
  const [review, setReview] = useState<{ read: FactsCurrent; fingerprint: string }>();
  const changed = includedChanges(drafts);
  const fingerprint = changedSetFingerprint(drafts);
  const current = !!review && review.read === read && review.fingerprint === fingerprint;
  const canSubmit = changed.length > 0 && (current || changed.every((draft) => !!draft.command));
  const render = {};
  const latest = useRef(render);
  latest.current = render;
  return {
    changed: changed.length,
    status: review ? (current ? 'current' : 'stale') : 'closed',
    canSubmit,
    canSend: () => latest.current === render && canSubmit,
    open: () => {
      if (latest.current === render && read && changed.length) setReview({ read, fingerprint });
    },
    close: () => setReview(undefined),
  } as const;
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
  return (
    <ContentItemFrame as="div" className="min-w-0 space-y-3 rounded-xl bg-card p-4 sm:p-5">
      {review.status !== 'closed' && (
        <FactsChangedReview
          items={projectChangedSet(drafts)}
          read={read}
          locale={locale}
          stale={review.status === 'stale'}
          onJump={(holder) => {
            const target = [...(surface.current?.querySelectorAll<HTMLElement>('[data-fact-holder]') ?? [])].find(
              (element) => element.dataset.factHolder === holder,
            );
            if (!target) return;
            review.close();
            target.focus();
          }}
        />
      )}
      <FactsResultBoard drafts={drafts} read={read} locale={locale} />
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.facts_selection({ count: review.changed, limit: factLimit }, o)}
      </ContentItemHeading>
      {children}
      <div className="flex min-w-0 flex-col flex-wrap gap-2 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          className={batchAction}
          disabled={disabled || busy || !review.changed}
          onClick={review.open}
        >
          {m.facts_review({}, o)}
        </Button>
        <Button
          type="button"
          className={batchAction}
          disabled={disabled || busy || !review.canSubmit}
          onClick={onSubmit}
        >
          {busy ? m.correction_saving({}, o) : m.facts_submit({}, o)}
        </Button>
        {actions}
      </div>
    </ContentItemFrame>
  );
}

export function FactsChangedReview({
  items,
  read,
  locale,
  stale,
  onJump,
  returnTargets = false,
}: {
  items: ChangedFactView[];
  read: FactsCurrent;
  locale: string;
  stale: boolean;
  onJump: (holder: string) => void;
  returnTargets?: boolean;
}) {
  const o = { locale: locale as never };
  return (
    <section
      data-fact-review
      tabIndex={-1}
      className="min-w-0 scroll-mt-24 space-y-4 focus-visible:outline-2 focus-visible:outline-ring"
      aria-label={m.facts_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.facts_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.facts_review_independent({}, o)}</p>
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
          const current = item.source
            ? (read.public.subject.statements[item.property] ?? []).find((statement) => statement.id === item.source)
            : undefined;
          const baseline = current ? { ...statementInput(current), rank: current.rank } : undefined;
          return (
            <li key={item.holder}>
              <ContentItemFrame as="div" className="min-w-0 space-y-3 border-t border-border py-4">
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
                  <section className="min-w-0 space-y-2" aria-label={m.facts_review_current({}, o)}>
                    <h4 className="text-sm font-semibold text-muted-foreground">{m.facts_review_current({}, o)}</h4>
                    {baseline ? (
                      <StatementSummary statement={baseline} read={read} locale={locale} />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {item.source ? m.facts_source_unavailable({}, o) : m.facts_no_value({}, o)}
                      </p>
                    )}
                  </section>
                  <section
                    className="min-w-0 space-y-2 border-s-2 border-primary ps-4"
                    aria-label={m.facts_review_proposed({}, o)}
                  >
                    <h4 className="text-sm font-semibold">{m.facts_review_proposed({}, o)}</h4>
                    <StatementSummary statement={item.statement} read={read} locale={locale} />
                  </section>
                </div>
                <Button type="button" variant="outline" className={wrap} onClick={() => onJump(item.holder)}>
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
  return values.length > 1 && index >= 0
    ? `${label} · ${m.facts_selected_value({ number: index + 1 }, { locale: locale as never })}`
    : label;
}

export function FactReviewPath({
  draft,
  drafts,
  read,
  locale,
  busy,
  onJump,
  onReturn,
}: {
  draft: FactDraft;
  drafts: FactDraft[];
  read: FactsCurrent;
  locale: string;
  busy: boolean;
  onJump: (draft: FactDraft) => void;
  onReturn: (draft: FactDraft) => void;
}) {
  const o = { locale: locale as never };
  const index = drafts.indexOf(draft);
  // Editing clears the current outcome. Keep its place in draft order and skip completed or excluded siblings.
  const next = [...drafts.slice(index + 1), ...drafts.slice(0, index)].find(
    (item) => item.included && item.result && !item.result.ok,
  );
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        className={batchAction}
        disabled={busy}
        onClick={() => onReturn(draft)}
      >
        {m.rwfactboard_return({}, o)}
      </Button>
      {next && (
        <Button
          type="button"
          variant="outline"
          className={batchAction}
          disabled={busy}
          onClick={() => onJump(next)}
        >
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
  busy = false,
}: {
  drafts: FactDraft[];
  read: FactsCurrent;
  locale: string;
  onJump?: ((draft: FactDraft) => void) | undefined;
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
    <section data-fact-results className="min-w-0 space-y-3" aria-label={m.facts_result_board({}, o)}>
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.facts_result_board({}, o)}
      </ContentItemHeading>
      {(Object.keys(groups) as FactOutcomeKind[]).map((kind) => (
        <div key={kind} className="min-w-0 space-y-1">
          <h3 className="text-sm font-semibold">{outcomeMessage[kind](locale)}</h3>
          {groups[kind].length ? (
            <ul className="list-disc space-y-1 ps-5 text-sm">
              {groups[kind].map((draft) => (
                <li key={`${kind}:${factHolder(draft)}`} className="wrap-anywhere">
                  {onJump && !draft.result?.ok && !(kind === 'editable' && draft.result) ? (
                    <Button
                      type="button"
                      variant="link"
                      className={`${wrap} justify-start px-0 text-start underline underline-offset-4 [overflow-wrap:anywhere]`}
                      disabled={busy}
                      onClick={() => onJump(draft)}
                    >
                      {m.rwfactboard_open({ field: draftLabel(draft, read, locale) }, o)}
                    </Button>
                  ) : (
                    pageText(read.release.properties[draft.property]?.labels, locale).text || draft.property
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">—</p>
          )}
        </div>
      ))}
    </section>
  );
}
