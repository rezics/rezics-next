import { AddQuote } from '../catalogue/quotation/add-quote';
import { CopyQuoteCitation } from '../catalogue/quotation/copy-citation';
import { ResourceDetails } from '../../resource-details';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ArrowUp, ExternalLink } from 'lucide-react';
import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { pageLanguageName } from './locale-presentation';
import { correctionProposalAvailability } from '../catalogue/statement-edit-application';
import { ValueExplanationEntry } from '../catalogue/value-explanation-entry';
import { useQuotationVisit } from './quotation-reading/visit';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { DocumentBody } from '../../document-body';
import { m } from '../../paraglide/messages.js';
import { stepLocator } from '../../subject/step-locator';
import { subjectHref } from '../../subject/load-subject';
import { catalogueEntries } from '../catalogue/catalogue-entry';
import { candidateContext } from './visit-host-port';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import type {
  QuotationAssertion,
  QuotationContext,
  QuotationPart,
  QuotationRead,
  QuotationRow,
  QuotationText,
} from '../catalogue/quotation';
import { workSelectClass } from '../catalogue/work-sections';
import { ViewHeading } from './view-heading';
import { SpoilerBlur } from './values';
import { webUrl } from './shared';

const actionClass = 'ui-control';
const linkClass =
  'inline-flex ui-touch-target min-h-9 max-w-full scroll-mt-24 scroll-mb-24 items-center gap-1.5 whitespace-normal underline decoration-border underline-offset-4 hover:decoration-current [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export type QuotationTransport = {
  read: (input: {
    quote?: string | undefined;
    cursor?: string | undefined;
    session?: string | undefined;
    context?: string | undefined;
  }) => Promise<QuotationRead>;
};

function option(locale: string) {
  return { locale: locale as never };
}

function contextualVisitHref(href: string, context: string, returnTo: string, locale: string) {
  const address = new URL(href, 'https://rezics.invalid');
  address.searchParams.set('context', context);
  return withSubjectVisitReturn(`${address.pathname}${address.search}${address.hash}`, returnTo, locale);
}

function contextRole(kind: QuotationContext['kind'], locale: string) {
  const o = option(locale);
  if (kind === 'speaker') return m.quotation_speaker({}, o);
  if (kind === 'credited') return m.quotation_credited({}, o);
  if (kind === 'work') return m.quotation_work({}, o);
  return m.quotation_voice({}, o);
}

function contextText(context: QuotationContext, locale: string) {
  const o = option(locale);
  if (context.status === 'unknown') return m.quotation_unknown_context({}, o);
  if (context.status === 'concealed') return m.quotation_context_concealed({}, o);
  if (context.status === 'withheld') return m.quotation_context_withheld({}, o);
  if (context.status === 'restricted' && context.kind === 'speaker') return m.quotation_restricted_speaker({}, o);
  if (context.status === 'missing' && context.kind === 'speaker') return m.quotation_missing_speaker({}, o);
  if (context.status === 'restricted') return m.quotation_context_restricted({}, o);
  if (context.status === 'missing') return m.quotation_context_missing({}, o);
  if (context.status === 'unsupported') return m.quotation_unsupported({}, o);
  if (context.status === 'current') return context.label ?? m.quotation_concealed_context({}, o);
  return m.quotation_unknown_context({}, o);
}

function partStatus(part: QuotationPart, locale: string) {
  const o = option(locale);
  if (part.status === 'current') return undefined;
  if (part.status === 'concealed') return m.quotation_context_concealed({}, o);
  if (part.status === 'restricted') return m.quotation_context_restricted({}, o);
  if (part.status === 'withheld') return m.quotation_concealed_context({}, o);
  if (part.status === 'missing') return m.quotation_context_missing({}, o);
  if (part.status === 'unknown') return m.quotation_unknown_context({}, o);
  return m.quotation_unsupported({}, o);
}

