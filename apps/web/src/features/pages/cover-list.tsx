import { useContext, useRef, useState, type ReactNode } from 'react';
import { ReleaseFeedCard, type ReleaseCardVisit } from '../catalogue/game-reader/reading/release-card';
import { editionProperty, gameReleaseType } from '../catalogue/work-release-cards';
import { creditDestinationHref } from '../catalogue/credit-inspection/destinations';
import { CreditInspectionAction, CreditVisitReturn } from '../catalogue/credit-inspection/return';
import type { CreditAssertion, CreditVisit } from '../catalogue/credit-inspection/model';
import { CreditInspectionSession } from '../catalogue/credit-inspection/session';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import {
  Cover,
  fallbackListFactProperties,
  fallbackListPresentation,
  parseListPresentation,
  sharedRatio,
  type ListPresentation,
} from '@rezics/ui/cover';
import { Button } from '@rezics/ui/shadcn/button';
import { SubjectDetailContext } from './reading-overview';
import { SubjectListPreview } from './subject-list-preview';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { MetaLine } from '@rezics/ui/meta-line';
import { CoverCard, CoverGrid, CoverPreview } from '@rezics/ui/cover-card';
import { coverSrc } from '../../media/cover-src';
import { isAssetShelf } from '../../library/asset-shelf';
import { coverOf, coverSubject } from '../../media/summary';
import { listKeyFacts } from '../../media/type-presentation';
import type { Fact } from '../../search/results';
import { relationTargetHref } from './edition-work';
import type { Item, RowValue } from './overview-context';
import { QualifiedCredit } from './qualified-credit';
import { SpoilerBlur } from '@rezics/ui/spoiler-blur';
import { m } from '../../paraglide/messages.js';
import { PlainLink, type LinkProps } from './shared';
import { CatalogueSecondary } from './catalogue-list-context/secondary';
import { catalogueText, type CatalogueRowContext } from './catalogue-list-context/model';
import { WorkShelf, workDescription } from './work-shelf';

export function isExactEdition(item: Item, work?: string | null): boolean {
  if (item.summary?.type === gameReleaseType) {
    const assertion = item.credit?.statement;
    return (
      !!work &&
      item.summary.id === item.id &&
      item.credit?.holder === item.id &&
      assertion?.property.id === editionProperty &&
      assertion.id === item.statement &&
      assertion.value.type === 'value' &&
      assertion.value.content === work
    );
  }
  return item.type === 'bf:Instance' || item.summary?.types?.includes('bf:Instance') === true;
}

/** DTO object allocation and member order do not change an accepted relation's content. */
function contentIdentity(value: unknown): string {
  return JSON.stringify(value, (_key, part: unknown) =>
    part && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)))
      : part,
  );
}

