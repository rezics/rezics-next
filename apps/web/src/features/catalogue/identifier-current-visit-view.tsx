import { flushSync } from 'react-dom';
import { StatementReferenceGroups } from './statement-reference-groups';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { CandidateValue } from '../pages/scalar-value';
import { pageText } from '../pages/shared';
import { identifierInspectionHref, type IdentifierInspection } from './identifier-current-visit';
import {
  identifierOccurrence,
  survivingIdentifierOccurrence,
  type IdentifierEvidence,
  type IdentifierEvidenceTransport,
} from './identifier-current-visit-evidence';
import { catalogueReturnFocus } from './catalogue-return-focus';
import { m } from '../../paraglide/messages.js';
import type { IdentifierVisitOrigin } from './identifier-current-visit';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ViewHeading } from '../pages/view-heading';

export function IdentifierOriginChoice({
  locale,
  publicLabel,
  origin,
  originHref,
  globalHref,
  onChooseGlobal,
}: {
  locale: string;
  publicLabel?: string | undefined;
  origin: IdentifierVisitOrigin;
  originHref?: string | undefined;
  globalHref?: string | undefined;
  onChooseGlobal: () => void;
}) {
  const o = { locale: locale as never };
  const originMessage =
    origin.kind === 'unsupported'
      ? m.identifiers_origin_unsupported({}, o)
      : origin.state === 'changed'
        ? m.identifiers_origin_changed({}, o)
        : origin.state === 'missing'
          ? m.identifiers_origin_missing({}, o)
          : origin.state === 'refused'
            ? m.identifiers_origin_refused({}, o)
            : origin.state === 'unavailable'
              ? m.identifiers_origin_unavailable({}, o)
              : origin.realmTitle
                ? m.identifiers_origin_realm_named({ name: origin.realmTitle }, o)
                : m.identifiers_origin_realm({}, o);
  return (
    <section
      className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-3 p-4 wrap-anywhere sm:p-6"
      data-slot="identifier-origin-choice"
    >
      <ViewHeading label={m.identifiers_title({}, o)} headingClassName="font-sans" />
      <p role="status">{originMessage}</p>
      <p>{m.identifiers_global_only_notice({}, o)}</p>
      {originHref ? (
        <a className={visitLinkClass} href={originHref}>
          {m.identifiers_return_origin({}, o)}
          {publicLabel && ` · ${publicLabel}`}
        </a>
      ) : globalHref ? (
        <a className={visitLinkClass} href={globalHref}>
          {m.identifiers_open_global_subject({}, o)}
          {publicLabel && ` · ${publicLabel}`}
        </a>
      ) : null}
      <Button type="button" variant="outline" className={`${visitControl} self-start`} onClick={onChooseGlobal}>
        {m.identifiers_global_choice({}, o)}
      </Button>
    </section>
  );
}

const visitControl = 'ui-control justify-start text-start';
const visitLinkClass = buttonVariants({ variant: 'link', className: visitControl });
let nextSource = 0;

export type IdentifierCurrentVisitProps = {
  id: string;
  locale: string;
  origin?: IdentifierVisitOrigin | undefined;
  initialInspection?: IdentifierInspection | undefined;
  initialReview?: { property: string; candidate: string } | undefined;
  editorHref: string;
  transport: IdentifierEvidenceTransport;
};

/** This public reader and the Global correction workspace never share a response or source assertion. */
export const IdentifierCurrentVisit = candidateSession(IdentifierVisitBoundary);

function IdentifierVisitBoundary(props: IdentifierCurrentVisitProps) {
  const source = useMemo(() => ++nextSource, [props.transport]);
  const lifetime = useCatalogueLifetime(
    JSON.stringify([props.id, props.locale, props.origin, props.initialReview, props.initialInspection, source]),
  );
  return <IdentifierVisitReader key={lifetime.generation} {...props} lifetime={lifetime} />;
}

