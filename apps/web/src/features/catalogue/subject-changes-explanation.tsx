import { SourceValue } from './source-value';
import { valueExplanationHref } from './value-explanation';
import { valueCitations } from './value-evidence';
import { Link } from '@tanstack/react-router';
import { BookOpen, ExternalLink, MessagesSquare } from 'lucide-react';
import { useId, type MouseEventHandler } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { languageName } from '../../subject/language';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { isLocale } from '../../paraglide/runtime.js';
import { candidateContext } from '../pages/visit-host-port';
import type { CurrentCandidateAddress, CurrentCorrectionAddress } from './subject-changes-navigation';
import type { TermField } from './subject-terms';
import { m } from '../../paraglide/messages.js';
import type { ChangeDetail, CurrentOperationsRead } from './subject-changes';

const actionClassName =
  'ui-control relative z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function currentEntry(detail: ChangeDetail, revision: number, locale: string, pageHref?: string) {
  if (
    detail.summary.kind === 'limited' ||
    detail.revision !== revision ||
    !pageHref ||
    !isLocale(locale) ||
    !uuid.test(detail.id)
  )
    return;
  // Only the disclosed overview supplies a slug. Never carry a private review or cursor into a reading URL.
  const label = pageHref.slice(pageHref.lastIndexOf('/') + 1);
  const subject = { id: detail.id, label };
  return label && subjectHref(subject, locale).href === pageHref ? subject : undefined;
}

function CurrentEntryReading({
  subject,
  summary,
  locale,
}: {
  subject: NonNullable<ReturnType<typeof currentEntry>>;
  summary: ChangeDetail['summary'];
  locale: string;
}) {
  const noteId = useId();
  if (!isLocale(locale)) return null;
  const scoped = 'context' in summary && summary.context && summary.context !== candidateContext;
  const linkClass = `${actionClassName} inline-flex items-center gap-2 font-medium text-primary underline underline-offset-4`;
  return (
    <div className="min-w-0 border-t border-border pt-3 text-sm">
      <p id={noteId} className={scoped ? 'max-w-prose leading-relaxed text-muted-foreground' : 'sr-only'}>
        {scoped ? m.rwdecisionpath_context({}, { locale }) : m.rwdecisionpath_current({}, { locale })}
      </p>
      <div className="flex min-w-0 flex-wrap gap-x-5">
        <a className={linkClass} aria-describedby={noteId} href={subjectViewHref(subject, locale, 'sources')}>
          <BookOpen aria-hidden="true" className="size-4 shrink-0" />
          {m.subject_sources({}, { locale })}
        </a>
        <a className={linkClass} aria-describedby={noteId} href={subjectViewHref(subject, locale, 'discussion')}>
          <MessagesSquare aria-hidden="true" className="size-4 shrink-0" />
          {m.subject_discussion({}, { locale })}
        </a>
      </div>
    </div>
  );
}

function currentReviewHref(pageHref: string | undefined, address: CurrentCandidateAddress) {
  if (
    !pageHref?.startsWith('/') ||
    pageHref.startsWith('//') ||
    pageHref.includes('\\') ||
    !uuid.test(address.subject) ||
    !uuid.test(address.candidate) ||
    !uuid.test(address.context) ||
    !address.property ||
    address.property.length > 256
  )
    return undefined;
  const query = new URLSearchParams({
    reviewProperty: address.property,
    candidate: address.candidate,
    context: address.context,
    returnTo: 'changes',
  });
  return `${pageHref.replace(/\/$/, '')}/edit?${query.toString()}`;
}

function CurrentReviewLink({
  locale,
  pageHref,
  address,
  revision,
  onReviewCandidate,
}: {
  pageHref?: string | undefined;
  locale: string;
  address: CurrentCandidateAddress;
  revision: number;
  onReviewCandidate?: ((address: CurrentCandidateAddress, href: string, revision: number) => boolean) | undefined;
}) {
  const href = currentReviewHref(pageHref, address);
  if (!href || !onReviewCandidate) return null;
  return (
    <Link
      className={`${actionClassName} inline-flex items-center text-primary underline-offset-4 hover:underline`}
      to={href as never}
      onClick={(event) => {
        if (!onReviewCandidate(address, `${pageHref!.replace(/\/$/, '')}/changes`, revision)) event.preventDefault();
      }}
    >
      {m.changes_review_current({}, { locale: locale as never })}
    </Link>
  );
}

