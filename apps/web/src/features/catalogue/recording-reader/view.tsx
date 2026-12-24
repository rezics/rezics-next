import type { SubjectRead } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { pickText, type SelectedContext } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { useId, useCallback, useContext, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { m } from '../../../paraglide/messages.js';
import { subjectVisitReturn, withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { subjectViewHref } from '../../../subject/subject-href';
import { FactRows, FactRow, FactValue } from '../../pages/fact-rows';
import { OverviewSection } from '../../pages/overview-section';
import { fieldLabel } from '../../pages/shared';
import { roleFirst } from '../credit-fields';
import { visibleCreditQualifier } from '../../../subject/qualified-relations';
import { MusicFact, MusicList, MusicQualifierLabel, MusicEvidenceValue } from '../music-overview';
import { workQuantity } from '../../pages/work-quantity';
import { useWorkPublicationStatements } from '../../pages/work-publication';
import { CandidateValue } from '../../pages/data';
import { OverviewContext } from '../../pages/overview-context';
import { ReadingOverviewContext } from '../../pages/reading-overview';
import { relationTargetHref } from '../../pages/edition-work';
import { PlainLink, type PageLink } from '../../pages/shared';
import { ValueExplanationEntry } from '../value-explanation-entry';
import type { RecordingFact, RecordingField, RecordingGroup, RecordingVisit } from './model';
import { recordingStatementDomId, recordingStatementFromHref, recordingStatementReturnHref } from './review/navigation';
import { useRecordingFactSelection } from './review/selection';

const actionClass =
  'ui-touch-target inline-flex max-w-full items-center font-medium text-primary underline-offset-4 hover:underline';
const buttonActionClass = cn(
  buttonVariants({ variant: 'outline' }),
  'ui-control justify-start text-start',
  'justify-center',
);
const navigationActionClass =
  'ui-control min-h-11 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline';

const live = () => true;

function options(locale: string) {
  return { locale: locale as never };
}

function targetOf(read: SubjectRead, targetId: string, locale: string) {
  if (!Object.hasOwn(read.related, targetId)) return;
  const target = read.related[targetId];
  if (!target) return;
  const label = pickText(target.labels, locale);
  return label.text ? { id: targetId, label: label.text, language: label.lang ?? undefined } : undefined;
}

function returnLink(link: PageLink, returnTo: string | undefined, locale: string): PageLink {
  const Link = link;
  return function VisitLink({ href, ...props }) {
    return <Link {...props} href={withSubjectVisitReturn(href, returnTo ?? '', locale)} />;
  };
}

function readingLabel(field: RecordingField, locale: string) {
  return field.property === 'schema:contributor'
    ? { text: m.subject_credit_contributors({}, options(locale)), lang: undefined }
    : fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale);
}

function qualifierList({
  exact,
  targetLabel,
  inSubject,
  field,
  fact,
  read,
  release,
  locale,
  link,
}: {
  exact: boolean;
  targetLabel: string | undefined;
  inSubject: boolean;
  field: RecordingField;
  fact: RecordingFact;
  read: SubjectRead;
  release: Release;
  locale: string;
  link: PageLink;
}) {
  const admitted = new Set(field.definition.qualifiers);
  const credit = field.definition.relation?.group === 'credit';
  const parts = exact ? fact.qualifiers : roleFirst(fact.qualifiers);
  const notes = parts.flatMap((qualifier, index) => {
    if (
      !admitted.has(qualifier.property.id) ||
      qualifier.property.id === 'rezics:spoilerLevel' ||
      (inSubject && qualifier.property.id === 'rezics:note') ||
      (inSubject && credit && field.facts.length === 1 && qualifier.property.id === 'schema:position') ||
      (!exact &&
        credit &&
        qualifier.property.id === 'wdt:P1932' &&
        qualifier.value.type === 'value' &&
        typeof qualifier.value.content === 'string' &&
        !visibleCreditQualifier(qualifier.property.id, qualifier.value.content, targetLabel))
    )
      return [];
    const definition = release.properties[qualifier.property.id];
    if (!definition || definition.datatype !== qualifier.property.data_type) return [];
    const label = pickText(definition.labels, locale);
    if (!label.text) return [];
    return [
      <li key={`${qualifier.property.id}:${index}`} className="[overflow-wrap:anywhere]">
        <span className="font-medium">
          {exact ? (
            <span lang={label.lang ?? undefined}>{label.text}</span>
          ) : (
            <MusicQualifierLabel property={qualifier.property.id} locale={locale} credit={credit} fallback={label} />
          )}
          :{' '}
        </span>
        <MusicEvidenceValue snak={qualifier} related={read.related} locale={locale} link={link} />
      </li>,
    ];
  });
  return notes.length ? (
    <ul className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
      {notes}
    </ul>
  ) : null;
}

function valueContent({
  exact = false,
  inSubject = false,
  field,
  fact,
  read,
  release,
  locale,
  context,
  link,
}: {
  exact?: boolean;
  inSubject?: boolean;
  field: RecordingField;
  fact: RecordingFact;
  read: SubjectRead;
  release: Release;
  locale: string;
  context?: SelectedContext;
  link: PageLink;
}) {
  const Link = link;
  let value: ReactNode;
  let targetLabel: string | undefined;
  if (field.definition.datatype === 'wikibase-item' && fact.value.type === 'value') {
    const id = fact.value.content;
    const target = typeof id === 'string' ? targetOf(read, id, locale) : undefined;
    targetLabel = target?.label;
    value = target ? (
      <Link
        className={cn(actionClass, !inSubject && 'min-h-11')}
        href={relationTargetHref(target, locale, context)}
        lang={target.language}
      >
        {target.label}
      </Link>
    ) : (
      <span className="text-muted-foreground">{m.subject_value_unlabelled({}, options(locale))}</span>
    );
  } else {
    value = workQuantity(fact, locale) ?? (
      <CandidateValue snak={fact} related={read.related} locale={locale} link={link} subject={read.subject.id} />
    );
  }
  const qualifiers = qualifierList({ exact, targetLabel, inSubject, field, fact, read, release, locale, link });
  return (
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      <div className="min-w-0 leading-relaxed [overflow-wrap:anywhere]">{value}</div>
      {qualifiers}
    </div>
  );
}

function findStatement(visit: RecordingVisit, statement: string) {
  for (const group of Object.keys(visit.groups) as RecordingGroup[]) {
    for (const field of visit.groups[group]) {
      const fact = field.facts.find((candidate) => candidate.id === statement);
      if (fact) return { field, fact, group };
    }
  }
  return undefined;
}

function fieldGroupTitle(group: RecordingGroup, locale: string) {
  return group === 'details'
    ? m.music_reader_details({}, options(locale))
    : group === 'contributions'
      ? m.recording_reader_contributions({}, options(locale))
      : m.recording_reader_associations({}, options(locale));
}

function FieldGroup({
  group,
  fields,
  read,
  release,
  locale,
  context,
  link,
  returnTo,
  selectedStatement,
  revealStatement,
  inspection,
  onInspect,
  onClose,
}: {
  group: RecordingGroup;
  fields: readonly RecordingField[];
  read: SubjectRead;
  release: Release;
  locale: string;
  context?: SelectedContext;
  link: PageLink;
  returnTo?: string;
  selectedStatement?: string;
  revealStatement?: string | undefined;
  inspection: ReactNode;
  onInspect: (statement: string, button: HTMLButtonElement) => void;
  onClose: () => void;
}) {
  const inSubject = useContext(OverviewContext)?.subject === read.subject.id;
  if (!fields.length) return null;
  return (
    <section className="min-w-0 space-y-1">
      {group !== 'details' && !(fields.length === 1 && fields[0]?.property === 'schema:contributor') && (
        <h3 className="text-lg font-semibold leading-snug wrap-anywhere">{fieldGroupTitle(group, locale)}</h3>
      )}
      <FactRows>
        {fields.map((field) => {
          const label = readingLabel(field, locale);
          return (
            <FactRow key={field.property} label={label.text} labelLang={label.lang}>
              <FactValue>
                <MusicList
                  rows={field.facts}
                  label={label.text}
                  locale={locale}
                  selected={field.facts.find((fact) => fact.id === (selectedStatement ?? revealStatement))}
                  limit={3}
                >
                  {(fact) => {
                    const selected = selectedStatement === fact.id;
                    const statementReturn = recordingStatementReturnHref(returnTo, read.subject.id, fact.id, locale);
                    const VisitLink = returnLink(link, statementReturn ?? returnTo, locale);
                    return (
                      <li
                        id={recordingStatementDomId(fact.id)}
                        key={fact.id}
                        data-statement={fact.id}
                        data-recording-statement={fact.id}
                        tabIndex={-1}
                        className="grid min-w-0 items-start gap-y-2 rounded-sm py-3 first:pt-0 last:pb-0 focus:outline-2 focus:outline-offset-2 focus:outline-ring grid-cols-[minmax(0,1fr)_fit-content(38%)] gap-x-3"
                      >
                        <div id={recordingStatementDomId(fact.id) + '-value'} className="min-w-0">
                          <MusicFact statement={fact} locale={locale}>
                            <ReadingOverviewContext.Provider value={true}>
                              {valueContent({
                                field,
                                fact,
                                inSubject,
                                read,
                                release,
                                locale,
                                ...(context ? { context } : {}),
                                link: VisitLink,
                              })}
                            </ReadingOverviewContext.Provider>
                          </MusicFact>
                        </div>
                        {!inSubject && (
                          <button
                            type="button"
                            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md px-1 text-sm text-muted-foreground hover:bg-muted focus-visible:ring-2"
                            aria-describedby={recordingStatementDomId(fact.id) + '-value'}
                            aria-expanded={selected}
                            aria-controls={selected ? 'recording-fact-inspection' : undefined}
                            onClick={(event) => onInspect(fact.id, event.currentTarget)}
                            onKeyDown={(event) => {
                              if (selected && event.key === 'Escape') {
                                event.preventDefault();
                                event.stopPropagation();
                                onClose();
                              }
                            }}
                          >
                            {m.recording_reader_inspect({}, options(locale))}
                            <ChevronDown aria-hidden className={cn('size-4 shrink-0', selected && 'rotate-180')} />
                          </button>
                        )}
                        {!inSubject && selected ? inspection : null}
                      </li>
                    );
                  }}
                </MusicList>
              </FactValue>
            </FactRow>
          );
        })}
      </FactRows>
    </section>
  );
}

function FactInspection({
  field,
  fact,
  group,
  read,
  release,
  locale,
  context,
  link,
  statementReturn,
  onClose,
  inspectionRef,
}: {
  field: RecordingField;
  fact: RecordingFact;
  group: RecordingGroup;
  read: SubjectRead;
  release: Release;
  locale: string;
  context?: SelectedContext;
  link: PageLink;
  statementReturn?: string;
  onClose: () => void;
  inspectionRef: RefObject<HTMLElement | null>;
}) {
  const subjectTitle = pickText(read.subject.labels, locale).text;
  const returnValue = returnLink(link, statementReturn, locale);
  const groupLabel = fieldGroupTitle(group, locale);
  return (
    <section
      ref={inspectionRef}
      id="recording-fact-inspection"
      aria-labelledby="recording-fact-inspection-heading"
      tabIndex={-1}
      className="col-span-full min-w-0 space-y-2 border-s-2 border-border pb-2 ps-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring [overflow-wrap:anywhere]"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h3 id="recording-fact-inspection-heading" className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">
          {m.recording_reader_fact_inspection({}, options(locale))}
        </h3>
        <button
          type="button"
          aria-label={m.recording_reader_close_inspection({}, options(locale))}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-11 shrink-0')}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <dl className="min-w-0 space-y-1">
        <dt className="sr-only">{m.recording_reader_released_field({}, options(locale))}</dt>
        <dd className="text-sm text-muted-foreground">
          {groupLabel} · <span lang={field.label.lang ?? undefined}>{field.label.text}</span>
        </dd>
        <dt className="sr-only">{m.recording_reader_direction_label({}, options(locale))}</dt>
        <dd className="min-w-0 space-y-1">
          <p className="sr-only">{m.recording_reader_direction({ field: field.label.text }, options(locale))}</p>
          <p className="font-medium" lang={pickText(read.subject.labels, locale).lang ?? undefined}>
            {subjectTitle}
            <span aria-hidden="true" className="ms-2">
              ↓
            </span>
          </p>
          {valueContent({
            exact: true,
            field,
            fact,
            read,
            release,
            locale,
            ...(context ? { context } : {}),
            link: returnValue,
          })}
        </dd>
      </dl>
      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2 [&_a]:ms-0 [&_a]:min-h-11">
        <ValueExplanationEntry
          id={read.subject.id}
          title={subjectTitle}
          statement={fact.id}
          property={field.property}
          context={read.subject.context}
          locale={locale}
          link={link}
          returnTo={statementReturn}
        />
      </div>
    </section>
  );
}

export function RecordingReader({
  visit,
  read,
  release,
  locale,
  context,
  returnTo,
  currentHref,
  retryAvailable = false,
  retrying = false,
  onRetry,
  scope = 0,
  active = live,
  link = PlainLink,
}: {
  visit: RecordingVisit;
  read: SubjectRead;
  release?: Release;
  locale: string;
  context?: SelectedContext;
  returnTo?: string;
  currentHref?: string;
  retryAvailable?: boolean;
  retrying?: boolean;
  onRetry?: (onCurrentSuccess?: () => void) => Promise<boolean>;
  scope?: number;
  active?: () => boolean;
  link?: PageLink;
}) {
  const Link = link;
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const subjectTitle = pickText(read.subject.labels, locale).text;
  const currentAddress = useMemo(() => {
    const accepted = currentHref ? subjectVisitReturn(currentHref, locale) : undefined;
    if (accepted) return withSubjectVisitReturn(accepted, returnTo ?? '', locale);
    return subjectVisitReturn(returnTo, locale);
  }, [currentHref, locale, returnTo]);
  const selected = (statement: string) => findStatement(visit, statement);
  const hasStatement = useCallback((statement: string) => !!findStatement(visit, statement), [visit]);
  const selection = useRecordingFactSelection({
    scope,
    active,
    ...(currentHref ? { currentHref } : {}),
    subjectId: read.subject.id,
    locale,
    hasStatement,
    unresolved: visit.state !== 'ready' && visit.state !== 'empty',
  });
  const selectedFact = selection.selectedStatement ? selected(selection.selectedStatement) : undefined;
  const returnStatement = recordingStatementFromHref(currentHref, read.subject.id, locale);
  const inSubject = useContext(OverviewContext)?.subject === read.subject.id;
  const publication = useWorkPublicationStatements(read.subject);
  // A return anchor must remain reachable even when this fact also appears in the lead.
  const groups = (['details', 'contributions', 'associations'] as const).map((group) => {
    const fields = visit.groups[group];
    if (!inSubject) return { group, fields };
    const visible = fields.filter((field) => {
      if (field.facts.some((fact) => fact.id === selection.selectedStatement || fact.id === returnStatement))
        return true;
      return (
        !field.facts.every((fact) => publication?.has(fact.id)) &&
        !['schema:genre', 'schema:keywords', 'schema:url', 'wdt:P973', 'rezics:furtherReadingUrl'].includes(
          field.property,
        ) &&
        field.definition.datatype !== 'document'
      );
    });
    return { group, fields: visible };
  });
  const details = subjectViewHref({ id: read.subject.id, label: subjectTitle }, locale, 'details');
  const relations = subjectViewHref({ id: read.subject.id, label: subjectTitle }, locale, 'relations');
  const stateCopy =
    visit.state === 'loading'
      ? m.candidate_loading({}, options(locale))
      : visit.state === 'unsupported'
        ? m.recording_reader_unsupported({}, options(locale))
        : visit.state === 'empty'
          ? m.recording_reader_empty({}, options(locale))
          : visit.state === 'invalid'
            ? m.recording_reader_invalid({}, options(locale))
            : m.recording_reader_unavailable({}, options(locale));
  const incomplete = visit.bounds.flatMap((bound) => {
    const field = [...visit.groups.details, ...visit.groups.contributions, ...visit.groups.associations].find(
      (candidate) => candidate.property === bound.property,
    );
    return !bound.complete && field ? [{ field }] : [];
  });
  const directionReturn = (statement: string) =>
    recordingStatementReturnHref(currentAddress, read.subject.id, statement, locale) ?? currentAddress;
  const selectedStatementReturn = selectedFact ? directionReturn(selectedFact.fact.id) : undefined;
  const inspection =
    selectedFact && release ? (
      <FactInspection
        field={selectedFact.field}
        fact={selectedFact.fact}
        group={selectedFact.group}
        read={read}
        release={release}
        locale={locale}
        {...(context ? { context } : {})}
        link={link}
        {...(selectedStatementReturn ? { statementReturn: selectedStatementReturn } : {})}
        onClose={selection.close}
        inspectionRef={selection.inspection}
      />
    ) : null;
  const showRecovery = retryAvailable || retrying;
  if (
    inSubject &&
    visit.state === 'ready' &&
    !showRecovery &&
    !selection.selectedStatement &&
    !incomplete.length &&
    groups.every(({ fields }) => !fields.length)
  )
    return null;
  const handleRetry = () => {
    if (!retryAvailable || retrying || !onRetry || !active()) return;
    const ownsFocus = typeof document !== 'undefined' && document.activeElement === retryRef.current;
    void onRetry(() => {
      if (ownsFocus && active() && typeof document !== 'undefined' && document.activeElement === retryRef.current)
        headingRef.current?.focus();
    });
  };

  return (
    <OverviewSection
      headingId={headingId}
      headingProps={{ ref: headingRef, tabIndex: -1 }}
      title={m.recording_reader_heading({}, options(locale))}
      data-slot="recording-reader"
    >
      {visit.state !== 'ready' || showRecovery ? (
        <section className="min-w-0 space-y-3 border-s-2 border-border ps-4 [overflow-wrap:anywhere]">
          {visit.state !== 'ready' ? (
            <p
              role={visit.state === 'loading' || visit.state === 'empty' ? 'status' : 'alert'}
              className="min-w-0 text-sm leading-relaxed [overflow-wrap:anywhere]"
            >
              {stateCopy}
            </p>
          ) : null}
          {showRecovery ? (
            <div className="flex min-w-0 flex-col items-start gap-2" aria-live="polite">
              {retrying ? (
                <p role="status" className="min-w-0 text-sm [overflow-wrap:anywhere]">
                  {m.recording_reader_retrying({}, options(locale))}
                </p>
              ) : null}
              <button
                ref={retryRef}
                type="button"
                aria-disabled={retrying}
                className={buttonActionClass}
                onClick={handleRetry}
              >
                {m.recording_reader_retry({}, options(locale))}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {visit.state === 'ready' && release ? (
        <div className="min-w-0 space-y-5">
          {groups.map(({ group, fields }) => (
            <FieldGroup
              key={JSON.stringify([group, returnStatement])}
              group={group}
              fields={fields}
              read={read}
              release={release}
              locale={locale}
              {...(context ? { context } : {})}
              link={link}
              {...(currentAddress ? { returnTo: currentAddress } : {})}
              revealStatement={returnStatement}
              {...(selection.selectedStatement ? { selectedStatement: selection.selectedStatement } : {})}
              onInspect={selection.inspect}
              onClose={selection.close}
              inspection={inspection}
            />
          ))}
        </div>
      ) : null}

      {selection.selectedStatement && !selectedFact && (visit.state === 'ready' || visit.state === 'empty') ? (
        <section
          aria-live="polite"
          className="min-w-0 space-y-3 border-s-2 border-border ps-4 [overflow-wrap:anywhere]"
        >
          <p role="status" className="min-w-0 text-sm leading-relaxed [overflow-wrap:anywhere]">
            {m.recording_reader_fact_retired({}, options(locale))}
          </p>
          <button
            type="button"
            className={buttonActionClass}
            onClick={() => {
              selection.restart();
              headingRef.current?.focus();
            }}
          >
            {m.recording_reader_restart({}, options(locale))}
          </button>
        </section>
      ) : null}

      {incomplete.length ? (
        <section
          className="min-w-0 space-y-3 border-s-2 border-border ps-4 [overflow-wrap:anywhere]"
          aria-label={m.recording_reader_associations({}, options(locale))}
        >
          <ul className="space-y-2 text-sm text-muted-foreground">
            {incomplete.map(({ field }) => (
              <li key={field.property} className="[overflow-wrap:anywhere]">
                {m.recording_reader_incomplete({ label: readingLabel(field, locale).text }, options(locale))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {(!inSubject || showRecovery || visit.state !== 'ready') && (
        <nav
          aria-label={m.recording_reader_navigation({}, options(locale))}
          className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1"
        >
          <Link
            className={`${navigationActionClass}`}
            href={withSubjectVisitReturn(details, currentAddress ?? '', locale)}
          >
            {m.subject_details({}, options(locale))}
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          </Link>
          <Link
            className={`${navigationActionClass}`}
            href={withSubjectVisitReturn(relations, currentAddress ?? '', locale)}
          >
            {m.subject_relations({}, options(locale))}
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          </Link>
        </nav>
      )}
    </OverviewSection>
  );
}
