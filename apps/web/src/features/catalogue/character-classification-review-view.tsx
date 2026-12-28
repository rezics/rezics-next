import { ResourceIdentifier } from '../../resource-identifier';
import { Pencil, RefreshCw } from 'lucide-react';
import { useId, useRef } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { pageText, spoilerLevel } from '../pages/shared';
import { SPOILER_PROPERTY } from '../pages/values';
import { PartValue } from './statement-editor-view';
import {
  completeReferenceGroup,
  reuseTargetLimit,
  type ReuseCapture,
  type ReuseRefusal,
  type ReuseSource,
} from './reference-reuse';
import { ReferenceReusePanel } from './reference-reuse-view';
import { FactReviewIdentity, FactsResultBoard, useFactResultsFocus } from './subject-facts-review';
import { StatementSummary } from './statement-summary';
import { classificationStatementInput, classificationTargetUnchosen } from './classification-create-return';
import { candidateSlotForStatement } from '../../subject/relation-candidates';
import {
  factChanged,
  factHolder,
  factLimit,
  projectChangedSet,
  type ChangedSetReview,
  type FactDraft,
  type FactsCurrent,
} from './subject-facts';
import {
  classificationAdmitted,
  classificationBaselineKind,
  classificationChanges,
  classificationConfirmable,
  classificationReuseReason,
  classificationRetainedOutcomes,
  classificationReviewableDrafts,
  focusableClassificationHolder,
  retainedClassificationSiblings,
  selectedClassificationTarget,
  type RemovedHolderDiagnostic,
} from './character-classification-review';

const wrap = 'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The same display name can identify two different properties in one correction. */
export function classificationFieldLabels(read: FactsCurrent, fields: string[], locale: string) {
  const labels = new Map<string, string>();
  const first = new Map<string, string>();
  for (const property of fields) {
    const text = pageText(read.release.properties[property]?.labels, locale).text.trim();
    const prior = first.get(text);
    if (!text) labels.set(property, property);
    else if (prior) {
      labels.set(prior, `${text} · ${prior}`);
      labels.set(property, `${text} · ${property}`);
    } else first.set(text, property);
  }
  return labels;
}

function targetKey({ value }: Pick<FactDraft['statement'], 'value'>) {
  return value.type === 'value' && typeof value.content === 'string' ? value.content : '';
}

function ClassificationValue({
  statement,
  read,
  locale,
  peers,
  compact = false,
}: {
  statement: Pick<FactDraft['statement'], 'value' | 'property'>;
  read: FactsCurrent;
  locale: string;
  peers: string[];
  compact?: boolean;
}) {
  const id = targetKey(statement);
  if (id && !Object.hasOwn(read.public.related, id)) {
    return (
      <span className="text-muted-foreground">{m.classification_selected_hidden({}, { locale: locale as never })}</span>
    );
  }
  const label = pageText(read.public.related[id]?.labels, locale).text;
  const matches = peers.filter(
    (peer) => peer !== id && pageText(read.public.related[peer]?.labels, locale).text === label,
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      <div className={compact ? 'font-semibold' : 'text-xl font-semibold leading-snug tracking-tight'}>
        <PartValue part={statement} read={read} locale={locale} />
      </div>
      {id && (!label || matches.length > 0) && <ResourceIdentifier value={id} peers={matches} locale={locale} />}
    </div>
  );
}

function reuseReasonText(reason: NonNullable<ReturnType<typeof classificationReuseReason>>, locale: string) {
  const o = { locale: locale as never };
  return reason === 'retired'
    ? m.classification_copy_retired({}, o)
    : reason === 'succeeded'
      ? m.classification_copy_succeeded({}, o)
      : reason === 'uncertain'
        ? m.classification_copy_uncertain({}, o)
        : reason === 'locked'
          ? m.facts_reuse_reason_locked({}, o)
          : reason === 'limit'
            ? m.facts_reuse_reason_limit({}, o)
            : reason === 'definition'
              ? m.facts_reuse_reason_definition({}, o)
              : reason === 'constraint'
                ? m.facts_reuse_reason_constraint({}, o)
                : reason === 'missing'
                  ? m.facts_reuse_reason_missing({}, o)
                  : m.facts_reuse_reason_source({}, o);
}