/** One current relation, keeping full credit facts separate from ordinary card metadata. */
export function ItemCard({
  item,
  value,
  headingLevel = 3,
  link,
  listPresentationFor,
  facts,
  credit = false,
  creditRole,
  creditLinkLabel,
  openExactEdition = false,
  releaseVisit,
  compactRow = false,
  titleDetail,
  discovery = false,
  catalogue,
  inspect,
  showSources = true,
  inspection,
  retireInspection,
  creditVisit,
  destinationHref,
  gatedDetails,
  returnTo,
}: {
  item: Item & { release?: { platforms: string[]; languages: string[]; name: string } };
  value: RowValue & { subject?: string | null; subjectLabel?: string | undefined };
  headingLevel?: 2 | 3;
  link?: RowValue['link'];
  listPresentationFor?: (types: readonly string[]) => ListPresentation | undefined;
  facts?: Readonly<Record<string, readonly Fact[]>>;
  credit?: boolean;
  creditRole?: string | undefined;
  creditLinkLabel?: string | undefined;
  openExactEdition?: boolean;
  releaseVisit?: ReleaseCardVisit;
  compactRow?: boolean;
  titleDetail?: ReactNode;
  discovery?: boolean;
  catalogue?: CatalogueRowContext;
  inspect?: (trigger: HTMLButtonElement) => void;
  showSources?: boolean;
  inspection?: ReactNode;
  retireInspection?: () => void;
  creditVisit?: CreditVisit | undefined;
  destinationHref?: string;
  gatedDetails?: ReactNode;
  returnTo?: string | undefined;
}) {
  const title = item.label.text || value.unlabelled;
  const subject = coverSubject(item.id, title, item.summary, item.type);
  const releasedPresentation = catalogue?.presentation ?? parseListPresentation(listPresentationFor?.(subject.types));
  const listPresentation = releasedPresentation ?? fallbackListPresentation(subject.types);
  const keyFacts = listKeyFacts(
    catalogue ? catalogue.facts : facts,
    releasedPresentation?.keyFacts ?? fallbackListFactProperties(subject.types),
    [],
    value.locale,
  );
  const notes = [
    ...keyFacts.map((fact, index) => (
      <span key={index} lang={fact.lang} data-property={fact.property}>
        {catalogue ? catalogueText(fact.text) : fact.text}
      </span>
    )),
    ...item.notes,
  ];
  const cover = {
    subject,
    cover: coverOf(item.summary),
    src: coverSrc,
    ...(listPresentation ? { listPresentation } : {}),
    suitability: value.reader.suitability,
    labels: value.labels.cover,
  };
  const destination =
    destinationHref ?? item.href ?? relationTargetHref({ id: item.id, label: title }, value.locale, value.context);
  const creditHref = (href: string) =>
    creditVisit && item.credit
      ? creditDestinationHref(href, creditVisit, item.credit, value.locale, withSubjectVisitReturn)
      : href;
  const creditedDestination = creditHref(destination);
  const href = returnTo ? withSubjectVisitReturn(creditedDestination, returnTo, value.locale) : creditedDestination;
  const creditValue =
    creditVisit && item.credit
      ? {
          ...value,
          link: (props: LinkProps) => <value.link {...props} href={creditHref(props.href)} />,
        }
      : value;
  const exactEdition = openExactEdition && isExactEdition(item, value.subject);
  const software = exactEdition && item.summary?.type === gameReleaseType;
  const fit = software && item.release ? [...item.release.platforms, ...item.release.languages] : [];
  const TitleLink = link ?? (exactEdition ? PlainLink : value.link);
  const description = discovery ? workDescription(item.summary?.description, title) : null;
  const renderCard = (preview: boolean) =>
    credit ? (
      <QualifiedCredit
        title={title}
        titleLang={item.label.lang}
        href={href}
        cover={cover}
        notes={notes}
        qualified={item.qualified ?? []}
        creditedSubject={
          creditVisit?.stream.kind === 'links' || item.credit?.holder === item.id ? value.subjectLabel : item.label.text
        }
        creditRole={creditRole}
        linkLabel={creditLinkLabel}
        value={creditValue}
        inspection={
          !preview && inspect ? (
            <div hidden={!showSources}>
              <CreditInspectionAction
                statement={item.statement!}
                locale={value.locale}
                onOpen={inspect}
                onRetire={retireInspection ?? (() => {})}
              >
                {inspection}
              </CreditInspectionAction>
            </div>
          ) : undefined
        }
      />
    ) : compactRow && software && releaseVisit && !item.gated && item.summary && !preview ? (
      <ReleaseFeedCard
        summary={item.summary}
        title={title}
        titleLang={item.label.lang}
        linkLabel={[title, ...fit, ...item.notes].join(' · ')}
        menuTitle={item.release?.name}
        headingLevel={headingLevel}
        locale={value.locale}
        href={href}
        canonicalHref={destination}
        visit={releaseVisit}
        coverOptions={{
          suitability: value.reader.suitability,
          labels: value.labels.cover,
          ...(listPresentation ? { listPresentation } : {}),
        }}
        byline={fit.length > 0 && <MetaLine items={fit} />}
        metadata={notes.length > 0 && <MetaLine items={notes} />}
      />
    ) : compactRow ? (
      <ContentItemFrame
        className={
          catalogue
            ? 'flex min-h-14 min-w-0 items-center gap-3 border-b border-border/70 py-2'
            : 'flex min-w-0 items-center gap-3 py-1'
        }
      >
        {(!catalogue || cover.cover) && <Cover {...cover} decorative size="xs" />}
        <div
          className={
            software
              ? 'grid min-w-0 flex-1 items-baseline gap-x-5 gap-y-1 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
              : 'min-w-0 flex-1 space-y-1'
          }
        >
          <ContentItemHeading level={headingLevel} className="text-sm font-semibold leading-snug wrap-anywhere">
            {preview || (catalogue && !catalogue.context.target) ? (
              <bdi lang={item.label.lang}>{title}</bdi>
            ) : (
              <ContentItemTitleLink
                as={TitleLink}
                data-slot="cover-card-title"
                aria-label={
                  software && (fit.length || item.notes.length) ? [title, ...fit, ...item.notes].join(' · ') : undefined
                }
                href={href}
                lang={item.label.lang}
                className={
                  titleDetail
                    ? 'block focus-visible:outline-2 focus-visible:outline-ring'
                    : 'focus-visible:outline-2 focus-visible:outline-ring'
                }
              >
                {title}
                {titleDetail}
              </ContentItemTitleLink>
            )}
          </ContentItemHeading>
          {fit.length > 0 && item.release && (
            <div className="min-w-0 text-sm wrap-anywhere @2xl:row-span-2 @2xl:self-center">
              <MetaLine
                className="font-semibold"
                items={item.release.platforms.map((platform) => (
                  <bdi key={platform}>{platform}</bdi>
                ))}
              />
              {item.release.platforms.length > 0 && item.release.languages.length > 0 && (
                <span aria-hidden className="@2xl:hidden">
                  {' '}
                  ·{' '}
                </span>
              )}
              <MetaLine
                className="@2xl:block"
                items={item.release.languages.map((language) => (
                  <bdi key={language}>{language}</bdi>
                ))}
              />
            </div>
          )}
          {!preview && catalogue?.context.state === 'ready' ? (
            <CatalogueSecondary context={catalogue.context} title={title} value={value} />
          ) : notes.length ? (
            <MetaLine items={notes} className="block text-sm text-muted-foreground wrap-anywhere" />
          ) : null}
        </div>
      </ContentItemFrame>
    ) : (
      <CoverCard
        headingLevel={headingLevel}
        link={TitleLink}
        {...(creditLinkLabel ? { linkLabel: creditLinkLabel } : {})}
        {...(!preview && (!catalogue || catalogue.context.target) ? { href } : {})}
        title={title}
        {...(item.label.lang ? { titleLang: item.label.lang } : {})}
        cover={cover}
        secondary={
          !preview && description ? (
            description
          ) : !preview && catalogue?.context.state === 'ready' ? (
            <CatalogueSecondary context={catalogue.context} title={title} value={value} />
          ) : notes.length ? (
            <MetaLine items={notes} />
          ) : null
        }
      />
    );
  const card = renderCard(false);
  const cardWithSupport =
    !item.gated && item.supportSlot ? (
      <div className="min-w-0 space-y-2">
        {card}
        {item.supportSlot}
      </div>
    ) : (
      card
    );
  // Only rendered facts and the resolved presentation matter, not adapter function identity or unused facts.
  const disclosure = contentIdentity([keyFacts, listPresentation]);
  return item.gated ? (
    <SpoilerBlur
      key={disclosure}
      resetKey={value.reader.spoilerLevel}
      label={value.spoilerShow}
      hideLabel={value.labels.spoilerHide ?? m.subject_spoiler_hide({}, { locale: value.locale as never })}
      defer={!credit || !!gatedDetails}
      placeholder={credit && !gatedDetails ? undefined : renderCard(true)}
      onOpenChange={(open) => {
        if (!open) retireInspection?.();
      }}
    >
      {card}
      {gatedDetails}
    </SpoilerBlur>
  ) : (
    cardWithSupport
  );
}