function IdentifierVisitReader({
  id,
  locale,
  origin,
  initialInspection,
  editorHref,
  transport,
  lifetime,
}: IdentifierCurrentVisitProps & { lifetime: ReturnType<typeof useCatalogueLifetime> }) {
  const o = { locale: locale as never };
  const [opened, setOpened] = useState(!!initialInspection);
  const [inspection, setInspection] = useState(initialInspection);
  const headingId = useId();
  const panelId = useId();
  // A return must settle against a fresh result even when both reads contain identical claims.
  const [reading, setReading] = useState(0);
  const region = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const targets = useRef(new Map<string, HTMLButtonElement>());
  const focusLease = useRef<ReturnType<typeof catalogueReturnFocus> | undefined>(undefined);
  const pending = useRef<
    | {
        focus: ReturnType<typeof catalogueReturnFocus>;
        previous: IdentifierEvidence;
        address: IdentifierInspection;
      }
    | undefined
  >(undefined);
  const query = useQuery({
    queryKey: ['identifier-public-origin', id, locale, lifetime.generation, reading],
    queryFn: async () => {
      const result = await transport.read();
      if (!lifetime.active()) throw new Error('Retired Identifier public reading');
      return result;
    },
    enabled: opened && origin?.kind !== 'unsupported',
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const result = query.isFetching || query.isError ? undefined : query.data;
  const evidence = result?.kind === 'ready' ? result.evidence : undefined;
  const statement = evidence && inspection ? identifierOccurrence(evidence, inspection) : undefined;
  useLayoutEffect(() => () => focusLease.current?.cancel(), []);
  useLayoutEffect(() => {
    const returning = pending.current;
    if (!returning || query.isPending || query.isFetching) return;
    pending.current = undefined;
    const key = `${returning.address.property}:${returning.address.statement}`;
    const exact = evidence && survivingIdentifierOccurrence(returning.previous, evidence, returning.address);
    const target = (exact && targets.current.get(key)) || heading.current;
    if (target) returning.focus.settle(target);
  }, [query.isPending, query.isFetching, evidence, query.isError, reading]);
  if (origin?.kind === 'unsupported') return null;
  return (
    <section
      ref={region}
      aria-labelledby={opened ? headingId : undefined}
      aria-busy={query.isFetching}
      data-slot="identifier-current-visit"
      className="mx-auto w-full min-w-0 max-w-4xl border-b border-border px-4 py-3 [overflow-wrap:anywhere] sm:px-6"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {opened && (
          <h2
            ref={heading}
            id={headingId}
            tabIndex={-1}
            className="min-w-0 scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.identifiers_public_heading({}, o)}
          </h2>
        )}
        <Button
          variant="ghost"
          className={visitControl}
          type="button"
          aria-controls={panelId}
          aria-expanded={opened}
          onClick={() => {
            if (!lifetime.active()) return;
            focusLease.current?.cancel();
            pending.current = undefined;
            setInspection(undefined);
            setReading((revision) => revision + 1);
            setOpened(!opened);
          }}
        >
          {opened ? m.catalogue_file_inspection_close({}, o) : m.identifiers_inspect_open({}, o)}
        </Button>
      </div>
      <div hidden={!opened} id={panelId}>
        {opened && (
          <div className="min-w-0 space-y-3 py-2">
            {!evidence && (
              <p role="status">
                {query.isFetching
                  ? m.candidate_loading({}, o)
                  : !origin
                    ? m.identifiers_public_unavailable({}, o)
                    : result?.kind === 'changed'
                      ? m.identifiers_origin_changed({}, o)
                      : result?.kind === 'missing'
                        ? m.identifiers_origin_missing({}, o)
                        : result?.kind === 'refused'
                          ? m.identifiers_origin_refused({}, o)
                          : m.identifiers_origin_unavailable({}, o)}
              </p>
            )}
            {evidence && (
              <p className="text-sm text-muted-foreground">
                {origin?.kind === 'realm'
                  ? origin.state === 'current' && origin.realmTitle
                    ? m.subject_context_selected({ title: origin.realmTitle }, o)
                    : m.identifiers_origin_realm({}, o)
                  : m.subject_context_global({}, o)}
              </p>
            )}
            {evidence && inspection ? (
              <>
                {statement ? (
                  <IdentifierOccurrence
                    evidence={evidence}
                    property={inspection.property}
                    statement={statement}
                    locale={locale}
                  />
                ) : (
                  <p role="status">{m.value_not_selected({}, o)}</p>
                )}
                <Button
                  variant="outline"
                  className={visitControl}
                  type="button"
                  onClick={() => {
                    if (!lifetime.active() || pending.current) return;
                    focusLease.current?.cancel();
                    focusLease.current = catalogueReturnFocus(region.current!.ownerDocument, lifetime.active);
                    pending.current = {
                      focus: focusLease.current,
                      previous: evidence,
                      address: inspection,
                    };
                    setInspection(undefined);
                    setReading((revision) => revision + 1);
                  }}
                >
                  {m.identifiers_inspect_return({}, o)}
                </Button>
              </>
            ) : evidence ? (
              <>
                <p className="text-base font-medium" lang={pageText(evidence.subject.labels, locale).lang}>
                  {pageText(evidence.subject.labels, locale).text}
                </p>
                {!evidence.properties.some((property) => evidence.subject.statements[property]?.length) && (
                  <p>{m.facts_no_value({}, o)}</p>
                )}
                {evidence.properties
                  .filter((property) => evidence.subject.statements[property]?.length)
                  .map((property, fieldIndex) => (
                    <section
                      key={property}
                      aria-labelledby={`${headingId} ${headingId}-field-${fieldIndex}`}
                      className="grid min-w-0 gap-x-6 gap-y-1 border-t border-border py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]"
                    >
                      <h3
                        id={`${headingId}-field-${fieldIndex}`}
                        lang={pageText(evidence.definitions.properties[property]?.labels, locale).lang}
                        className="font-semibold"
                      >
                        {pageText(evidence.definitions.properties[property]?.labels, locale).text}
                      </h3>
                      <ol className="min-w-0 divide-y divide-border">
                        {(evidence.subject.statements[property] ?? []).map((item, index) => {
                          const address = { property, statement: item.id };
                          const citation =
                            evidence.subject.statements[property]!.length > 1
                              ? item.references[0]?.parts.find(
                                  (part) => part.property.data_type === 'url' && part.value.type === 'value',
                                )
                              : undefined;
                          return (
                            <li
                              key={item.id}
                              aria-labelledby={`${headingId}-claim-${fieldIndex}-${index}`}
                              className="min-w-0 space-y-2 py-4 first:pt-0 last:pb-0"
                            >
                              <h4
                                id={`${headingId}-claim-${fieldIndex}-${index}`}
                                className={
                                  evidence.subject.statements[property]!.length > 1
                                    ? 'text-sm text-muted-foreground'
                                    : 'sr-only'
                                }
                              >
                                {m.facts_selected_value({ number: index + 1 }, o)}
                              </h4>
                              <div dir="auto" className="min-w-0 text-lg font-medium leading-snug wrap-anywhere">
                                <CandidateValue snak={item} related={evidence.related} locale={locale} />
                              </div>
                              {citation && typeof citation.value.content === 'string' && (
                                <p className="text-sm text-muted-foreground wrap-anywhere">
                                  {m.sources_citations({}, o)} · <bdi>{citation.value.content}</bdi>
                                </p>
                              )}
                              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                                <Button
                                  variant="outline"
                                  type="button"
                                  className={visitControl}
                                  ref={(node) => {
                                    const key = `${property}:${item.id}`;
                                    if (node) targets.current.set(key, node);
                                    else targets.current.delete(key);
                                  }}
                                  onClick={(event) => {
                                    if (!lifetime.active()) return;
                                    const keyboard =
                                      event.detail === 0 &&
                                      event.currentTarget.ownerDocument.activeElement === event.currentTarget;
                                    focusLease.current?.cancel();
                                    flushSync(() => setInspection(address));
                                    if (keyboard && lifetime.active()) heading.current?.focus();
                                  }}
                                >
                                  {m.identifiers_inspect_exact({}, o)}
                                </Button>
                                <a className={visitLinkClass} href={identifierInspectionHref(editorHref, address)}>
                                  {m.identifiers_inspect_link({}, o)}
                                </a>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </section>
                  ))}
              </>
            ) : null}
            {!(evidence && inspection) && (
              <Button
                variant="outline"
                type="button"
                className={visitControl}
                aria-disabled={query.isFetching}
                onClick={() => {
                  if (!lifetime.active() || query.isFetching) return;
                  focusLease.current?.cancel();
                  pending.current = undefined;
                  setInspection(undefined);
                  setReading((revision) => revision + 1);
                }}
              >
                {m.identifiers_public_reload({}, o)}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Existing fact values preserve the literal, qualifier ordering and separate reference groups. */
export function IdentifierOccurrence({
  evidence,
  property,
  statement,
  locale,
}: {
  evidence: IdentifierEvidence;
  property: string;
  statement: NonNullable<ReturnType<typeof identifierOccurrence>>;
  locale: string;
}) {
  const o = { locale: locale as never };
  const label = (id: string) =>
    pageText(evidence.definitions.properties[id]?.labels ?? evidence.related[id]?.labels, locale);
  return (
    <article
      data-slot="identifier-exact-occurrence"
      className="min-w-0 space-y-4 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:max-w-full [&_a]:items-center [&_a]:wrap-anywhere [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-ring"
    >
      <dl className="grid min-w-0 gap-2 border-y border-border py-3 text-sm sm:grid-cols-3 [&_dt]:text-muted-foreground sm:[&_dd]:mt-1 [&_dd]:font-medium max-sm:[&>div]:grid max-sm:[&>div]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div>
          <dt>{m.identifiers_inspect_holder({}, o)}</dt>
          <dd lang={pageText(evidence.subject.labels, locale).lang}>
            {pageText(evidence.subject.labels, locale).text}
          </dd>
        </div>
        <div>
          <dt>{m.identifiers_inspect_property({}, o)}</dt>
          <dd lang={label(property).lang}>{label(property).text}</dd>
        </div>
        <div>
          <dt>{m.identifiers_inspect_rank({}, o)}</dt>
          <dd>{statement.rank === 'preferred' ? m.candidate_rank_preferred({}, o) : m.candidate_rank_normal({}, o)}</dd>
        </div>
      </dl>
      <div dir="auto" className="min-w-0 text-xl font-medium leading-relaxed wrap-anywhere">
        <CandidateValue snak={statement} related={evidence.related} locale={locale} />
      </div>
      {!!statement.qualifiers.length && (
        <dl className="min-w-0 space-y-2 text-sm">
          {statement.qualifiers.map((part, index) => (
            <div key={index} className="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
              <dt lang={label(part.property.id).lang} className="text-muted-foreground">
                {label(part.property.id).text}
              </dt>
              <dd dir="auto" className="min-w-0 wrap-anywhere">
                <CandidateValue snak={part} related={evidence.related} locale={locale} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <StatementReferenceGroups
        references={statement.references}
        locale={locale}
        label={label}
        value={(part) => <CandidateValue snak={part} related={evidence.related} locale={locale} />}
      />
    </article>
  );
}
