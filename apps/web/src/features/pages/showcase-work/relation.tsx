import { IdentifierDetail } from '../../../resource-identifier';
import { ResourceDetails } from '../../../resource-details';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import { subjectHref, subjectUrlForView } from '../../../subject/subject-href';
import type { Related } from '../../../subject/read-contract';
import { CandidateValue } from '../scalar-value';
import { ItemCard } from '../cover-list';
import { relationTargetHref } from '../edition-work';
import type { Item, OverviewValue } from '../overview-context';
import { isRecord, pageText, spoilerLevel, type Snak } from '../shared';
import { SpoilerBlur } from '../values';
import { ValueExplanationEntry } from '../../catalogue/value-explanation-entry';
import type { WorkReturnFocus } from './return';
import { withSubjectVisitReturn } from '../subject-visit-navigation';
import type { PageLink } from '../shared';
import { workTargetKind, type DirectedWorkRelation } from './model';

export function kindLabel(kind: DirectedWorkRelation['kind'], locale: string) {
  const o = { locale: locale as never };
  switch (kind) {
    case 'visual-novel':
      return m.work_franchise_kind_visual_novel({}, o);
    case 'game':
      return m.work_franchise_kind_game({}, o);
    case 'screen':
      return m.work_franchise_kind_screen({}, o);
    case 'book':
      return m.work_franchise_kind_book({}, o);
    case 'book-series':
      return m.work_franchise_kind_book_series({}, o);
    case 'episode':
      return m.work_franchise_kind_episode({}, o);
    case 'person':
      return m.work_franchise_kind_person({}, o);
    case 'organization':
      return m.work_franchise_kind_organization({}, o);
  }
}

const action =
  'inline-flex max-w-full items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

// The session can resolve while a reader is on a link. Keep its component identity until its destination changes.
function useWorkLink(Link: PageLink, returnTo: string, locale: string) {
  return useMemo<PageLink>(
    () => (props) => <Link {...props} href={withSubjectVisitReturn(props.href, returnTo, locale)} />,
    [Link, returnTo, locale],
  );
}