/**
 * Qualified credits stay semantic rows at every width and use their shared card as the visual frame. Ordinary
 * subjects remain cards with their Type's list frame. The shared ratio is the fallback for unknown Types; a Zone's
 * appearance fixes that composition. Ordinary card previews snap on phones and use a grid from `sm` up. `label`
 * names the list for assistive technology.
 */
export function CoverList({
  items,
  value,
  label,
  headingLevel = 3,
  itemVisit,
  preview = false,
  fixedDensity = false,
  listPresentationFor,
  memberFacts,
  openExactEditions = false,
  compactRows = false,
  discovery,
  memberCatalogue,
  creditRole,
  creditVisit,
  returnTo,
}: {
  items: Item[];
  value: RowValue & { subject?: string | null; subjectLabel?: string | undefined };
  label: string;
  headingLevel?: 2 | 3;
  /** Optional per-row destination and disclosed assertion focus for bounded visit adapters. */
  itemVisit?: (item: Item) =>
    | {
        link?: RowValue['link'];
        release?: ReleaseCardVisit;
        returnTo?: string | undefined;
        holder?: string;
        details?: ReactNode;
        returnTo?: string;
        href?: string;
        rowId?: string;
        linkLabel?: string;
        titleDetail?: ReactNode;
      }
    | undefined;
  preview?: boolean;
  fixedDensity?: boolean;
  /** Optional adapter for a presentation already resolved from the current released Type hierarchy. */
  listPresentationFor?: (types: readonly string[]) => ListPresentation | undefined;
  /** Already supplied current-page facts by member ID. No fact producer or per-member read is implied. */
  memberFacts?: Readonly<Record<string, Readonly<Record<string, readonly Fact[]>>>>;
  /** Keep the source list open for exact book editions and game releases. */
  openExactEditions?: boolean;
  /** Keep identifying notes alongside a small cover in a list of related works or editions. */
  compactRows?: boolean;
  /** Browse a bounded set of works, with the full list reachable from its heading. */
  discovery?: { heading?: ReactNode } | undefined;
  /** Current native TypeList rows only; this public seam never carries personal state or actions. */
  memberCatalogue?: Readonly<Record<string, CatalogueRowContext>>;
  /** The current role heading. An unqualified credit still uses the same compact list. */
  creditRole?: string | undefined;
  creditVisit?: CreditVisit | undefined;
  /** The current full relation view for rows without a more specific return. */
  returnTo?: string | undefined;
}) {
  const creditRoot = useRef<HTMLDivElement>(null);
  const detail = useContext(SubjectDetailContext);
  const [sourcesOwner, setSourcesOwner] = useState<object>();
  const context = value.context;
  const disclosure = [
    value.subject,
    context?.id,
    context?.population.kind,
    context?.population.kind === 'realm' ? context.population.id : undefined,
    value.locale,
    value.reader.spoilerLevel,
    value.reader.suitability,
    value.unlabelled,
  ];
  const assetGrid =
    !!itemVisit &&
    !fixedDensity &&
    value.ratio === '4:3' &&
    items.length > 0 &&
    items.every((item) => isAssetShelf(item.type));
  const ratio = assetGrid
    ? '16:9'
    : (value.ratio ??
      sharedRatio(items.map((item) => coverSubject(item.id, item.label.text, item.summary, item.type))));
  const visitIdentity = contentIdentity([creditVisit, disclosure]);
  const visitOwner = useRef({ identity: visitIdentity });
  if (visitOwner.current.identity !== visitIdentity) visitOwner.current = { identity: visitIdentity };
  const owner = visitOwner.current;
  const [inspection, setInspection] = useState<{
    owner: object;
    identity: string;
    credit: CreditAssertion;
    visit: CreditVisit;
    title: string;
    trigger: HTMLButtonElement;
  }>();
  const liveInspection =
    inspection?.owner === owner && items.some((item) => contentIdentity(item) === inspection.identity)
      ? inspection
      : undefined;
  function closeInspection() {
    if (visitOwner.current !== owner || !liveInspection) return;
    const trigger = liveInspection.trigger;
    setInspection(undefined);
    if (trigger.isConnected) trigger.focus();
  }
  const creditPreview = detail && preview && !!creditVisit && items.some((item) => item.credit);
  const showSources = !creditPreview || sourcesOwner === owner || !!liveInspection;
  const inspector = liveInspection ? (
    <CreditInspectionSession
      key={liveInspection.identity}
      id={liveInspection.visit.person}
      address={visitIdentity}
      credit={liveInspection.credit}
      visit={liveInspection.visit}
      title={liveInspection.title}
      propertyLabel={liveInspection.visit.propertyLabel}
      locale={value.locale}
      onClose={closeInspection}
      returnFocus={() =>
        visitOwner.current === owner && liveInspection.trigger.isConnected ? liveInspection.trigger : null
      }
    />
  ) : null;
  const credits = creditRole !== undefined || !!creditVisit || items.some((item) => (item.qualified?.length ?? 0) > 0);
  const occurrences = new Map<string, number>();
  const cards = items.map((item) => {
    // Item has no revision field: compare its delivered content even when a statement ID is reused.
    // Count only identical occurrences, so distinct statements to the same target survive reordering.
    const publicItem = Object.fromEntries(Object.entries(item).filter(([field]) => field !== 'supportSlot'));
    const identity = contentIdentity([publicItem, disclosure]);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    const key = `${identity}:${occurrence}`;
    const visit = itemVisit?.(item);
    const facts = memberFacts && Object.hasOwn(memberFacts, item.id) ? memberFacts[item.id] : undefined;
    const card = (
      <ItemCard
        key={key}
        gatedDetails={item.gated ? visit?.details : null}
        item={item}
        value={value}
        headingLevel={headingLevel}
        {...(visit?.link ? { link: visit.link } : {})}
        {...(visit?.release ? { releaseVisit: visit.release } : {})}
        {...(visit?.href ? { destinationHref: visit.href } : {})}
        returnTo={visit?.returnTo ?? returnTo}
        credit={credits}
        creditLinkLabel={visit?.linkLabel}
        creditRole={creditRole}
        showSources={showSources}
        {...(item.credit && creditVisit
          ? {
              creditVisit,
              inspection: liveInspection?.identity === contentIdentity(item) ? inspector : null,
              retireInspection: () =>
                setInspection((current) => (current?.identity === contentIdentity(item) ? undefined : current)),
              inspect: (trigger: HTMLButtonElement) => {
                if (visitOwner.current !== owner) return;
                setInspection({
                  owner,
                  identity: contentIdentity(item),
                  credit: item.credit!,
                  visit: creditVisit,
                  title: item.label.text || value.unlabelled,
                  trigger,
                });
              },
            }
          : {})}
        openExactEdition={openExactEditions}
        compactRow={compactRows}
        titleDetail={visit?.titleDetail}
        discovery={!!discovery}
        {...(memberCatalogue && Object.hasOwn(memberCatalogue, item.id) ? { catalogue: memberCatalogue[item.id] } : {})}
        {...(listPresentationFor ? { listPresentationFor } : {})}
        {...(facts ? { facts } : {})}
      />
    );
    return credits ? (
      <li key={key} id={visit?.rowId}>
        <div data-statement={item.gated ? undefined : item.statement} data-credit-target={item.gated ? undefined : item.id}>
          {card}
        </div>
        {!item.gated && visit?.details}
      </li>
    ) : (
      <div
        key={key}
        role="listitem"
        id={visit?.rowId}
        data-work={discovery && !item.gated ? item.id : undefined}
        data-statement={item.statement}
        {...(item.statement && visit?.holder
          ? { 'data-connection-statement': item.statement, 'data-connection-holder': visit.holder }
          : {})}
        className={visit?.details ? 'min-w-0 [&>[data-slot=cover-card]]:h-auto' : 'min-w-0'}
      >
        {card}
        {!item.gated && visit?.details}
      </div>
    );
  });
  if (credits) {
    return (
      <div className="@container" ref={creditRoot} tabIndex={-1} aria-label={label}>
        {creditVisit && (
          <CreditVisitReturn
            visit={creditVisit}
            items={items}
            root={creditRoot}
            locale={value.locale}
            retired={!!inspection && !liveInspection}
            open={(item, trigger) => {
              if (visitOwner.current === owner && item.credit) {
                if (creditPreview) setSourcesOwner(owner);
                setInspection({
                  owner,
                  identity: contentIdentity(item),
                  credit: item.credit,
                  visit: creditVisit,
                  title: item.label.text || value.unlabelled,
                  trigger,
                });
              }
            }}
          />
        )}
        <SubjectListPreview
          locale={value.locale}
          label={label}
          count={cards.length}
          limit={creditPreview ? 6 : cards.length}
          fullHref={undefined}
        >
          {(visible) => (
            <ul
              aria-label={label}
              className={
                creditRole !== undefined
                  ? 'flex min-w-0 flex-col gap-1 [&>li]:py-1.5'
                  : 'grid min-w-0 gap-x-6 gap-y-3 @2xl:grid-cols-2'
              }
            >
              {cards.slice(0, visible)}
            </ul>
          )}
        </SubjectListPreview>
        {creditPreview && (
          <Button
            data-slot="credit-sources-toggle"
            type="button"
            variant={showSources ? 'secondary' : 'ghost'}
            size="sm"
            className="ui-touch-target mt-2 text-muted-foreground"
            aria-pressed={showSources}
            disabled={!!liveInspection}
            onClick={() => setSourcesOwner(showSources ? undefined : owner)}
          >
            {m.subject_sources({}, { locale: value.locale as never })}
            <span className="sr-only"> {label}</span>
          </Button>
        )}
      </div>
    );
  }
  if (discovery) {
    return (
      <WorkShelf key={visitIdentity} locale={value.locale} ratio={ratio} label={label} heading={discovery.heading}>
        {cards}
      </WorkShelf>
    );
  }
  if (compactRows) {
    return (
      <div
        role="list"
        aria-label={label}
        className={
          openExactEditions && !preview && itemVisit && items.some((item) => item.summary?.type === gameReleaseType)
            ? '@container min-w-0 divide-y divide-border/70 border-y border-border/70'
            : items.every((item) => item.summary?.type === gameReleaseType)
              ? '@container min-w-0 divide-y divide-border/70 [&>div]:py-1'
              : preview
                ? 'grid min-w-0 gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3'
                : 'grid min-w-0 grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2'
        }
      >
        {cards}
      </div>
    );
  }
  if (preview) {
    return (
      <CoverPreview ratio={ratio} label={label}>
        {cards}
      </CoverPreview>
    );
  }
  return (
    <div data-layout="cover-grid" role="list" aria-label={label}>
      <CoverGrid
        ratio={ratio}
        fixedDensity={fixedDensity}
        layout={assetGrid ? 'discovery' : 'density'}
        {...((memberCatalogue || assetGrid) && itemVisit && value.ratio === '4:3' && !fixedDensity
          ? { density: 'large' as const }
          : {})}
      >
        {cards}
      </CoverGrid>
    </div>
  );
}
