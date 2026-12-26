import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { pickText } from '@rezics/composition';
import { ResourceIdentifier } from '../../../resource-identifier';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { defaultReader, type Reader } from '../../../subject/reader';
import { PlainLink, fieldLabel, ProfileDetails, spoilerLevel, type LinkProps, type PageLink } from '../../pages/shared';
import {
  organizationHistoryVisitReturn,
  type OrganizationHistoryVisitReturn,
} from '../../pages/subject-visit-navigation';
import { catalogueEntries } from '../catalogue-entry';
import { ProfileSourceList } from '../music-reader-view';
import { profileSourceRecords } from '../music-reader';
import { organizationHistory, type OrganizationReading, type OrganizationFact } from './index';
import { useOrganizationEpisode, type OrganizationEpisode } from './reading/episode';
import {
  organizationHistoryAddress,
  organizationHistoryDestinationHref,
  replaceOrganizationHistoryAddress,
} from './reading/visit';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { OrganizationValue, organizationControl as control } from './reading/value';
import { SpoilerBlur } from '../../pages/values';
import { ProfileDetailsLink } from '../../pages/showcase-people/presentation';
import { ReadingOverviewContext, SubjectDetailContext } from '../../pages/reading-overview';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { OverviewSection } from '../../pages/overview-section';

const outlineControl = cn(buttonVariants({ variant: 'outline' }), 'ui-control justify-start text-start');

type Selection = {
  episode: number;
  id: string;
  property: string;
  opener: HTMLButtonElement;
  keyboard: boolean;
};
type Presentation = { read: OrganizationReading; locale: string; documents?: unknown; link: PageLink };

function organizationLocator(
  read: OrganizationReading,
  fact: OrganizationFact,
  keyboard: boolean,
  locale: string,
  realm?: string,
): OrganizationHistoryVisitReturn {
  return {
    holder: read.public.subject.id,
    context: read.public.subject.context,
    locale,
    ...(realm ? { realm } : {}),
    property: fact.property.id,
    candidate: fact.id,
    revision: fact.rezics.revision,
    release: fact.rezics.release,
    focus: keyboard ? 'keyboard' : 'pointer',
  };
}