function correctionControl(
  read: Extract<QuotationRead, { ok: true }>,
  selected: QuotationRow,
  locale: string,
  origin: string,
  title: string,
  context: string,
) {
  const o = option(locale);
  const advised = read.actions?.find(
    (action) => action.action === 'statement:propose' && action.operationId === 'subject.propose',
  );
  const permission = read.viewerActions ? correctionProposalAvailability(read.viewerActions) : undefined;
  const states = [advised?.state, permission];
  const state = states.includes('denied')
    ? 'denied'
    : states.includes('withheld')
      ? 'withheld'
      : permission === 'unavailable' || advised?.state === 'unavailable' || permission === undefined
        ? 'unavailable'
        : states.includes('unsupported')
          ? 'unsupported'
          : permission === 'allowed' && advised?.state === 'allowed'
            ? 'allowed'
            : 'unavailable';
  const href = withSubjectVisitReturn(
    catalogueEntries.authored({ id: selected.id, title: title || m.quotation_title({}, o), locale }).href,
    origin,
    locale,
  );
  const factsHref = contextualVisitHref(
    subjectHref({ id: selected.id, label: title }, locale).href,
    context,
    origin,
    locale,
  );
  return (
    <div className="space-y-2">
      {state === 'allowed' ? (
        <a className={linkClass} href={href}>
          {m.quotation_correct({}, o)}
        </a>
      ) : (
        <p role="status" data-action-state={state}>
          {m.quote_correction_unavailable({}, o)}
        </p>
      )}
      {state === 'unsupported' && (
        <a className={linkClass} href={factsHref}>
          {m.quotation_facts({}, o)}
        </a>
      )}
    </div>
  );
}

function textStatus(text: QuotationText, locale: string) {
  const o = option(locale);
  if (text.status === 'current') return undefined;
  if (text.status === 'missing') return m.quotation_body_missing({}, o);
  if (text.status === 'withheld') return m.quotation_concealed_context({}, o);
  if (text.status === 'stale') return m.quotation_stale({}, o);
  if (text.status === 'unsupported') return m.quotation_unsupported({}, o);
  return m.quotation_unavailable({}, o);
}