function currentCorrectionHref(pageHref: string | undefined, address: CurrentCorrectionAddress) {
  if (!pageHref?.startsWith('/') || pageHref.startsWith('//') || pageHref.includes('\\') || !uuid.test(address.subject))
    return undefined;
  const base = pageHref.replace(/\/$/, '');
  if (address.kind === 'terms') return `${base}/terms?returnTo=changes`;
  if (address.kind === 'subject') return `${base}/edit?returnTo=changes`;
  if (!address.property || address.property.length > 256 || address.context !== candidateContext) return undefined;
  return `${base}/edit?${new URLSearchParams({ property: address.property, returnTo: 'changes' }).toString()}`;
}

function correctionAddress(detail: ChangeDetail): CurrentCorrectionAddress | undefined {
  if (detail.summary.kind === 'terms') return { kind: 'terms', subject: detail.id };
  if (detail.summary.kind === 'limited') return { kind: 'subject', subject: detail.id };
  if (
    'property' in detail.summary &&
    'context' in detail.summary &&
    detail.summary.context === candidateContext &&
    detail.summary.property
  )
    return {
      kind: 'property',
      subject: detail.id,
      property: detail.summary.property,
      context: detail.summary.context,
    };
  return undefined;
}

function CurrentCorrectionAction({
  detail,
  revision,
  locale,
  pageHref,
  currentOperations,
  onCorrectCurrent,
  signIn,
}: {
  detail: ChangeDetail;
  revision: number;
  locale: string;
  pageHref?: string | undefined;
  currentOperations?: CurrentOperationsRead | undefined;
  signIn?: string | undefined;
  onCorrectCurrent?: ((address: CurrentCorrectionAddress, href: string, revision: number) => boolean) | undefined;
}) {
  const o = { locale: locale as never };
  const address = correctionAddress(detail);
  if (signIn && address)
    return (
      <a
        className={actionClassName + ' inline-flex items-center text-primary underline underline-offset-4'}
        href={signIn}
      >
        {address.kind === 'terms' ? m.changes_correct_terms({}, o) : m.changes_correct_current({}, o)}
      </a>
    );
  if (!currentOperations || currentOperations.state === 'unavailable')
    return <p role="status">{m.changes_correction_unavailable({}, o)}</p>;
  if (currentOperations.state === 'preparing') return <p role="status">{m.changes_correction_preparing({}, o)}</p>;
  if (!address) return <p role="status">{m.changes_correction_unavailable({}, o)}</p>;
  const operation = address.kind === 'terms' ? 'subject.terms' : 'subject.propose';
  if (!currentOperations.operations.includes(operation))
    return <p role="status">{m.changes_correction_denied({}, o)}</p>;
  const href = currentCorrectionHref(pageHref, address);
  if (!href || !onCorrectCurrent) return <p role="status">{m.changes_correction_unavailable({}, o)}</p>;
  return (
    <Link
      className={`${actionClassName} inline-flex items-center text-primary underline-offset-4 hover:underline`}
      to={href as never}
      onClick={(event) => {
        if (!onCorrectCurrent(address, `${pageHref!.replace(/\/$/, '')}/changes`, revision)) event.preventDefault();
      }}
    >
      {address.kind === 'terms' ? m.changes_correct_terms({}, o) : m.changes_correct_current({}, o)}
    </Link>
  );
}