/** Evidence is always attached to the inspected original assertion, never a similarly titled row. */
function Evidence({ fact, presentation }: { fact: OrganizationFact; presentation: Presentation }) {
  const { read, locale } = presentation;
  const o = { locale: locale as never };
  const label = (id: string) => pickText(read.release.properties[id]?.labels ?? {}, locale);
  return (
    <div className="min-w-0 space-y-4 border-s-2 border-border ps-4 text-sm leading-6 sm:ps-5">
      <p className="font-medium">
        {m.candidate_rank({}, o)}:{' '}
        {fact.rank === 'preferred'
          ? m.candidate_rank_preferred({}, o)
          : fact.rank === 'normal'
            ? m.candidate_rank_normal({}, o)
            : m.changes_rank_deprecated({}, o)}
      </p>
      {!!fact.qualifiers.length && (
        <section className="min-w-0 space-y-2 border-t border-border pt-3" aria-label={m.correction_qualifiers({}, o)}>
          <h5 className="text-sm font-semibold">{m.correction_qualifiers({}, o)}</h5>
          <dl className="space-y-2">
            {fact.qualifiers.map((part, index) => (
              <div
                key={index}
                className="grid min-w-0 gap-1 border-t pt-2 first:border-t-0 first:pt-0 sm:grid-cols-[minmax(7rem,0.35fr)_minmax(0,1fr)] sm:gap-4"
              >
                <dt lang={label(part.property.id).lang ?? undefined} className="text-sm text-muted-foreground">
                  {label(part.property.id).text || m.candidate_value_unavailable({}, o)}
                </dt>
                <dd className="min-w-0">
                  <OrganizationValue part={part} {...presentation} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <section className="min-w-0 space-y-2 border-t border-border pt-3">
        <h5 className="text-sm font-semibold">{m.correction_references({}, o)}</h5>
        {!fact.references.length && (
          <p className="text-sm text-muted-foreground">{m.organization_reader_no_citation({}, o)}</p>
        )}
        <ol className="divide-y divide-border">
          {fact.references.map((reference, index) => (
            <li key={reference.hash || index} className="min-w-0 py-3">
              <dl className="space-y-2">
                {reference.parts.map((part, at) => (
                  <div
                    key={at}
                    className="grid min-w-0 gap-1 border-t pt-2 first:border-t-0 first:pt-0 sm:grid-cols-[minmax(7rem,0.35fr)_minmax(0,1fr)] sm:gap-4"
                  >
                    <dt className="text-sm text-muted-foreground" lang={label(part.property.id).lang ?? undefined}>
                      {label(part.property.id).text || m.candidate_value_unavailable({}, o)}
                    </dt>
                    <dd className="min-w-0">
                      <OrganizationValue part={part} {...presentation} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ol>
      </section>
      <details className="border-t border-border pt-3">
        <NativeDisclosureSummary className={control}>{m.organization_reader_identity({}, o)}</NativeDisclosureSummary>
        <ResourceIdentifier full value={fact.id} label={m.catalogue_statement_id({}, o)} locale={locale} />
        <p>{m.changes_revision({ revision: fact.rezics.revision }, o)}</p>
      </details>
    </div>
  );
}

export function OrganizationReader({
  read,
  locale,
  source = read,
  reader = null,
  link = PlainLink,
  realm,
  documents,
  preferences: observedPreferences = defaultReader,
  currentHref,
  returnTo,
}: {
  read: OrganizationReading;
  locale: string;
  source?: object;
  reader?: string | null;
  link?: PageLink;
  realm?: string | undefined;
  documents?: unknown;
  preferences?: Reader | null;
  currentHref?: string | undefined;
  returnTo?: string | undefined;
}) {
  const observationSource = useMemo(() => ({ source, read, documents }), [source, read, documents]);
  const preferences = observedPreferences ?? defaultReader;
  const disclosure = JSON.stringify([preferences.spoilerLevel, preferences.suitability]);
  const { episode, available } = useOrganizationEpisode(
    observationSource,
    JSON.stringify([read.public.subject.id, read.public.subject.context, locale, realm]),
    reader,
    source,
    observedPreferences,
  );
  const [selected, setSelected] = useState<Selection>();
  const [changed, setChanged] = useState(false);
  const navigationHash = useRef<string | undefined>(undefined);
  const preservingReturn =
    typeof window !== 'undefined' &&
    navigationHash.current === window.location.hash &&
    !!organizationHistoryVisitReturn(window.location.hash);
  if (selected && (selected.episode !== episode.key || !available)) {
    setSelected(undefined);
    if (!preservingReturn) setChanged(true);
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const o = { locale: locale as never };
  const title = pickText(read.public.subject.labels, locale);
  const fallbackHref = subjectHref({ id: read.public.subject.id, label: title.text }, locale).href;
  const href = organizationHistoryAddress(
    currentHref ?? returnTo,
    fallbackHref,
    locale,
    read.public.subject.id,
    read.public.subject.context,
    realm,
  );
  const [returnHash, setReturnHash] = useState(() => (typeof window === 'undefined' ? '' : window.location.hash));
  const [navigationRevision, setNavigationRevision] = useState(0);
  const previousVisit = useRef({ episode: episode.key, href, navigationRevision });
  useEffect(() => {
    const update = () => setReturnHash(window.location.hash);
    const navigate = () => {
      navigationHash.current = organizationHistoryVisitReturn(window.location.hash) ? window.location.hash : undefined;
      update();
      setNavigationRevision((value) => value + 1);
    };
    update();
    window.addEventListener('hashchange', navigate);
    window.addEventListener('popstate', navigate);
    return () => {
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('popstate', navigate);
    };
  }, []);
  useLayoutEffect(() => {
    const previous = previousVisit.current;
    const addressChanged = previous.href !== href;
    const episodeChanged = previous.episode !== episode.key;
    const navigated = previous.navigationRevision !== navigationRevision;
    previousVisit.current = { episode: episode.key, href, navigationRevision };
    if (addressChanged) {
      setReturnHash(window.location.hash);
      return;
    }
    if (episodeChanged && !navigated && organizationHistoryVisitReturn(window.location.hash)) {
      if (navigationHash.current === window.location.hash) return;
      const address = organizationHistoryAddress(
        href,
        fallbackHref,
        locale,
        read.public.subject.id,
        read.public.subject.context,
        realm,
      );
      const hash = replaceOrganizationHistoryAddress(address);
      if (hash) setReturnHash(hash);
      navigationHash.current = undefined;
    }
  }, [
    episode.key,
    href,
    navigationRevision,
    fallbackHref,
    locale,
    read.public.subject.id,
    read.public.subject.context,
    realm,
  ]);
  const persistVisit = (fact?: OrganizationFact, keyboard = false) => {
    if (!episode.current()) return;
    const address = organizationHistoryAddress(
      href,
      fallbackHref,
      locale,
      read.public.subject.id,
      read.public.subject.context,
      realm,
      fact ? organizationLocator(read, fact, keyboard, locale, realm) : undefined,
    );
    const hash = replaceOrganizationHistoryAddress(address);
    if (hash) setReturnHash(hash);
  };
  const previousDisclosure = useRef(disclosure);
  useLayoutEffect(() => {
    if (previousDisclosure.current === disclosure) return;
    previousDisclosure.current = disclosure;
    const fact = selected && read.public.subject.statements[selected.property]?.find((fact) => fact.id === selected.id);
    if (fact && spoilerLevel(fact) > preferences.spoilerLevel && episode.current()) {
      persistVisit();
      setSelected(undefined);
    }
  }, [disclosure, selected, read, episode, preferences.spoilerLevel, persistVisit]);
  const lead = useContext(SubjectDetailContext);
  return (
    <OverviewSection
      data-slot="organization-reader"
      headingId={headingId}
      headingProps={{ ref: heading, tabIndex: -1 }}
      headingClassName="focus-visible:outline-2 focus-visible:outline-ring"
      title={m.organization_reader_title({}, o)}
      className={cn('space-y-4 [overflow-wrap:anywhere]', lead && '[&>[data-slot=subject-section-heading]]:sr-only')}
    >
      {available ? (
        <ReadingDisclosureScope.Provider value={`organization:${episode.key}`}>
          {changed && (
            <div className="space-y-3 border-s-2 border-border ps-4" role="status">
              <p className="leading-relaxed">{m.organization_reader_changed({}, o)}</p>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => {
                  if (!episode.current()) return;
                  setChanged(false);
                  heading.current?.focus();
                }}
              >
                {m.organization_reader_return({}, o)}
              </Button>
            </div>
          )}
          <OrganizationFacts
            key={episode.key}
            read={read}
            documents={documents}
            locale={locale}
            link={link}
            realm={realm}
            episode={episode}
            preferences={preferences}
            preferencesPrepared={observedPreferences !== null}
            selected={selected}
            select={(value) => {
              if (episode.current()) {
                setSelected(value);
                setChanged(false);
              }
            }}
            close={() => {
              if (!episode.current()) return;
              const opener = selected?.opener;
              persistVisit();
              setSelected(undefined);
              (opener?.isConnected ? opener : heading.current)?.focus();
            }}
            currentHref={href}
            returnHash={returnHash}
            persistVisit={persistVisit}
            finishNavigation={() => {
              navigationHash.current = undefined;
            }}
            focusHeader={() => heading.current?.focus()}
            reportChanged={() => setChanged(true)}
          />
        </ReadingDisclosureScope.Provider>
      ) : (
        <div className="min-w-0 space-y-3 border-t border-border pt-4">
          <p role="status" className="leading-relaxed text-muted-foreground">
            {m.organization_reader_unavailable({}, o)}
          </p>
          <a href={href} className={outlineControl}>
            {m.organization_reader_refresh({}, o)}
          </a>
        </div>
      )}
    </OverviewSection>
  );
}

function Inspection({
  fact,
  selected,
  presentation,
  correction,
  close,
  current,
}: {
  fact: OrganizationFact;
  selected: Selection;
  presentation: Presentation;
  correction: string;
  close: () => void;
  current: () => boolean;
}) {
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (selected.keyboard && current()) region.current?.focus();
  }, [selected]);
  const o = { locale: presentation.locale as never };
  const Link = presentation.link;
  return (
    <div
      ref={region}
      tabIndex={-1}
      role="region"
      aria-label={m.organization_reader_inspect({}, o)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
      }}
      className="min-w-0 scroll-mt-24 space-y-4 pt-3 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Evidence fact={fact} presentation={presentation} />
      <div className="space-y-3 border-t pt-3">
        <p className="text-sm leading-relaxed text-muted-foreground">{m.organization_reader_navigation({}, o)}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" variant="outline" className="ui-control" onClick={close}>
            {m.organization_reader_return({}, o)}
          </Button>
          <Link href={correction} className={control}>
            {m.facts_title({}, o)}
          </Link>
        </div>
      </div>
    </div>
  );
}

function OrganizationFacts({
  read,
  locale,
  link: Link,
  realm,
  episode,
  documents,
  preferences,
  preferencesPrepared,
  selected,
  select,
  close,
  currentHref,
  returnHash,
  persistVisit,
  finishNavigation,
  focusHeader,
  reportChanged,
}: {
  read: OrganizationReading;
  locale: string;
  link: PageLink;
  realm?: string | undefined;
  episode: OrganizationEpisode;
  documents?: unknown;
  preferences: Reader;
  preferencesPrepared: boolean;
  selected: Selection | undefined;
  select: (selection: Selection | undefined) => void;
  close: () => void;
  currentHref: string;
  returnHash: string;
  persistVisit: (fact?: OrganizationFact, keyboard?: boolean) => void;
  finishNavigation: () => void;
  focusHeader: () => void;
  reportChanged: () => void;
}) {
  const o = { locale: locale as never };
  const model = useMemo(() => organizationHistory(read, locale), [read, locale]);
  const page = useContext(SubjectDetailContext);
  const [showSources, setShowSources] = useState(false);
  const compact = page && !showSources && !selected;
  const fieldHeadings = useRef(new Map<string, HTMLHeadingElement>());
  const handledReturn = useRef('');
  const subject = read.public.subject;
  const title = pickText(subject.labels, locale);
  const fallbackHref = subjectHref({ id: subject.id, label: title.text }, locale).href;
  const selectedFact =
    selected?.episode === episode.key
      ? model?.fields.find((field) => field.id === selected.property)?.facts.find((fact) => fact.id === selected.id)
      : undefined;
  const selectedLocator =
    selectedFact && spoilerLevel(selectedFact) <= preferences.spoilerLevel
      ? organizationLocator(read, selectedFact, !!selected?.keyboard, locale, realm)
      : undefined;
  const origin = organizationHistoryAddress(
    currentHref,
    fallbackHref,
    locale,
    subject.id,
    subject.context,
    realm,
    selectedLocator,
  );
  const CurrentLink = useMemo(
    () =>
      function CurrentLink(props: LinkProps) {
        return (
          <span
            onClickCapture={(event) => {
              if (!episode.current()) event.preventDefault();
            }}
          >
            <Link
              {...props}
              href={organizationHistoryDestinationHref(props.href, subject.context, realm, origin, locale)}
            />
          </span>
        );
      },
    [Link, episode, origin, locale, realm, subject.context],
  );
  const presentation = { read, documents, locale, link: CurrentLink };
  useEffect(() => {
    if (handledReturn.current === returnHash) return;
    const intent = organizationHistoryVisitReturn(returnHash);
    if (!intent || !episode.current()) return;
    const field = model?.fields.find((item) => item.id === intent.property);
    const fact = field?.facts.find((item) => item.id === intent.candidate);
    // A fallback display threshold cannot settle a concealed return before actual settings arrive.
    if (!preferencesPrepared && fact && spoilerLevel(fact) > preferences.spoilerLevel) return;
    handledReturn.current = returnHash;
    if (selected?.episode === episode.key) {
      if (selected.id === intent.candidate && selected.property === intent.property) finishNavigation();
      return;
    }
    finishNavigation();
    const exact =
      intent.holder === subject.id &&
      intent.context === subject.context &&
      intent.locale === locale &&
      intent.realm === realm &&
      fact?.property.id === intent.property &&
      fact.rezics.revision === intent.revision &&
      fact.rezics.release === intent.release;
    const changed = () => {
      reportChanged();
      const heading = fieldHeadings.current.get(intent.property);
      if (!heading) return focusHeader();
      const details = heading.closest<HTMLDetailsElement>('details[data-slot="people-profile-details"]');
      if (details) details.open = true;
      heading.focus();
    };
    if (!exact || (!!fact && spoilerLevel(fact) > preferences.spoilerLevel)) return changed();
    const section = fieldHeadings.current.get(intent.property)?.closest('section');
    const opener = [...(section?.querySelectorAll<HTMLButtonElement>('button[data-organization-property]') ?? [])].find(
      (button) =>
        button.dataset.organizationProperty === intent.property &&
        button.dataset.organizationCandidate === intent.candidate,
    );
    if (!opener) return changed();
    setShowSources(true);
    select({
      episode: episode.key,
      id: fact.id,
      property: fact.property.id,
      opener,
      keyboard: intent.focus === 'keyboard',
    });
  }, [
    returnHash,
    selected,
    episode,
    model,
    subject.id,
    subject.context,
    preferences.spoilerLevel,
    preferencesPrepared,
    select,
    reportChanged,
    focusHeader,
    finishNavigation,
  ]);
  if (!model)
    return (
      <p role="status" className="leading-relaxed text-muted-foreground">
        {m.organization_reader_unavailable({}, o)}
      </p>
    );
  const open = (fact: OrganizationFact, event: MouseEvent<HTMLButtonElement>) => {
    if (episode.current()) {
      const keyboard = event.detail === 0;
      select({
        episode: episode.key,
        id: fact.id,
        property: fact.property.id,
        opener: event.currentTarget,
        keyboard,
      });
      persistVisit(fact, keyboard);
    }
  };
  const fields = model.fields.filter(
    (field) =>
      !page ||
      field.unavailable ||
      field.facts.length ||
      subject.resolution[field.id] === 'suppressed' ||
      subject.resolution[field.id] === 'unresolved',
  );
  const primary = page
    ? [
        ...fields
          .filter((field) => read.release.properties[field.id]?.datatype === 'document' && field.facts.length)
          .slice(0, 1),
        ...fields.filter((field) => field.kind === 'dates' && field.facts.length).slice(0, 3),
        ...fields
          .filter(
            (field) =>
              field.kind === 'relations' &&
              field.facts.length > 0 &&
              field.facts.every((fact) => {
                const id = fact.value.type === 'value' ? fact.value.content : undefined;
                return (
                  typeof id === 'string' &&
                  Object.hasOwn(read.public.related, id) &&
                  pickText(read.public.related[id]?.labels ?? {}, locale).text.trim() &&
                  spoilerLevel(fact) <= preferences.spoilerLevel
                );
              }),
          )
          .slice(0, 1),
      ]
    : fields.filter(
        (field) =>
          read.release.properties[field.id]?.datatype === 'document' ||
          field.unavailable ||
          (field.facts.length > 0 && (field.kind === 'dates' || field.kind === 'relations')),
      );
  const secondary = fields.filter((field) => !primary.includes(field));
  const renderField = (field: (typeof model.fields)[number]) => (
    <section key={field.id} className="min-w-0 space-y-1">
      <h3
        ref={(node) => {
          if (node) fieldHeadings.current.set(field.id, node);
          else fieldHeadings.current.delete(field.id);
        }}
        data-organization-field={field.id}
        tabIndex={-1}
        lang={field.label.lang ?? undefined}
        className={cn(
          'scroll-mt-24 text-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring',
          compact && field.id === 'schema:abstract' && 'sr-only focus:not-sr-only',
        )}
      >
        {fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale).text ||
          m.candidate_value_unavailable({}, o)}
      </h3>
      {!field.facts.length && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {field.unavailable
            ? m.candidate_value_unavailable({}, o)
            : subject.resolution[field.id] === 'suppressed'
              ? m.people_facts_suppressed({}, o)
              : subject.resolution[field.id] === 'unresolved'
                ? m.people_facts_unresolved({}, o)
                : read.release.properties[field.id]?.datatype === 'document'
                  ? m.people_biography_absent({}, o)
                  : m.facts_no_value({}, o)}
        </p>
      )}
      <SubjectListPreview
        count={field.facts.length}
        limit={compact ? 3 : field.facts.length}
        locale={locale}
        label={field.label.text}
        fullHref={undefined}
      >
        {(visible) => (
          <ul className="min-w-0 divide-y divide-border">
            {field.facts.map((fact, index) => {
              const inspecting =
                selected?.episode === episode.key && selected.id === fact.id && selected.property === field.id;
              const content = (
                <div className="min-w-0">
                  <div className="min-w-0 max-w-prose text-base leading-7">
                    <OrganizationValue part={fact} {...presentation} compact={compact} />
                  </div>
                  <Button
                    type="button"
                    variant="link"
                    hidden={compact}
                    className={cn(
                      'ui-control justify-start px-0 text-start underline decoration-border underline-offset-4',
                      compact && 'hidden',
                    )}
                    onClick={(event) => (inspecting ? close() : open(fact, event))}
                    aria-expanded={inspecting}
                    data-organization-property={field.id}
                    data-organization-candidate={fact.id}
                  >
                    {m.organization_reader_inspect({}, o)}
                  </Button>
                  {inspecting && (
                    <Inspection
                      fact={fact}
                      selected={selected}
                      presentation={presentation}
                      correction={organizationHistoryDestinationHref(
                        `${catalogueEntries.facts({ id: subject.id, label: title.text, locale }).href}?${new URLSearchParams({ property: fact.property.id, statement: fact.id })}`,
                        subject.context,
                        realm,
                        organizationHistoryAddress(
                          currentHref,
                          fallbackHref,
                          locale,
                          subject.id,
                          subject.context,
                          realm,
                          organizationLocator(read, fact, selected?.keyboard ?? false, locale, realm),
                        ),
                        locale,
                      )}
                      close={close}
                      current={episode.current}
                    />
                  )}
                </div>
              );
              return (
                <li
                  key={fact.id}
                  hidden={index >= visible}
                  className="min-w-0 py-2 first:pt-0 last:pb-0 [overflow-wrap:anywhere]"
                >
                  {spoilerLevel(fact) > preferences.spoilerLevel ? (
                    <SpoilerBlur
                      key={`${preferences.spoilerLevel}:${preferences.suitability}`}
                      label={m.subject_spoiler_show({}, o)}
                      hideLabel={m.subject_spoiler_hide({}, o)}
                      defer
                      canReveal={episode.current}
                      onOpenChange={(open) => {
                        if (!open && inspecting) {
                          persistVisit();
                          select(undefined);
                        }
                      }}
                    >
                      {content}
                    </SpoilerBlur>
                  ) : (
                    content
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SubjectListPreview>
    </section>
  );
  const sources = profileSourceRecords(subject);
  const descriptions = Object.entries(subject.descriptions).filter(
    ([language]) => !page || language !== pickText(subject.descriptions, locale).lang,
  );
  return (
    <ReadingOverviewContext.Provider value={page}>
      {primary.filter((field) => field.kind === 'history').map(renderField)}
      {primary.some((field) => field.kind !== 'history') && (
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-3 lg:grid-cols-3">
          {primary.filter((field) => field.kind === 'dates').map(renderField)}
          {primary.filter((field) => field.kind === 'relations').map(renderField)}
        </div>
      )}
      {!model.fields.length && (
        <p className="text-sm leading-relaxed text-muted-foreground">{m.organization_reader_no_fields({}, o)}</p>
      )}
      {model.limited && (
        <p role="status" className="text-sm leading-relaxed text-muted-foreground">
          {m.organization_reader_bounded({}, o)}
        </p>
      )}
      <ProfileDetails
        locale={locale}
        onOpenChange={setShowSources}
        reveal={
          selected && (page || secondary.some((field) => field.id === selected.property))
            ? `${selected.episode}:${selected.id}`
            : undefined
        }
      >
        <nav
          className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium"
          aria-label={m.subject_connections_title({}, o)}
        >
          <ProfileDetailsLink locale={locale} />
          <CurrentLink
            href={`${currentHref.split(/[?#]/)[0]}/works`}
            className="ui-touch-target inline-flex items-center text-primary underline-offset-4 hover:underline"
          >
            {m.subject_works({}, o)}
          </CurrentLink>
          <CurrentLink
            href={`${currentHref.split(/[?#]/)[0]}/relations`}
            className="ui-touch-target inline-flex items-center text-primary underline-offset-4 hover:underline"
          >
            {m.subject_relations({}, o)}
          </CurrentLink>
        </nav>
        {!!descriptions.length && (
          <div className="min-w-0 space-y-3 border-l-2 border-primary/30 pl-4">
            {descriptions.map(([language, description]) => (
              <p key={language} lang={language} className="leading-relaxed">
                {description}
              </p>
            ))}
          </div>
        )}
        {!!secondary.length && (
          <div className="grid min-w-0 gap-x-8 gap-y-4 sm:grid-cols-2">{secondary.map(renderField)}</div>
        )}
        {!page && (
          <div className="min-w-0 space-y-2">
            {fields.some((field) => field.kind === 'relations' && field.facts.length > 0) && (
              <p className="text-sm leading-6 text-muted-foreground">{m.organization_reader_direction({}, o)}</p>
            )}
            <p lang={model.grain.lang ?? undefined} className="font-medium">
              {model.grain.text}
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">{m.organization_reader_intro({}, o)}</p>
          </div>
        )}
        {model.authoredUnsupported && (
          <p role="status" className="text-sm leading-relaxed">
            {m.people_biography_title({}, o)}: {m.people_biography_unsupported({}, o)}
          </p>
        )}
        {!model.fields.some((field) => field.kind === 'dates') && (
          <p role="status" className="text-sm leading-relaxed">
            {m.producer_history_dates({}, o)}: {m.people_biography_unsupported({}, o)}
          </p>
        )}
        {!!model.unreleased.length && (
          <p role="status" className="text-sm leading-relaxed">
            {m.producer_history_unreleased({}, o)}{' '}
            {model.unreleased
              .map((field) =>
                field.meaning === 'parent'
                  ? m.producer_history_parent({}, o)
                  : field.meaning === 'predecessor'
                    ? m.producer_history_predecessor({}, o)
                    : m.producer_history_successor({}, o),
              )
              .join(' · ')}
          </p>
        )}
        <div className="min-w-0 space-y-4 border-t pt-4">
          <CurrentLink
            href={catalogueEntries.facts({ id: subject.id, label: title.text, locale }).href}
            className={outlineControl}
          >
            {m.facts_title({}, o)}
          </CurrentLink>
          <ProfileSourceList sources={sources} locale={locale} />
        </div>
      </ProfileDetails>
    </ReadingOverviewContext.Provider>
  );
}
