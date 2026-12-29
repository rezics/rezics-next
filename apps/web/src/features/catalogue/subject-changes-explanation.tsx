import { wikiFollowUp } from './wiki-follow-up';
import { SourceValue } from './source-value';
import { valueExplanationHref } from './value-explanation-href';
import { valueCitations } from './value-address';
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

export function termFieldLabels(entry: { field: TermField; languages: string[] }, locale: string, compact = false) {
  const o = { locale: locale as never };
  const field =
    entry.field === 'labels'
      ? m.changes_name({}, o)
      : entry.field === 'descriptions'
        ? m.changes_description({}, o)
        : m.changes_aliases({}, o);
  const tags = compact ? entry.languages.slice(0, 3) : entry.languages;
  const names = tags.map((tag) => languageName(tag, locale) ?? m.subject_value_unlabelled({}, o));
  if (tags.length < entry.languages.length) names.push('+' + (entry.languages.length - tags.length));
  return { field, languages: names.join(' · ') };
}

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

function ProposalLink({
  locale,
  pageHref,
  pending,
  compare,
  signIn,
  address,
  revision,
  onReviewCandidate,
}: {
  pageHref?: string | undefined;
  locale: string;
  address: CurrentCandidateAddress;
  pending?: boolean;
  compare?: boolean;
  signIn?: string | undefined;
  revision: number;
  onReviewCandidate?: ((address: CurrentCandidateAddress, href: string, revision: number) => boolean) | undefined;
}) {
  const o = { locale: locale as never };
  const text = compare
    ? wikiFollowUp(locale).compare
    : pending
      ? m.changes_review_current({}, o)
      : m.changes_view_proposal({}, o);
  const linkClass = `${actionClassName} inline-flex items-center text-sm text-primary underline underline-offset-4`;
  if (signIn)
    return (
      <a href={signIn} className={linkClass}>
        {text}
      </a>
    );
  const href = currentReviewHref(pageHref, address);
  if (!href || !onReviewCandidate) return null;
  return (
    <Link
      className={linkClass}
      to={href as never}
      onClick={(event) => {
        if (!onReviewCandidate(address, `${pageHref!.replace(/\/$/, '')}/changes`, revision)) event.preventDefault();
      }}
    >
      {text}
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
  const proposal = summary.kind === 'candidate' || summary.kind === 'decision' ? summary : undefined;
  const reading = proposal?.reading;
  const decision = reading?.decision;
  const subject = currentEntry(detail, revision, locale, pageHref);
  const values = subject && detail.publicField;
  const matched = values?.values.some((value) => value.proposed);
  const isGlobal = proposal?.context === candidateContext;
  const valueId = useId();
  const selection = () => {
    if (!isGlobal) return reading?.selected ? m.context_selected({}, o) : m.value_not_selected({}, o);
    if (matched) return m.changes_proposal_live({}, o);
    if (reading?.selected) return m.changes_proposal_selected({}, o);
    return values?.values.some((value) => value.statement)
      ? m.changes_proposal_other({}, o)
      : m.changes_proposal_unselected({}, o);
  };
  const verdict =
    decision && decision.revision !== revision
      ? (decision.verdict === 'accept'
          ? m.changes_proposal_accepted
          : decision.verdict === 'reject'
            ? m.changes_proposal_rejected
            : m.changes_proposal_abstained)({ revision: String(decision.revision) }, o)
      : undefined;
  const visit = subject && proposal?.context && (signIn || onReviewCandidate) && (
    <ProposalLink
      locale={locale}
      pageHref={pageHref}
      compare={isGlobal && detail.edition != null}
      pending={proposal.kind === 'candidate' && decision === null}
      signIn={signIn}
      address={{
        subject: detail.id,
        property: proposal.property,
        candidate: proposal.candidate,
        context: proposal.context,
      }}
      revision={revision}
      onReviewCandidate={onReviewCandidate}
    />
  );
  const rank = (value: 'normal' | 'preferred' | 'deprecated') =>
    value === 'normal'
      ? m.candidate_rank_normal({}, o)
      : value === 'preferred'
        ? m.candidate_rank_preferred({}, o)
        : m.changes_rank_deprecated({}, o);
  return (
    <div className="min-w-0 space-y-3">
      {detail.propertyLabel?.text && (
        <p lang={detail.propertyLabel.lang} className="text-lg font-semibold">
          {detail.propertyLabel.text}
        </p>
      )}
      {(summary.kind !== 'candidate' || !reading) && (
        <p className="text-sm text-muted-foreground">
          {summary.kind === 'limited'
            ? m.changes_limited({}, o)
            : summary.kind === 'terms'
              ? m.changes_terms({}, o)
              : summary.kind === 'candidate'
                ? m.changes_proposal_detail({}, o)
                : summary.kind === 'decision'
                  ? summary.decision === 'accept'
                    ? m.changes_accepted_detail({}, o)
                    : summary.decision === 'reject'
                      ? m.changes_rejected_detail({}, o)
                      : m.changes_abstained_detail({}, o)
                  : m.changes_adopted_detail({}, o)}
        </p>
      )}
      {summary.kind === 'terms' && (
        <dl className="divide-y divide-border text-sm" aria-label={m.changes_fields({}, o)}>
          {summary.fields.map((entry, index) => {
            const labels = termFieldLabels(entry, locale);
            return (
              <div key={index} className="grid min-w-0 gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <dt className="text-muted-foreground">{labels.field}</dt>
                <dd>{labels.languages}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {'context' in summary && summary.context && !reading && (
        <dl className="flex min-w-0 flex-wrap gap-x-3 text-sm">
          <dt className="text-muted-foreground">{m.context_title({}, o)}</dt>
          <dd>{summary.context === candidateContext ? m.context_global({}, o) : m.context_unnamed({}, o)}</dd>
        </dl>
      )}
      {reading ? (
        <section className="space-y-1" aria-label={m.changes_current({}, o)}>
          <h3 className="sr-only">{m.changes_current({}, o)}</h3>
          <div className="font-semibold">
            {verdict &&
              (decisionHref ? (
                <a
                  href={decisionHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-description={m.books_catalogue_new_tab({}, o)}
                  className={`${actionClassName} inline-flex items-center gap-1 text-primary underline underline-offset-4`}
                >
                  {verdict}
                  <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              ) : (
                <span>{verdict}</span>
              ))}
            {decision === null && <span>{m.candidate_unresolved({}, o)}</span>}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
            {proposal?.context && !isGlobal && (
              <span className="text-muted-foreground">{m.context_unnamed({}, o)}</span>
            )}
            <p>{selection()}</p>
            {reading.rank !== null && (
              <span className="text-muted-foreground">
                {m.candidate_rank({}, o)}: {rank(reading.rank)}
              </span>
            )}
          </div>
          {values && !matched && <p className="text-sm text-muted-foreground">{m.changes_proposed_missing({}, o)}</p>}
          {visit}
        </section>
      ) : (
        visit
      )}
      {values && subject ? (
        <div className="min-w-0 border-t border-border pt-3">
          <p className="text-sm text-muted-foreground">{m.candidate_current({}, o)}</p>
          <span id={valueId} className="sr-only">
            {m.catalogue_context_new_tab({}, o)}
          </span>
          {values.values.map(({ snak, statement, proposed }, index) => (
            <div key={statement ?? index} className="flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">
              <div id={`${valueId}-${index}`} className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                <SourceValue snak={snak} related={values.related} locale={locale} />
                {proposed && values.values.length > 1 && (
                  <span className="text-sm font-medium text-muted-foreground">{m.candidate_proposed({}, o)}</span>
                )}
              </div>
              {statement && (
                <a
                  href={
                    valueExplanationHref(
                      {
                        id: subject.id,
                        title: subject.label,
                        property: snak.property.id,
                        statement,
                        context: candidateContext,
                      },
                      locale,
                    ) + valueCitations
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby={`${valueId}-${index} ${valueId}`}
                  className={`${actionClassName} inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-4`}
                >
                  {m.value_why({}, o)}
                  <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              )}
            </div>
          ))}
        </div>
      ) : (
        subject &&
        isGlobal &&
        reading && (
          <p className="border-t border-border pt-3 text-sm text-muted-foreground">
            {m.changes_current_missing({}, o)}
          </p>
        )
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
                <ProposalLink
                  locale={locale}
                  pageHref={pageHref}
                  address={{
                    subject: detail.id,
                    property: summary.property,
                    candidate: entry.candidate,
                    context: summary.context,
                  }}
                  revision={revision}
                  onReviewCandidate={signIn ? undefined : onReviewCandidate}
                />
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-5 text-sm">
        {signIn && summary.kind === 'adoption' && !!summary.selection?.length && (
          <a
            href={signIn}
            className={actionClassName + ' inline-flex items-center text-primary underline underline-offset-4'}
          >
            {m.changes_view_proposal({}, o)}
          </a>
        )}
        {onReload && subject && isGlobal && reading && (
          <Button variant="link" className="ui-control px-0 underline underline-offset-4" onClick={onReload}>
            {m.candidate_reload({}, o)}
          </Button>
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