export function ChangeExplanation({
  detail,
  revision,
  locale,
  pageHref,
  onReviewCandidate,
  currentOperations,
  onCorrectCurrent,
  signIn,
  decisionHref,
  onReload,
}: {
  detail: ChangeDetail;
  revision: number;
  locale: string;
  pageHref?: string | undefined;
  onReviewCandidate?: ((address: CurrentCandidateAddress, href: string, revision: number) => boolean) | undefined;
  currentOperations?: CurrentOperationsRead | undefined;
  signIn?: string | undefined;
  decisionHref?: string | undefined;
  onReload?: MouseEventHandler<HTMLButtonElement> | undefined;
  onCorrectCurrent?: ((address: CurrentCorrectionAddress, href: string, revision: number) => boolean) | undefined;
}) {
  const o = { locale: locale as never };
  const summary = detail.summary;
  const reading = summary.kind === 'candidate' || summary.kind === 'decision' ? summary.reading : undefined;
  const subject = currentEntry(detail, revision, locale, pageHref);
  const values = subject && detail.publicField;
  const matched = values?.values.some((value) => value.matchedStatement);
  const onlyProposal = matched && values?.values.length === 1;
  const rank = (value: 'normal' | 'preferred' | 'deprecated') =>
    value === 'normal'
      ? m.candidate_rank_normal({}, o)
      : value === 'preferred'
        ? m.candidate_rank_preferred({}, o)
        : m.changes_rank_deprecated({}, o);
  const field = (kind: TermField) =>
    kind === 'labels'
      ? m.changes_name({}, o)
      : kind === 'descriptions'
        ? m.changes_description({}, o)
        : m.changes_aliases({}, o);
  return (
    <div className="min-w-0 space-y-3">
      {detail.propertyLabel?.text && (
        <p lang={detail.propertyLabel.lang} className="text-lg font-semibold">
          {detail.propertyLabel.text}
        </p>
      )}
      {pageHref && (values || summary.kind === 'candidate' || summary.kind === 'decision') && (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {!matched && (summary.kind === 'candidate' || summary.kind === 'decision') && (
            <div className="min-w-0 flex-1 basis-36">
              <span className="text-sm text-muted-foreground">{m.candidate_proposed({}, o)}</span>
              <p className="text-sm">{m.changes_proposed_missing({}, o)}</p>
            </div>
          )}
          {values && (
            <div className="min-w-0 flex-1 basis-36">
              <span className="text-sm text-muted-foreground">
                {onlyProposal ? m.candidate_proposed({}, o) : m.candidate_current({}, o)}
              </span>
              {values.values.map(({ snak, matchedStatement }, index) => (
                <div key={index} className="flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">
                  <SourceValue snak={snak} related={values.related} locale={locale} />
                  {matchedStatement && !onlyProposal && (
                    <span className="text-sm font-medium text-muted-foreground">{m.candidate_proposed({}, o)}</span>
                  )}
                  {matchedStatement && subject && (
                    <a
                      href={
                        valueExplanationHref(
                          {
                            id: subject.id,
                            title: subject.label,
                            property: snak.property.id,
                            statement: matchedStatement,
                            context: candidateContext,
                          },
                          locale,
                        ) + valueCitations
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-description={m.catalogue_context_new_tab({}, o)}
                      className={`${actionClassName} inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-4`}
                    >
                      {m.value_why({}, o)}
                      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        {summary.kind === 'limited'
          ? m.changes_limited({}, o)
          : summary.kind === 'terms'
            ? m.changes_terms({}, o)
            : summary.kind === 'candidate'
              ? matched
                ? m.changes_proposal_live({}, o)
                : m.changes_proposal_detail({}, o)
              : summary.kind === 'decision'
                ? summary.decision === 'accept'
                  ? m.changes_accepted_detail({}, o)
                  : summary.decision === 'reject'
                    ? m.changes_rejected_detail({}, o)
                    : m.changes_abstained_detail({}, o)
                : m.changes_adopted_detail({}, o)}
      </p>

      {summary.kind === 'terms' && (
        <dl className="divide-y divide-border text-sm" aria-label={m.changes_fields({}, o)}>
          {summary.fields.map((entry, index) => (
            <div key={index} className="grid min-w-0 gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <dt className="text-muted-foreground">{field(entry.field)}</dt>
              <dd>
                {entry.languages
                  .map((tag) => languageName(tag, locale) ?? m.subject_value_unlabelled({}, o))
                  .join(' · ')}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {'context' in summary && summary.context && !reading && (
        <dl className="flex min-w-0 flex-wrap gap-x-3 text-sm">
          <dt className="text-muted-foreground">{m.context_title({}, o)}</dt>
          <dd>{summary.context === candidateContext ? m.context_global({}, o) : m.context_unnamed({}, o)}</dd>
        </dl>
      )}
      {reading && (
        <section
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-3 text-sm"
          aria-label={m.changes_current({}, o)}
        >
          <h3 className="font-medium">{m.changes_current({}, o)}</h3>
          {'context' in summary && summary.context && (
            <span className="text-muted-foreground">
              {summary.context === candidateContext ? m.context_global({}, o) : m.context_unnamed({}, o)}
            </span>
          )}
          {onReload && subject && 'context' in summary && summary.context === candidateContext && (
            <Button variant="link" className="ui-control px-0 underline underline-offset-4" onClick={onReload}>
              {m.candidate_reload({}, o)}
            </Button>
          )}
          <div className="flex basis-full flex-wrap items-center gap-x-2">
            {decisionHref && reading.decision && (
              <a
                href={decisionHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-description={m.books_catalogue_new_tab({}, o)}
                className="inline-flex ui-touch-target items-center text-primary underline underline-offset-4"
              >
                {m.changes_revision({ revision: String(reading.decision.revision) }, o)}
              </a>
            )}
            <span className="font-medium">
              {reading.decision === null
                ? m.candidate_unresolved({}, o)
                : reading.decision.verdict === 'accept'
                  ? m.relation_evidence_accepted({}, o)
                  : reading.decision.verdict === 'reject'
                    ? m.candidate_rejected_state({}, o)
                    : m.changes_abstained_detail({}, o)}
            </span>
          </div>
          <p className="basis-full text-muted-foreground">
            {reading.selected ? m.context_selected({}, o) : m.value_not_selected({}, o)}
          </p>
          {reading.rank !== null && (
            <p>
              {m.candidate_rank({}, o)}: {rank(reading.rank)}
            </p>
          )}
        </section>
      )}
      {summary.kind === 'adoption' && (summary.mode || !!summary.selection?.length) && (
        <section className="space-y-2 text-sm" aria-label={m.changes_recorded({}, o)}>
          <h3 className="font-medium">{m.changes_recorded({}, o)}</h3>
          {summary.mode && (
            <p>
              {m.context_mode({}, o)}:{' '}
              {summary.mode === 'inherit'
                ? m.context_inherit({}, o)
                : summary.mode === 'replace'
                  ? m.context_replace({}, o)
                  : m.context_suppress({}, o)}
            </p>
          )}
          <ol className="space-y-2">
            {summary.selection?.slice(0, 32).map((entry, index) => (
              <li key={entry.candidate} className="space-y-1">
                <span className="block">
                  {m.facts_selected_value({ number: String(index + 1) }, o)} · {rank(entry.rank)}
                </span>
                <CurrentReviewLink
                  locale={locale}
                  pageHref={pageHref}
                  address={{
                    subject: detail.id,
                    property: summary.property,
                    candidate: entry.candidate,
                    context: summary.context,
                  }}
                  revision={revision}
                  onReviewCandidate={onReviewCandidate}
                />
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-5 text-sm">
        {signIn &&
          (summary.kind === 'candidate' ||
            summary.kind === 'decision' ||
            (summary.kind === 'adoption' && !!summary.selection?.length)) && (
            <a
              href={signIn}
              className={actionClassName + ' inline-flex items-center text-primary underline underline-offset-4'}
            >
              {m.changes_review_current({}, o)}
            </a>
          )}
        {pageHref &&
          onReviewCandidate &&
          (summary.kind === 'candidate' || summary.kind === 'decision') &&
          summary.candidate &&
          summary.property && (
            <section className="space-y-2" aria-label={m.changes_review_current({}, o)}>
              <CurrentReviewLink
                locale={locale}
                pageHref={pageHref}
                address={{
                  subject: detail.id,
                  property: summary.property,
                  candidate: summary.candidate,
                  context: summary.context ?? candidateContext,
                }}
                revision={revision}
                onReviewCandidate={onReviewCandidate}
              />
            </section>
          )}
        {pageHref && correctionAddress(detail) && (signIn || onCorrectCurrent) && (
          <section className="text-sm" aria-label={m.changes_correct_current({}, o)}>
            <CurrentCorrectionAction
              detail={detail}
              revision={revision}
              locale={locale}
              pageHref={pageHref}
              currentOperations={currentOperations}
              signIn={signIn}
              onCorrectCurrent={onCorrectCurrent}
            />
          </section>
        )}
      </div>
      {subject && <CurrentEntryReading subject={subject} summary={summary} locale={locale} />}
    </div>
  );
}