/** Work assertions use ordinary cards and values, never the qualified-credit inspector. */
export function WorkRelation({
  relation,
  item,
  value,
  label,
  returnHref,
  grouped = false,
  connectionsHref,
  evidenceReturn = returnHref,
  restoreFocus,
}: {
  relation: DirectedWorkRelation;
  item: Item;
  value: OverviewValue;
  label: string;
  returnHref: string;
  grouped?: boolean;
  connectionsHref?: string;
  evidenceReturn?: string;
  restoreFocus?: WorkReturnFocus | undefined;
}) {
  const heading = useId();
  const explanation = useRef<HTMLDetailsElement>(null);
  const browse = useRef<HTMLDivElement>(null);
  const evidence = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!restoreFocus?.current()) return;
    const target =
      restoreFocus.control === 'evidence' ? evidence.current : browse.current?.querySelector<HTMLElement>('a');
    if (!target) return;
    target.focus({ preventScroll: true });
    restoreFocus.complete();
  }, [restoreFocus]);
  const o = { locale: value.locale as never };
  const holderLabel = relation.direction === 'in' ? relation.label : (value.subjectLabel ?? value.unlabelled);
  const holder = subjectHref({ id: relation.holder, label: holderLabel }, value.locale);
  const EndpointLink = useWorkLink(value.link, returnHref, value.locale);
  const Link = useWorkLink(value.link, evidenceReturn, value.locale);
  const HolderLink = relation.direction === 'in' ? EndpointLink : Link;
  const metadata: unknown = Reflect.get(relation.statement, 'rezics');
  const related: Related = {
    ...relation.related,
    ...(relation.direction === 'in' && value.subject
      ? {
          [value.subject]: { labels: { [value.locale]: value.subjectLabel ?? value.unlabelled } },
        }
      : {}),
  };
  const target = related[relation.id];
  const targetLabel = pageText(target?.labels, value.locale);
  const title = targetLabel.text ? targetLabel : item.label;
  const kind = kindLabel(relation.kind, value.locale);
  const currentKind = workTargetKind(value.subjectType);
  const currentLabel = currentKind ? kindLabel(currentKind, value.locale) : undefined;
  const holderKind = relation.direction === 'in' ? kind : currentLabel;
  const linkedKind = relation.direction === 'in' ? currentLabel : kind;
  const propertyLabel = (property: string) => {
    const released = value.candidatePropertyLabel?.(property);
    return (
      (released && released !== value.unlabelled ? released : '') ||
      pageText(related[property]?.labels, value.locale).text ||
      value.unlabelled
    );
  };
  const part = (snak: Snak, index: number) => (
    <div key={index} className="min-w-0 space-y-1">
      <dt className="text-sm text-muted-foreground">{propertyLabel(snak.property.id)}</dt>
      <dd>
        <CandidateValue snak={snak} related={related} locale={value.locale} subject={relation.holder} link={Link} />
      </dd>
    </div>
  );
  const content = (
    <div
      className="min-w-0 space-y-2 border-t border-border/60 py-3 [overflow-wrap:anywhere]"
      data-original-holder={relation.holder}
      data-work-statement={relation.statement.id}
      data-work-holder={relation.holder}
    >
      <div className="flex min-w-0 flex-wrap items-start gap-x-6 gap-y-2">
        <div ref={browse} data-work-action="browse" className="min-w-0 flex-1 basis-60">
          <ItemCard
            credit
            creditLinkLabel={title.text ? `${title.text} · ${kind}` : undefined}
            item={{
              ...item,
              label: title,
              ...(target?.redirect
                ? {
                    href: relationTargetHref({ id: target.redirect, label: title.text }, value.locale, value.context),
                  }
                : {}),
              notes: [!grouped && label, kind, ...item.notes].filter((note): note is string => !!note),
              qualified: [],
              gated: false,
            }}
            value={value}
            returnTo={returnHref}
          />
        </div>
        {relation.statement.qualifiers.length > 0 && (
          <dl
            className="flex min-w-0 flex-1 basis-56 flex-wrap gap-x-5 gap-y-2 text-sm"
            aria-label={m.value_qualifiers({}, o)}
          >
            {relation.statement.qualifiers.map(part)}
          </dl>
        )}
      </div>
      <details
        ref={explanation}
        className="min-w-0 space-y-3 text-sm"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !explanation.current?.open) return;
          event.preventDefault();
          event.stopPropagation();
          explanation.current.open = false;
          explanation.current.querySelector('summary')?.focus();
        }}
      >
        <DisclosureSummary ref={evidence} data-work-action="evidence" className={`${action} cursor-pointer`}>
          {m.relation_evidence_title({}, o)}
        </DisclosureSummary>
        <h4 id={heading} className="font-semibold">
          {label} · {relation.direction === 'in' ? m.subject_connections_in({}, o) : m.subject_connections_out({}, o)}
        </h4>
        <div className="grid min-w-0 gap-2">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {holderKind && <span className="text-muted-foreground">{holderKind}</span>}
            <HolderLink href={holder.href} className={action}>
              <bdi>{holderLabel}</bdi>
            </HolderLink>
          </p>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {linkedKind && <span className="text-muted-foreground">{linkedKind}</span>}
            <CandidateValue
              snak={relation.statement}
              related={related}
              locale={value.locale}
              subject={relation.holder}
              link={relation.direction === 'out' ? EndpointLink : Link}
            />
          </div>
        </div>
        <section className="space-y-2" aria-label={m.sources_citations({}, o)}>
          <h5 className="font-medium">{m.sources_citations({}, o)}</h5>
          {relation.statement.references.length ? (
            <ol className="list-decimal space-y-3 ps-5">
              {relation.statement.references.map((reference, index) => (
                <li key={index}>
                  {reference.parts.length ? (
                    <dl className="space-y-2">{reference.parts.map(part)}</dl>
                  ) : (
                    m.value_reference_unavailable({}, o)
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p>{m.work_relation_citations_undisclosed({}, o)}</p>
          )}
          <p className="text-sm text-muted-foreground">{m.value_citation_scope({}, o)}</p>
        </section>
        <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={value.locale}>
          <dl className="space-y-2 text-sm">
            <IdentifierDetail
              label={m.catalogue_statement_id({}, o)}
              value={relation.statement.id}
              locale={value.locale}
            />
            <IdentifierDetail
              label={m.identifiers_inspect_property({}, o)}
              value={relation.property}
              locale={value.locale}
            />
            {isRecord(metadata) && typeof metadata.release === 'string' && typeof metadata.revision === 'number' && (
              <>
                <div>
                  <dt>{m.value_proposal_revision({}, o)}</dt>
                  <dd>{metadata.revision}</dd>
                </div>
                <IdentifierDetail
                  label={m.value_proposal_release({}, o)}
                  value={metadata.release}
                  locale={value.locale}
                />
              </>
            )}
          </dl>
        </ResourceDetails>
        <nav className="flex min-w-0 flex-wrap gap-3" aria-labelledby={heading}>
          <Link href={subjectUrlForView(holder, 'details')} className={action}>
            {m.subject_details({}, o)}
          </Link>
          <Link href={`${holder.href}/sources`} className={action}>
            {m.subject_sources({}, o)}
          </Link>
          <ValueExplanationEntry
            link={Link}
            returnTo={evidenceReturn}
            id={relation.holder}
            title={holderLabel}
            property={relation.property}
            statement={relation.statement.id}
            locale={value.locale}
            {...(value.context ? { context: value.context.id } : {})}
          />
          {connectionsHref && (
            <Link href={connectionsHref} className={action}>
              {m.subject_connections_title({}, o)}
            </Link>
          )}
        </nav>
      </details>
    </div>
  );
  return spoilerLevel(relation.statement) > value.reader.spoilerLevel ? (
    <SpoilerBlur
      defer
      resetKey={value.reader.spoilerLevel}
      label={value.spoilerShow}
      hideLabel={value.labels.spoilerHide}
    >
      {content}
    </SpoilerBlur>
  ) : (
    content
  );
}