function publicSource(href: string) {
  if (!webUrl(href) || !/^https?:\/\//i.test(href) || /[\\\u0000-\u001f\u007f]/u.test(href)) return;
  const url = new URL(href);
  if (!url.username && !url.password) return href;
}

function stepCitation(parts: QuotationPart[]): string | undefined {
  const locations = parts.filter((p) => p.property === 'rezics:chapterLocator');
  if (
    locations.length !== 1 ||
    locations[0]?.status !== 'current' ||
    parts.filter((p) => p.property === 'schema:citation').length !== 1
  )
    return;
  return stepLocator(locations[0].value);
}

function SourcePart({
  part,
  locator,
  position,
  locale,
  returnTo,
  context,
}: {
  part: QuotationPart;
  locator?: string | undefined;
  position: string;
  locale: string;
  returnTo: string;
  context: string;
}) {
  const description = useId();
  const externalHref = part.status === 'current' && part.href ? publicSource(part.href) : undefined;
  const status =
    partStatus(part, locale) ?? (part.href && !externalHref ? m.quotation_unsupported({}, option(locale)) : undefined);
  const internalHref =
    part.status === 'current' && part.id && part.value
      ? subjectHref({ id: part.id, label: part.value }, locale).href +
        (part.property === 'schema:citation' && locator ? '#' + locator : '')
      : undefined;
  return (
    <li className="min-w-0 text-sm leading-relaxed wrap-anywhere">
      <span id={description} className="me-2 text-muted-foreground">
        {part.label}
        {externalHref && <span className="sr-only"> {m.catalogue_context_new_tab({}, option(locale))}</span>}
      </span>
      {status ? (
        <span>{status}</span>
      ) : externalHref ? (
        <a
          aria-describedby={description}
          className={linkClass}
          href={externalHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          <bdi className="min-w-0">{externalHref}</bdi>
          <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
        </a>
      ) : internalHref ? (
        <a
          className={linkClass}
          aria-describedby={description}
          data-quotation-place={JSON.stringify([position, part.property, part.id])}
          href={contextualVisitHref(internalHref, context, returnTo, locale)}
        >
          <bdi>{part.value}</bdi>
        </a>
      ) : (
        <span lang={part.language}>{part.value}</span>
      )}
    </li>
  );
}

function AssertionGate({
  spoiler,
  locale,
  children,
}: {
  spoiler?: boolean | undefined;
  locale: string;
  children: ReactNode;
}) {
  const o = option(locale);
  return spoiler ? (
    <SpoilerBlur label={m.thread_reveal_spoiler({}, o)} hideLabel={m.subject_spoiler_hide({}, o)} defer>
      {children}
    </SpoilerBlur>
  ) : (
    children
  );
}

/** The exact address and original metadata travel with the assertion, inside its own disclosure. */
function Inspection({
  assertion,
  locale,
  returnTo,
}: {
  assertion?: QuotationAssertion | undefined;
  locale: string;
  returnTo: string;
}) {
  if (!assertion) return null;
  const o = option(locale);
  return (
    <>
      <ValueExplanationEntry
        id={assertion.holder}
        property={assertion.statement.property.id}
        statement={assertion.statement.id}
        context={assertion.context}
        title=""
        locale={locale}
        returnTo={returnTo}
      />
      <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
        <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-3 gap-y-2 py-3 text-sm wrap-anywhere [&>dt]:text-muted-foreground">
          <dt>{m.concept_visit_holder({}, o)}</dt>
          <dd>{assertion.holder}</dd>
          <dt>{m.concept_visit_property({}, o)}</dt>
          <dd>{assertion.statement.property.id}</dd>
          <dt>{m.settings_verification_statement({}, o)}</dt>
          <dd>{assertion.statement.id}</dd>
          {assertion.statement.references.map(({ hash }) => (
            <Fragment key={hash}>
              <dt>{m.quotation_source({}, o)}</dt>
              <dd>{m.quotation_source_reference({ hash }, o)}</dd>
            </Fragment>
          ))}
          <dt>{m.own_drafts_revision({}, o)}</dt>
          <dd>{assertion.revision}</dd>
          <dt>{m.prq_context({}, o)}</dt>
          <dd>{assertion.context}</dd>
          <dt>{m.concept_explore_source_release({}, o)}</dt>
          <dd>{assertion.release}</dd>
        </dl>
      </ResourceDetails>
    </>
  );
}

function Evidence({
  qualifiers,
  references,
  locale,
  returnTo,
  context,
}: {
  qualifiers: QuotationPart[];
  references: QuotationText['references'];
  locale: string;
  returnTo: string;
  context: string;
}) {
  const o = option(locale);
  return (
    <div className="min-w-0 space-y-3 text-sm">
      {qualifiers.length > 0 && (
        <ul className="space-y-2 text-sm">
          {qualifiers.map((part, index) => (
            <SourcePart
              key={index}
              position={`qualifier:${index}`}
              part={part}
              locale={locale}
              returnTo={returnTo}
              context={context}
            />
          ))}
        </ul>
      )}
      <section aria-label={m.quotation_source({}, o)} className="space-y-2">
        <h4 className="text-sm font-semibold">{m.quotation_source({}, o)}</h4>
        {references.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.quotation_unknown_context({}, o)}</p>
        ) : (
          <ul className="space-y-2">
            {references.map((reference, index) => (
              <li
                key={`${reference.hash}:${index}`}
                className="min-w-0 space-y-1 border-s-2 border-border ps-3 wrap-anywhere"
                data-source-reference-hash={reference.hash}
                data-statement-id={reference.statementId}
              >
                {reference.parts.length ? (
                  <ul className="space-y-1">
                    {reference.parts.map((part, partIndex) => (
                      <SourcePart
                        key={partIndex}
                        locator={
                          part.property === 'schema:citation' && reference.status === 'current'
                            ? stepCitation(reference.parts)
                            : undefined
                        }
                        position={`reference:${index}:${partIndex}`}
                        part={part}
                        locale={locale}
                        returnTo={returnTo}
                        context={context}
                      />
                    ))}
                  </ul>
                ) : (
                  <p role="status">
                    {reference.status === 'withheld'
                      ? m.quotation_concealed_context({}, o)
                      : reference.status === 'unknown'
                        ? m.quotation_unknown_context({}, o)
                        : m.quotation_unsupported({}, o)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function QuotationStatement({
  text,
  locale,
  returnTo,
  context,
}: {
  text: QuotationText;
  locale: string;
  returnTo: string;
  context: string;
}) {
  const o = option(locale);
  const unavailable = textStatus(text, locale);
  const document = text.body?.ok ? text.body.document : undefined;
  return (
    <section
      className="min-w-0 space-y-3 border-t border-border pt-4 [overflow-wrap:anywhere]"
      aria-label={`${m.quotation_text({}, o)}${text.language ? ` (${text.language})` : ''}`}
    >
      <h3 className="text-sm font-medium text-muted-foreground">
        {text.language ? (pageLanguageName(text.language, locale) ?? text.language) : m.quotation_text({}, o)}
      </h3>
      <AssertionGate spoiler={text.spoiler} locale={locale}>
        <div
          className="min-w-0 space-y-4"
          data-statement-id={text.statementId}
          data-quotation-version={text.statementId}
          data-quotation-owner={text.statementId && JSON.stringify(['text', text.property, text.statementId])}
        >
          {unavailable ? (
            <p role="status">{unavailable}</p>
          ) : document?.availability === 'available' && document.body ? (
            <blockquote
              lang={document.language}
              className="min-w-0 max-w-prose font-serif text-xl leading-relaxed sm:text-2xl"
            >
              <DocumentBody document={document.body} locale={locale} />
            </blockquote>
          ) : text.text !== undefined ? (
            <blockquote
              lang={text.language}
              className="max-w-prose whitespace-pre-wrap font-serif text-xl leading-relaxed sm:text-2xl"
            >
              {text.text}
            </blockquote>
          ) : null}
          <CopyQuoteCitation text={text} locale={locale} />
          <Evidence
            qualifiers={text.qualifiers}
            references={text.references}
            locale={locale}
            returnTo={returnTo}
            context={context}
          />
          <Inspection assertion={text.assertion} locale={locale} returnTo={returnTo} />
        </div>
      </AssertionGate>
    </section>
  );
}

function ContextAssertion({
  context,
  locale,
  returnTo,
  readingContext,
}: {
  context: QuotationContext;
  locale: string;
  returnTo: string;
  readingContext: string;
}) {
  const role = useId();
  return (
    <li className="grid min-w-0 items-baseline gap-x-5 gap-y-1 py-3 wrap-anywhere sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
      <h3 id={role} className="text-sm font-medium text-muted-foreground">
        {contextRole(context.kind, locale)}
      </h3>
      <AssertionGate spoiler={context.spoiler} locale={locale}>
        <div
          className="space-y-2"
          data-statement-id={context.statementId}
          data-quotation-owner={
            context.status === 'current' && context.statementId
              ? JSON.stringify([context.kind, context.property, context.statementId])
              : undefined
          }
        >
          {context.status === 'current' && context.id && context.label ? (
            <a
              className={linkClass}
              aria-describedby={role}
              data-quotation-place={context.id}
              href={contextualVisitHref(
                subjectHref({ id: context.id, label: context.label }, locale).href,
                readingContext,
                returnTo,
                locale,
              )}
            >
              {contextText(context, locale)}
            </a>
          ) : (
            contextText(context, locale)
          )}
          {context.status !== 'concealed' && context.status !== 'restricted' && (
            <>
              {context.assertion && (!!context.qualifiers?.length || !!context.references?.length) && (
                <Evidence
                  qualifiers={context.qualifiers ?? []}
                  references={context.references ?? []}
                  locale={locale}
                  returnTo={returnTo}
                  context={readingContext}
                />
              )}
              <Inspection assertion={context.assertion} locale={locale} returnTo={returnTo} />
            </>
          )}
        </div>
      </AssertionGate>
    </li>
  );
}

function LanguageChoice({
  label,
  items,
  selected,
  choose,
}: {
  label: string;
  items: { value: string | null; label: string }[];
  selected: string | null;
  choose: (value: string | null) => void;
}) {
  const id = useId();
  return (
    <Field className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SharedSelect.Select value={selected} items={items} onValueChange={choose}>
        <SharedSelect.SelectTrigger id={id} aria-label={label} className={workSelectClass}>
          <SharedSelect.SelectValue />
        </SharedSelect.SelectTrigger>
        <SharedSelect.SelectContent>
          <SharedSelect.SelectGroup>
            {items.map(({ value, label }, index) => (
              <SharedSelect.SelectItem key={value ?? index} value={value}>
                {label}
              </SharedSelect.SelectItem>
            ))}
          </SharedSelect.SelectGroup>
        </SharedSelect.SelectContent>
      </SharedSelect.Select>
    </Field>
  );
}

function SelectedText({
  selected,
  locale,
  returnTo,
  chosen,
  choose,
  context,
}: {
  selected: QuotationRow;
  locale: string;
  returnTo: string;
  chosen?: string | undefined;
  choose: (id?: string) => void;
  context: string;
}) {
  const o = option(locale);
  const [comparison, setComparison] = useState<string | null>(null);
  const text = chosen
    ? selected.statements.find((text) => text.statementId === chosen)
    : (selected.statements.find((text) => text.language === locale) ?? selected.statements[0]);
  const items = selected.statements.map((statement, index) => ({
    value: statement.statementId ?? null,
    label: m.quotation_language_choice(
      {
        number: index + 1,
        language: statement.language
          ? (pageLanguageName(statement.language, locale) ?? statement.language)
          : m.quotation_unknown_context({}, o),
      },
      o,
    ),
  }));
  const alternatives = items.filter((item) => item.value !== null && item.value !== text?.statementId);
  const other =
    comparison && alternatives.some((item) => item.value === comparison)
      ? selected.statements.find((statement) => statement.statementId === comparison)
      : undefined;
  return (
    <div className="@container min-w-0 space-y-4">
      {selected.statements.length > 1 && (
        <div className="grid min-w-0 gap-3 @xl:grid-cols-2">
          <LanguageChoice
            label={m.quotation_language({}, o)}
            items={items}
            selected={text?.statementId ?? null}
            choose={(value) => {
              setComparison(null);
              choose(value ?? undefined);
            }}
          />
          {alternatives.length > 0 && (
            <LanguageChoice
              label={m.rw_works_compare({}, o)}
              items={[{ value: null, label: m.rw_works_single({}, o) }, ...alternatives]}
              selected={other?.statementId ?? null}
              choose={setComparison}
            />
          )}
        </div>
      )}
      <div className={other ? 'grid min-w-0 gap-x-7 gap-y-4 @2xl:grid-cols-2' : 'min-w-0'}>
        {text && (
          <QuotationStatement
            key={text.statementId ?? text.property}
            text={text}
            locale={locale}
            returnTo={returnTo}
            context={context}
          />
        )}
        {other && (
          <QuotationStatement
            key={'comparison-' + other.statementId}
            text={other}
            locale={locale}
            returnTo={returnTo}
            context={context}
          />
        )}
      </div>
    </div>
  );
}

function QuotationVisitView({
  id,
  locale,
  quote,
  returnTo,
  context,
  transport,
  initial,
}: {
  id: string;
  locale: string;
  context?: string | undefined;
  quote?: string | undefined;
  returnTo?: string | undefined;
  transport: QuotationTransport;
  initial?: QuotationRead | undefined;
}) {
  const o = option(locale);
  const visit = useQuotationVisit({ id, locale, context, quote, returnTo, transport, initial });
  const errorRef = useRef<HTMLParagraphElement>(null);
  const { read, error, loading, selectedRef } = visit;
  useLayoutEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const title = pickText(read?.public.subject.labels ?? {}, locale);
  const selected = read?.selected;
  const ordinal = selected && read ? read.rows.findIndex((row) => row.id === selected.id) + 1 : 0;
  const readingContext =
    selected?.statements.find((text) => text.assertion)?.assertion?.context ??
    read?.public.subject.context ??
    visit.context;
  const factsHref = contextualVisitHref(
    subjectHref({ id, label: title.text }, locale).href,
    readingContext,
    '',
    locale,
  );
  const origin = visit.safeOrigin ?? factsHref;

  return (
    <article className="mx-auto w-full min-w-0 max-w-4xl space-y-6 [overflow-wrap:anywhere]" aria-busy={loading}>
      <header className="min-w-0 space-y-2">
        <nav aria-label={m.quotation_return({}, o)} className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-sm">
          <a className={linkClass} href={origin}>
            {m.quotation_return({}, o)}
          </a>
          {(!read || !read.admitted) && (
            <a className={linkClass} href={factsHref}>
              {m.quotation_facts({}, o)}
            </a>
          )}
        </nav>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <ViewHeading
            label={m.quotation_title({}, o)}
            headingClassName="font-sans"
            count={
              read?.admitted && title.text ? (
                <span lang={title.lang ?? undefined} className="min-w-0 text-lg text-muted-foreground wrap-anywhere">
                  {title.text}
                </span>
              ) : null
            }
          />
          {read?.sourceIsWork && readingContext === candidateContext && (
            <AddQuote
              id={id}
              subjectType={read.public.subject.type}
              title={title.text}
              locale={locale}
              returnTo={factsHref}
            />
          )}
        </div>
      </header>
      {loading && <p role="status">{m.quotation_loading({}, o)}</p>}
      {error && (
        <p ref={errorRef} role="alert" tabIndex={-1}>
          {error.reason === 'denied'
            ? m.quotation_denied({}, o)
            : error.reason === 'stale'
              ? m.quotation_reading_changed({}, o)
              : m.quotation_unavailable({}, o)}
        </p>
      )}
      {error && (
        <div className="flex flex-wrap gap-3">
          {error.reason === 'unavailable' && (
            <Button className={actionClass} onClick={() => void visit.retry()}>
              {m.quotation_retry({}, o)}
            </Button>
          )}
          <Button variant="outline" className={actionClass} onClick={() => void visit.restart()}>
            {m.quotation_restart({}, o)}
          </Button>
        </div>
      )}
      {read && !read.admitted && (
        <section className="space-y-3" aria-live="polite">
          <p role="status">{m.quotation_unsupported({}, o)}</p>
        </section>
      )}
      {read?.admitted && (
        <div className="space-y-4">
          {read.rows.length === 0 && read.unsupportedCount === 0 && <p role="status">{m.quotation_empty({}, o)}</p>}
          {read.unsupportedCount > 0 && <p role="status">{m.quotation_unsupported({}, o)}</p>}
          <nav className="flex min-w-0 flex-wrap items-center gap-2" aria-label={m.quotation_title({}, o)}>
            {visit.hasPrevious && (
              <Button type="button" variant="outline" className={actionClass} onClick={() => void visit.previous()}>
                {m.quotation_previous({}, o)}
              </Button>
            )}
            {(read.rows.length > 1 || (read.rows.length > 0 && !!read.next)) && (
              <ol className="flex min-w-0 flex-wrap gap-1">
                {read.rows.map((row, index) => (
                  <li key={`${row.id}:${index}`}>
                    <Button
                      type="button"
                      variant={selected?.id === row.id ? 'default' : 'ghost'}
                      className="ui-control px-2 tabular-nums md:pointer-fine:min-w-8"
                      aria-label={m.quotation_open({ number: index + 1 }, o)}
                      aria-pressed={selected?.id === row.id}
                      disabled={loading}
                      onClick={() => void visit.select(row.id)}
                    >
                      {index + 1}
                    </Button>
                  </li>
                ))}
              </ol>
            )}
            {read.next && (
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={loading}
                onClick={() => void visit.more()}
              >
                {m.quotation_more({}, o)}
              </Button>
            )}
          </nav>
          {selected && (
            <section
              key={`${visit.observation}:${selected.id}:${selected.observation}`}
              onClickCapture={visit.depart}
              aria-label={m.quotation_text({}, o)}
              className="min-w-0 space-y-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              data-quotation-id={selected.id}
              data-source-observation={selected.observation}
            >
              <h2
                ref={selectedRef}
                tabIndex={-1}
                className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {m.quotation_selected({ id: String(ordinal) }, o)}
              </h2>
              {selected.statements.length === 0 && <p role="status">{m.quotation_unavailable({}, o)}</p>}
              {selected.statements.some((text) => text.status === 'unavailable') && (
                <Button className={actionClass} onClick={() => void visit.refresh()}>
                  {m.quotation_retry({}, o)}
                </Button>
              )}
              <SelectedText
                selected={selected}
                locale={locale}
                returnTo={visit.returnHref}
                chosen={visit.text}
                choose={visit.chooseText}
                context={readingContext}
              />
              <ul className="min-w-0 divide-y divide-border border-y border-border">
                {selected.contexts.map((context, index) => (
                  <ContextAssertion
                    key={`${context.kind}:${context.statementId ?? index}:${context.property ?? ''}`}
                    context={context}
                    locale={locale}
                    returnTo={visit.returnHref}
                    readingContext={readingContext}
                  />
                ))}
              </ul>
              {correctionControl(read, selected, locale, visit.returnHref, title.text, readingContext)}
            </section>
          )}
          <div className="flex flex-wrap gap-3 border-t border-border pt-3">
            {selected && ordinal > 0 && (
              <Button
                type="button"
                variant="ghost"
                className={`${actionClass} me-auto`}
                onClick={() => {
                  selectedRef.current?.scrollIntoView({ block: 'start' });
                  selectedRef.current?.focus({ preventScroll: true });
                }}
              >
                <ArrowUp aria-hidden="true" className="size-4 shrink-0" />
                {m.rwquoteplace_back({ number: ordinal }, o)}
              </Button>
            )}
            <Button type="button" variant="outline" className={actionClass} onClick={() => void visit.refresh()}>
              {m.quotation_refresh({}, o)}
            </Button>
            <Button type="button" variant="ghost" className={actionClass} onClick={() => void visit.restart()}>
              {m.quotation_restart({}, o)}
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

export function QuotationView(props: Parameters<typeof QuotationVisitView>[0]) {
  const source = useRef({ initial: props.initial, generation: 0 });
  if (source.current.initial !== props.initial)
    source.current = { initial: props.initial, generation: source.current.generation + 1 };
  return (
    <QuotationVisitView
      key={`${props.id}:${props.locale}:${props.context ?? candidateContext}:${source.current.generation}`}
      {...props}
    />
  );
}