export function ClassificationSelectedValues({
  property,
  read,
  locale,
  except,
  compare = false,
  peers = Object.keys(read.public.related),
}: {
  property: string;
  read: FactsCurrent;
  locale: string;
  except?: string;
  compare?: boolean;
  peers?: string[];
}) {
  const o = { locale: locale as never };
  const selected = read.public.subject.statements[property] ?? [];
  if (!selected.length)
    return (
      <p className="text-sm text-muted-foreground">
        {read.public.subject.relationCounts && read.release.properties[property]?.multivalued
          ? m.changes_adoptions_empty_page({}, o)
          : m.classification_absence({}, o)}
      </p>
    );
  return (
    <ol className="min-w-0 space-y-2" aria-label={m.facts_choose_value({}, o)}>
      {selected.map((statement, index) => {
        if (statement.id === except) return null;
        const target = selectedClassificationTarget(statement, read.public.related, locale);
        return (
          <li key={statement.id} data-classification-selected={statement.id} className="min-w-0 space-y-1 text-sm">
            {selected.length > 1 && (
              <p className="text-muted-foreground">{m.facts_selected_value({ number: index + 1 }, o)}</p>
            )}
            {target.state === 'hidden' ? (
              <p className="text-muted-foreground">{m.classification_selected_hidden({}, o)}</p>
            ) : compare ? (
              <StatementSummary
                statement={{ ...classificationStatementInput(statement), rank: statement.rank }}
                read={read}
                locale={locale}
                primary={<ClassificationValue statement={statement} read={read} locale={locale} peers={peers} />}
              />
            ) : (
              <ClassificationValue statement={statement} read={read} locale={locale} peers={peers} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function ClassificationChangedSet({
  items,
  drafts,
  labels,
  read,
  locale,
  stale,
  readFailed,
  retained,
  onJump,
  reuseChoice,
}: {
  items: ReturnType<typeof projectChangedSet>;
  drafts: FactDraft[];
  labels: ReadonlyMap<string, string>;
  read: FactsCurrent;
  locale: string;
  stale: boolean;
  readFailed: boolean;
  retained: FactDraft[];
  onJump: (holder: string) => void;
  reuseChoice?: (draft: FactDraft) => (() => void) | undefined;
}) {
  const o = { locale: locale as never };
  const prefix = useId();
  const peers = [
    ...Object.keys(read.public.related),
    ...items.flatMap((item) => [targetKey(item.statement), item.baseline ? targetKey(item.baseline) : '']),
  ];
  return (
    <section
      data-classification-review
      data-fact-review
      tabIndex={-1}
      aria-label={m.facts_review_title({}, o)}
      className="min-w-0 scroll-mt-24 space-y-3 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.facts_review_title({}, o)}
      </ContentItemHeading>
      {!readFailed && <FactReviewIdentity read={read} locale={locale} />}
      <p className="text-sm text-muted-foreground">{m.facts_review_independent({}, o)}</p>
      {stale && <p role="status">{m.facts_review_stale({}, o)}</p>}
      {readFailed && <p role="status">{m.classification_read_failed({}, o)}</p>}
      {retained.some((draft) => draft.result?.ok) && (
        <p className="text-sm text-muted-foreground">{m.classification_retained_locked({}, o)}</p>
      )}
      {!items.length && <p className="text-sm text-muted-foreground">{m.facts_review_none({}, o)}</p>}
      <ol className="min-w-0 space-y-3">
        {items.map((item, index) => {
          const draft = drafts.find((entry) => factHolder(entry) === item.holder);
          const name = pageText(read.release.properties[item.property]?.labels, locale);
          const openChoice = draft && reuseChoice?.(draft);
          const heading = `${prefix}-field-${index}`;
          const baseline = classificationBaselineKind(item, readFailed ? { ok: false } : read, item.property);
          const selected = readFailed ? [] : (read.public.subject.statements[item.property] ?? []);
          const source = selected.find((statement) => statement.id === item.source);
          const current = source && classificationStatementInput(source);
          const isNewTarget =
            !!current &&
            !!candidateSlotForStatement(item.statement, read.release) &&
            targetKey(current) !== targetKey(item.statement);
          const revised = !!current && !!draft && factChanged({ ...draft, statement: current });
          const siblings = !readFailed && draft ? retainedClassificationSiblings(read, draft) : [];
          return (
            <li key={item.holder} data-classification-change={item.property}>
              <ContentItemFrame as="div" className="@container min-w-0 space-y-3 border-t border-border py-4">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <ContentItemHeading level={3} id={heading} className="text-base font-semibold first-letter:uppercase">
                    <bdi lang={name.lang}>{labels.get(item.property) ?? (name.text || item.property)}</bdi>
                  </ContentItemHeading>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className={wrap}
                      aria-describedby={heading}
                      onClick={() => onJump(item.holder)}
                    >
                      <Pencil aria-hidden />
                      {m.facts_review_open_field({}, o)}
                    </Button>
                    {openChoice && (
                      <Button
                        type="button"
                        variant="ghost"
                        className={wrap}
                        aria-describedby={heading}
                        onClick={openChoice}
                      >
                        {m.rwclassfocus_choice({}, o)}
                      </Button>
                    )}
                  </div>
                </div>
                {baseline === 'withdrawn' && <p className="text-sm">{m.classification_baseline_withdrawn({}, o)}</p>}
                {baseline === 'unread' && !readFailed && <p role="status">{m.changes_current_missing({}, o)}</p>}
                {(revised || baseline === 'withdrawn' || (baseline === 'unread' && !readFailed)) && item.baseline && (
                  <div className="space-y-1 text-sm">
                    {baseline !== 'unread' && <p role="status">{m.rwclassfocus_changed({}, o)}</p>}
                    <NativeDisclosure label={m.rwclassfocus_start({}, o)}>
                      <StatementSummary
                        statement={item.baseline}
                        read={read}
                        locale={locale}
                        primary={
                          <ClassificationValue statement={item.baseline} read={read} locale={locale} peers={peers} />
                        }
                      />
                    </NativeDisclosure>
                  </div>
                )}
                {!readFailed && isNewTarget && (
                  <p className="text-sm text-muted-foreground">{m.classification_review_native({}, o)}</p>
                )}
                <div className={readFailed ? 'min-w-0' : 'grid min-w-0 gap-4 @min-[22rem]:grid-cols-2 @md:gap-6'}>
                  {!readFailed && (
                    <section className="min-w-0 space-y-2" aria-label={m.facts_review_current({}, o)}>
                      <h4 className="text-sm font-semibold text-muted-foreground">{m.facts_review_current({}, o)}</h4>
                      {source && current ? (
                        <StatementSummary
                          statement={{ ...current, rank: source.rank }}
                          read={read}
                          locale={locale}
                          primary={
                            <ClassificationValue statement={current} read={read} locale={locale} peers={peers} />
                          }
                        />
                      ) : (
                        <ClassificationSelectedValues
                          compare
                          peers={peers}
                          property={item.property}
                          read={read}
                          locale={locale}
                        />
                      )}
                      {!source && !!siblings.length && (
                        <p className="text-sm text-muted-foreground">{m.classification_siblings_retained({}, o)}</p>
                      )}
                      {source && !!siblings.length && (
                        <NativeDisclosure label={m.classification_siblings_retained({}, o)}>
                          <ClassificationSelectedValues
                            property={item.property}
                            read={read}
                            locale={locale}
                            except={source.id}
                          />
                        </NativeDisclosure>
                      )}
                    </section>
                  )}
                  <section className="min-w-0 space-y-2" aria-label={m.facts_review_proposed({}, o)}>
                    <h4 className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                      {m.facts_review_proposed({}, o)}
                    </h4>
                    <StatementSummary
                      statement={item.statement}
                      read={read}
                      locale={locale}
                      primary={
                        classificationTargetUnchosen(item.statement) ? (
                          <p className="text-sm font-medium">{m.classification_missing_value({}, o)}</p>
                        ) : (
                          <ClassificationValue statement={item.statement} read={read} locale={locale} peers={peers} />
                        )
                      }
                    />
                  </section>
                </div>
              </ContentItemFrame>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function RemovedClassificationDiagnostics({
  items,
  drafts,
  locale,
  onFocus,
}: {
  items: RemovedHolderDiagnostic[];
  drafts: FactDraft[];
  locale: string;
  onFocus: (holder: string) => void;
}) {
  const o = { locale: locale as never };
  if (!items.length) return null;
  return (
    <section className="min-w-0 space-y-2" aria-label={m.classification_removed_holder({}, o)}>
      {items.map((item) => {
        const focusable = focusableClassificationHolder(item.holder, drafts, items);
        return (
          <p key={item.holder} role="status" className="text-sm">
            {m.classification_removed_holder({}, o)}
            {focusable ? (
              <Button type="button" variant="outline" className={`${wrap} ms-2`} onClick={() => onFocus(focusable)}>
                {m.facts_review_open_field({}, o)}
              </Button>
            ) : null}
          </p>
        );
      })}
    </section>
  );
}

export function ClassificationReviewWorkspace({
  drafts,
  labels,
  proposalBlocked,
  read,
  locale,
  changedReview,
  busy,
  reading,
  success,
  readFailed,
  reuse,
  orphans,
  onReview,
  onConfirm,
  onJump,
  onReadCurrent,
  onReuseSelected,
  onReuseApply,
  onReuseCancel,
  onReuseRefresh,
  onReuseOpen,
}: {
  drafts: FactDraft[];
  labels: ReadonlyMap<string, string>;
  read: FactsCurrent;
  locale: string;
  changedReview: ChangedSetReview;
  busy: boolean;
  reading: boolean;
  success: number;
  readFailed: boolean;
  proposalBlocked?: 'denied' | 'unavailable' | undefined;
  reuse: {
    source: ReuseSource;
    selected: string[];
    capture: ReuseCapture;
    applied: { holder: string; property: string; index: number }[];
    refused: { holder: string; property: string; reason: ReuseRefusal }[];
  } | null;
  orphans: RemovedHolderDiagnostic[];
  onReview: () => void;
  onConfirm: () => void;
  onJump: (holder: string) => void;
  onReadCurrent: () => void;
  onReuseSelected: (holders: string[]) => void;
  onReuseApply: () => void;
  onReuseCancel: () => void;
  onReuseRefresh: () => void;
  onReuseOpen: (holder: string, index: number) => void;
}) {
  const o = { locale: locale as never };
  const changed = classificationChanges(drafts);
  const workspace = useRef<HTMLDivElement>(null);
  const { board, expectOutcome } = useFactResultsFocus(busy, drafts);
  const items = projectChangedSet(classificationReviewableDrafts(drafts));
  const retained = classificationRetainedOutcomes(drafts, read);
  const admitted = new Set(
    [...new Set(drafts.map((draft) => draft.property))].filter((property) => classificationAdmitted(read, property)),
  );
  function submittedDetail(draft: FactDraft) {
    const proposed = draft.submission?.statement;
    const definition = read.release.properties[draft.property];
    if (readFailed || !proposed || !admitted.has(draft.property) || definition?.disclosure) return null;
    const current = read.public.subject.statements[draft.property]?.find((row) => row.id === draft.source);
    // A receipt is a compact list, without the editor's disclosure controls.
    if (
      (current && spoilerLevel(current) > 0) ||
      proposed.qualifiers?.some((part) => part.property.id === SPOILER_PROPERTY)
    )
      return null;
    const source = current && classificationStatementInput(current);
    const peers = Object.keys(read.public.related);
    return {
      field: labels.get(draft.property) ?? (pageText(definition?.labels, locale).text || draft.property),
      detail: (
        <dl className="mt-2 grid grid-cols-[minmax(0,auto)_1fr] items-baseline gap-x-3 gap-y-1">
          {source && targetKey(source) !== targetKey(proposed) && (
            <>
              <dt className="text-muted-foreground">{m.facts_review_current({}, o)}</dt>
              <dd className="min-w-0">
                <ClassificationValue compact statement={source} read={read} locale={locale} peers={peers} />
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">{m.facts_review_proposed({}, o)}</dt>
          <dd className="min-w-0">
            <ClassificationValue compact statement={proposed} read={read} locale={locale} peers={peers} />
          </dd>
        </dl>
      ),
    };
  }
  const confirmable = classificationConfirmable({
    drafts,
    reviewCurrent: changedReview.status === 'current',
    admitted,
    readFailed,
  });
  function reuseChoice(draft: FactDraft) {
    if (!reuse || busy) return;
    const { source, selected } = reuse;
    const origin = drafts.find((entry) => factHolder(entry) === source.holder);
    const holder = factHolder(draft);
    if (
      !completeReferenceGroup(origin?.statement.references[source.groupIndex]) ||
      (!selected.includes(holder) && selected.length >= reuseTargetLimit) ||
      classificationReuseReason(draft, source.snapshot, read.release, source.holder, admitted.has(draft.property))
    )
      return;
    return () => {
      const panel = workspace.current?.querySelector<HTMLElement>('[data-fact-reuse]');
      const title = panel?.getAttribute('aria-labelledby');
      if (!panel || !title) return;
      // ReferenceReusePanel keys its checkbox by the panel title and the stable draft holder.
      const label = `${title}-target-${holder}-property`;
      const choice = [...panel.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
        (node) => node.id === `${title}-${holder}` || node.getAttribute('aria-labelledby')?.split(' ').includes(label),
      );
      if (!choice?.isConnected || choice.matches(':disabled, [aria-disabled="true"], [data-disabled]')) return;
      choice.focus();
      choice.scrollIntoView?.({ block: 'center' });
    };
  }
  return (
    <div ref={workspace} className="min-w-0 space-y-4">
      {changedReview.status !== 'closed' && (
        <ClassificationChangedSet
          items={items}
          drafts={drafts}
          labels={labels}
          read={read}
          locale={locale}
          stale={changedReview.status === 'stale'}
          readFailed={readFailed}
          retained={retained}
          onJump={onJump}
          reuseChoice={reuseChoice}
        />
      )}
      <div ref={board} className="empty:hidden">
        <FactsResultBoard
          drafts={drafts}
          read={read}
          locale={locale}
          busy={busy}
          submittedDetail={submittedDetail}
          onJump={(draft) => onJump(factHolder(draft))}
        />
      </div>
      <RemovedClassificationDiagnostics items={orphans} drafts={drafts} locale={locale} onFocus={onJump} />
      <section className="min-w-0 space-y-3 border-t pt-4">
        {!!changed.length && (
          <>
            <ContentItemHeading level={2} className="text-lg font-semibold">
              {m.facts_selection({ count: changed.length, limit: factLimit }, o)}
            </ContentItemHeading>
            {changedReview.status === 'closed' && (
              <p className="text-sm text-muted-foreground">{m.facts_review_independent({}, o)}</p>
            )}
          </>
        )}
        {!!success && <p role="status">{m.facts_results({ count: success }, o)}</p>}
        {proposalBlocked && (
          <p role="status">
            {proposalBlocked === 'denied' ? m.correction_denied({}, o) : m.correction_actions_unavailable({}, o)}
          </p>
        )}
        {busy && <p role="status">{reading ? m.candidate_loading({}, o) : m.correction_saving({}, o)}</p>}
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className={wrap}
            hidden={!changed.length}
            disabled={busy || !changed.length}
            onClick={onReview}
          >
            {m.facts_review({}, o)}
          </Button>
          <Button
            type="button"
            className={wrap}
            hidden={!changed.length && !drafts.some((draft) => draft.command && !draft.result?.ok)}
            disabled={busy || !!proposalBlocked || !confirmable}
            onClick={(event) => {
              expectOutcome(event.currentTarget);
              onConfirm();
            }}
          >
            {m.facts_submit({}, o)}
          </Button>
          <Button type="button" variant="ghost" className={wrap} disabled={busy} onClick={onReadCurrent}>
            <RefreshCw aria-hidden />
            {m.classification_read_current({}, o)}
          </Button>
        </div>
      </section>
      {reuse && (
        <ClassificationReuse
          source={reuse.source}
          drafts={drafts}
          labels={labels}
          selected={reuse.selected}
          read={read}
          locale={locale}
          capture={reuse.capture}
          applied={reuse.applied}
          refused={reuse.refused}
          onSelected={onReuseSelected}
          onApply={onReuseApply}
          onCancel={onReuseCancel}
          onRefresh={onReuseRefresh}
          onOpen={onReuseOpen}
        />
      )}
    </div>
  );
}

function ClassificationReuse({
  source,
  drafts,
  labels,
  selected,
  read,
  locale,
  capture,
  applied,
  refused,
  onSelected,
  onApply,
  onCancel,
  onRefresh,
  onOpen,
}: {
  source: ReuseSource;
  drafts: FactDraft[];
  labels: ReadonlyMap<string, string>;
  selected: readonly string[];
  read: FactsCurrent;
  locale: string;
  capture: ReuseCapture;
  applied: { holder: string; property: string; index: number }[];
  refused: { holder: string; property: string; reason: ReuseRefusal }[];
  onSelected: (holders: string[]) => void;
  onApply: () => void;
  onCancel: () => void;
  onRefresh: () => void;
  onOpen: (holder: string, index: number) => void;
}) {
  const o = { locale: locale as never };
  const origin = drafts.find((draft) => factHolder(draft) === source.holder);
  const group = origin?.statement.references[source.groupIndex] ?? source.snapshot;
  // Only the local presentation receives disambiguated labels. Keep the source release and draft bodies intact.
  const properties = labels.size ? { ...read.release.properties } : read.release.properties;
  for (const [property, text] of labels) {
    const definition = properties[property];
    if (!definition) continue;
    properties[property] = { ...definition, labels: { ...definition.labels, [locale]: text } };
  }
  const admitted = (property: string) =>
    !!read.release.types[read.public.subject.type]?.properties.includes(property) &&
    read.release.properties[property]?.relation?.group === 'classification';
  return (
    <div
      data-classification-reuse
      tabIndex={-1}
      role="group"
      aria-label={m.facts_reuse_title({}, o)}
      className="min-w-0 scroll-mt-24 space-y-3 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ul className="min-w-0 space-y-1 text-sm">
        {drafts
          .filter((draft) => factHolder(draft) !== source.holder)
          .map((draft) => {
            const reason = classificationReuseReason(
              draft,
              group,
              read.release,
              source.holder,
              admitted(draft.property),
            );
            if (!reason || reason === 'self') return null;
            return (
              <li key={factHolder(draft)}>
                {labels.get(draft.property) ??
                  (pageText(read.release.properties[draft.property]?.labels, locale).text || draft.property)}{' '}
                {reuseReasonText(reason, locale)}
              </li>
            );
          })}
      </ul>
      <ReferenceReusePanel
        source={source}
        drafts={drafts}
        selected={selected}
        read={{ public: read.public, release: { properties, types: read.release.types } }}
        locale={locale}
        capture={capture}
        applied={applied}
        refused={refused}
        onSelected={onSelected}
        onApply={onApply}
        onCancel={onCancel}
        onRefresh={onRefresh}
        onOpen={onOpen}
      />
    </div>
  );
}
