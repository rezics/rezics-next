import { useId, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { releaseDateText } from '../../../search/release-search-date';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { ReadingDate } from '../../pages/reading-date';
import { OverviewSection } from '../../pages/overview-section';
import { FactRow, FactRows, FactValue } from '../../pages/fact-rows';
import { workReadingSectionClass } from '../work-reading-port';
import { destinationHref, SubjectLink, type Reading } from './links';
import { ReleasePair } from './release-pair';
import { ReleaseFiles } from './files';
import { ReleaseDestinations } from './destinations';
import type { ReleaseBrowser } from './file-model';
import type { FileScope } from './file-scope';
import { useReleaseHeadingFocus, useReleaseHistoryFocus } from './navigation';
import type { SoftwareCurrent, SoftwareFact, SoftwareFacts, SoftwareHistory } from './model';

const pageLink = buttonVariants({ variant: 'outline' });
type Text = SoftwareFacts['labels']['license'];
function SoftwareFactRow({ label, children }: { label: Text; children: ReactNode }) {
  if (!label.text) return null;
  return (
    <FactRow
      label={label.text}
      labelLang={label.lang ?? undefined}
      className="sm:grid-cols-[minmax(6.25rem,1fr)_minmax(0,2fr)] [&_dt]:font-normal [&_dt]:text-muted-foreground [&_dt]:first-letter:uppercase"
    >
      <FactValue className="space-y-2">{children}</FactValue>
    </FactRow>
  );
}

function Sources({ fact, locale }: { fact: SoftwareFact; locale: string }) {
  if (!fact.sources.length) return null;
  return (
    <NativeDisclosure label={m.release_fidelity_sources({}, { locale: locale as never })}>
      <ul className="space-y-2">
        {fact.sources.map(({ hash, url, revision }, index) => (
          <li key={index} data-reference={hash}>
            <a className="font-medium underline underline-offset-4 [overflow-wrap:anywhere]" href={url}>
              {url}
            </a>
            {revision && <span className="block text-muted-foreground">{revision}</span>}
          </li>
        ))}
      </ul>
    </NativeDisclosure>
  );
}

function StringValue({ fact, locale }: { fact: SoftwareFact; locale: string }) {
  const o = { locale: locale as never };
  if (fact.value.type === 'somevalue') return m.subject_value_unknown({}, o);
  if (fact.value.type === 'novalue') return m.subject_value_none({}, o);
  return typeof fact.value.content === 'string' && fact.value.content.trim()
    ? fact.value.content
    : m.candidate_value_unavailable({}, o);
}

function Licenses({
  fields,
  locale,
  sourcesInFooter,
}: {
  fields: SoftwareFacts;
  locale: string;
  sourcesInFooter?: boolean | undefined;
}) {
  if (!fields.licenses.length) return null;
  return (
    <SoftwareFactRow label={fields.labels.license}>
      <ul className="space-y-2">
        {fields.licenses.map((fact) => (
          <li key={fact.id} className="space-y-2">
            {fact.sources.length ? (
              <>
                <p>
                  <StringValue fact={fact} locale={locale} />
                </p>
                {!sourcesInFooter && <Sources fact={fact} locale={locale} />}
              </>
            ) : (
              <p className="text-muted-foreground">
                {m.work_relation_citations_undisclosed({}, { locale: locale as never })}
              </p>
            )}
          </li>
        ))}
      </ul>
    </SoftwareFactRow>
  );
}

export function SoftwareApplicationFacts({
  fields,
  current,
  historyHref,
  returnTo,
  locale,
  realm,
}: Reading & { fields: SoftwareFacts; current?: SoftwareCurrent | undefined; historyHref?: string | undefined }) {
  const headingId = useId();
  const hasFacts = fields.licenses.length > 0 || current?.state === 'current' || current?.state === 'unavailable';
  const hasHistory = historyHref && fields.labels.history.text;
  if (fields.kind !== 'application' || (!hasFacts && !hasHistory)) return null;
  const o = { locale: locale as never };
  return (
    <OverviewSection
      headingId={headingId}
      title={m.subject_releases({}, o)}
      headingClassName="text-xl"
      data-slot="software-application-facts"
      action={
        hasHistory && (
          <a
            className="text-sm font-medium underline-offset-4 hover:underline"
            href={historyHref}
            lang={fields.labels.history.lang ?? undefined}
          >
            {fields.labels.history.text}
          </a>
        )
      }
    >
      {hasFacts && (
        <FactRows>
          {current?.state === 'current' && (
            <SoftwareFactRow label={fields.labels.current}>
              <SubjectLink destination={current.release} returnTo={returnTo} locale={locale} realm={realm} />
              {current.version?.value.type === 'value' && current.version.value.content !== current.release.label && (
                <p className="text-muted-foreground">
                  <StringValue fact={current.version} locale={locale} />
                </p>
              )}
              {current.date && (
                <div className="text-muted-foreground">
                  <ReadingDate
                    value={current.date.value.type === 'value' ? current.date.value.content : current.date.value}
                    locale={locale}
                  />
                </div>
              )}
              <Sources fact={current.designation} locale={locale} />
            </SoftwareFactRow>
          )}
          {current?.state === 'unavailable' && (
            <SoftwareFactRow label={fields.labels.current}>
              <p className="text-muted-foreground">{m.software_current_unavailable({}, o)}</p>
            </SoftwareFactRow>
          )}
          <Licenses fields={fields} locale={locale} />
        </FactRows>
      )}
    </OverviewSection>
  );
}

export function SoftwareReleaseFacts({
  children,
  fields,
  browser,
  locale,
  realm,
  returnTo,
  sourcesInFooter,
}: Reading & {
  children?: ReactNode;
  fields: SoftwareFacts;
  sourcesInFooter?: boolean;
  browser?: ReleaseBrowser | undefined;
}) {
  const facts = useReleaseHeadingFocus(returnTo);
  if (fields.kind !== 'release') return null;
  const links = fields.links.filter((group) => group.targets.length || group.partial || (browser && group.browse));
  const files = links.find(({ property }) => property === 'rezics:hasFile');
  const o = { locale: locale as never };
  const sparse = !fields.application && !fields.version && !fields.date && !fields.licenses.length && !links.length;
  return (
    <div ref={facts} data-slot="software-release-facts" className="min-w-0 max-w-3xl space-y-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-muted-foreground wrap-anywhere">
        <span className="first-letter:uppercase" lang={fields.typeLabel.lang ?? undefined}>
          {fields.typeLabel.text}
        </span>
        {fields.version && (
          <span className="font-semibold text-foreground">
            <span className="sr-only" lang={fields.labels.version.lang ?? undefined}>
              {fields.labels.version.text}{' '}
            </span>
            <bdi>
              <StringValue fact={fields.version} locale={locale} />
            </bdi>
          </span>
        )}
        {fields.date && (
          <span>
            <span className="sr-only" lang={fields.labels.date.lang ?? undefined}>
              {fields.labels.date.text}{' '}
            </span>
            <ReadingDate value={fields.date.value} locale={locale} />
          </span>
        )}
      </div>
      {sparse ? (
        <p className="text-muted-foreground">{m.software_release_sparse({}, o)}</p>
      ) : (
        <FactRows className="[&_[data-slot=fact-row]]:grid-cols-[minmax(5rem,1fr)_minmax(0,2fr)] [&_[data-slot=fact-row]]:items-baseline [&_[data-slot=fact-row]]:py-1.5">
          {fields.application && (
            <SoftwareFactRow label={fields.labels.application}>
              <SubjectLink destination={fields.application} returnTo={returnTo} locale={locale} realm={realm} />
            </SoftwareFactRow>
          )}
          {links.map((group) => {
            const { property, label } = group;
            if (property === 'rezics:hasFile') return null;
            return (
              <SoftwareFactRow key={property} label={label}>
                <ReleaseDestinations browser={browser} links={group} locale={locale} realm={realm}>
                  {(targets) => {
                    const peers = identityPeers(
                      targets,
                      (target) => target.id,
                      (target) => [target.label],
                    );
                    return (
                      <>
                        {targets.length > 0 && (
                          <ul className="min-w-0">
                            {targets.map((target) => (
                              <li key={target.evidence[0]!.id}>
                                <SubjectLink
                                  destination={target}
                                  peers={peers.get(target.id)}
                                  returnTo={returnTo}
                                  locale={locale}
                                  realm={realm}
                                />
                                {!!target.listing?.length && (
                                  <dl className="flex flex-wrap gap-x-3 gap-y-1 pb-2 text-xs">
                                    {target.listing.map(({ label, value }) => (
                                      <div key={label.text} className="flex flex-wrap gap-x-1">
                                        <dt className="text-muted-foreground" lang={label.lang ?? undefined}>
                                          {label.text}
                                        </dt>
                                        <dd>
                                          <bdi lang={value.lang ?? undefined}>{value.text}</bdi>
                                        </dd>
                                      </div>
                                    ))}
                                  </dl>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {property === 'rezics:distributedOn' && targets.length > 0 && (
                          <p className="text-muted-foreground">{m.software_compatibility_unknown({}, o)}</p>
                        )}
                      </>
                    );
                  }}
                </ReleaseDestinations>
              </SoftwareFactRow>
            );
          })}
          <Licenses fields={fields} locale={locale} sourcesInFooter={sourcesInFooter} />
        </FactRows>
      )}
      {children}
      {files && <ReleaseFiles files={files} scope={browser?.scope} locale={locale} realm={realm} returnTo={returnTo} />}
    </div>
  );
}

function historyPageHref(firstHref: string, cursor?: string) {
  if (cursor === undefined) return firstHref;
  const url = new URL(firstHref, 'https://rezics.invalid');
  url.searchParams.set('cursor', cursor);
  return `${url.pathname}${url.search}`;
}

/** Render the current native window. Pagination is an ordinary same-context Subject visit. */
export function SoftwareReleaseHistory({
  application,
  history,
  current,
  currentLabel,
  firstHref,
  cursor,
  locale,
  realm,
}: Reading & {
  application?: FileScope | undefined;
  history: SoftwareHistory;
  current?: SoftwareCurrent | undefined;
  currentLabel?: Text | undefined;
  firstHref: string;
  cursor?: string | undefined;
}) {
  const o = { locale: locale as never };
  const returnTo = historyPageHref(firstHref, cursor) + '#software-releases';
  const { list, missing, open, move, pair } = useReleaseHistoryFocus(returnTo);
  const region = {
    id: 'software-releases',
    'data-slot': 'software-release-history',
    'aria-label': m.subject_releases({}, o),
    role: 'region',
    ref: list,
    tabIndex: -1,
    className: `${workReadingSectionClass} focus-visible:outline-offset-4`,
  };
  if (history.state !== 'ready') {
    const message = {
      withheld: m.release_fidelity_related_withheld,
      unavailable: m.release_fidelity_related_unavailable,
      preparing: m.work_parts_pending,
      restart: m.game_reader_window_restart,
      unsupported: m.release_fidelity_related_unsupported,
    }[history.state];
    const retry = history.state === 'unavailable' || history.state === 'preparing';
    return (
      <div {...region}>
        <p role="status" className="text-sm text-muted-foreground">
          {message({}, o)}
        </p>
        {retry && (
          <a className={pageLink} href={historyPageHref(firstHref, cursor)}>
            {m.release_fidelity_reload({}, o)}
          </a>
        )}
        {history.state === 'restart' && (
          <a className={pageLink} href={firstHref}>
            {m.release_fidelity_restart({}, o)}
          </a>
        )}
      </div>
    );
  }
  const selected = current?.state === 'current' ? current : undefined;
  const peers = identityPeers(
    history.rows,
    (row) => row.release.id,
    (row) => [
      row.release.label,
      row.description?.text,
      row.version,
      row.date?.dateTime,
      !!currentLabel?.text && selected?.release.id === row.release.id,
    ],
  );
  const choices = history.rows.map(({ statement, release, description, version, date }) => {
    const marked = selected?.release.id === release.id ? selected : undefined;
    // A later designation read can withdraw either fact. Never refill it from the list.
    const shownVersion = marked ? marked.version : version;
    const shownDate = marked ? marked.date : date;
    const siblings = peers.get(release.id);
    const label = (
      <span className="min-w-0 flex-1 space-y-1 wrap-anywhere">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <bdi lang={release.lang} className="font-medium text-primary underline-offset-4 group-hover:underline">
            {release.label}
          </bdi>
          {siblings && (
            <bdi className="font-mono text-xs text-muted-foreground">{shortenIdentifier(release.id, siblings)}</bdi>
          )}
          {marked && currentLabel?.text && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium" lang={currentLabel.lang ?? undefined}>
              {currentLabel.text}
            </span>
          )}
        </span>
        {(shownVersion || shownDate) && (
          <span className="flex flex-wrap items-baseline gap-x-3 text-sm">
            {shownVersion && (
              <bdi className="font-medium">
                {typeof shownVersion === 'string' ? shownVersion : <StringValue fact={shownVersion} locale={locale} />}
              </bdi>
            )}
            {shownDate &&
              ('dateTime' in shownDate ? (
                <time dateTime={shownDate.dateTime}>{releaseDateText(shownDate.calendar, locale)}</time>
              ) : (
                <ReadingDate value={shownDate.value} locale={locale} />
              ))}
          </span>
        )}
        {description && (
          <bdi className="block text-sm text-muted-foreground" lang={description.lang ?? undefined}>
            {description.text}
          </bdi>
        )}
      </span>
    );
    return { statement, release, label, reference: siblings ? shortenIdentifier(release.id, siblings) : undefined };
  });
  return (
    <div {...region}>
      {current?.state === 'unavailable' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.software_current_unavailable({}, o)}
        </p>
      )}
      {(missing || history.partial) && (
        <p role="status" className="text-sm text-muted-foreground">
          {missing ? m.software_history_changed({}, o) : m.software_history_partial({}, o)}
        </p>
      )}
      <ReleasePair
        application={application}
        rows={choices}
        visit={pair}
        locale={locale}
        realm={realm}
        returnTo={returnTo}
      >
        {history.rows.length ? (
          <ul className="min-w-0 divide-y divide-border">
            {choices.map(({ statement, release, label }) => {
              return (
                <li className="min-w-0" key={statement}>
                  <a
                    className="ui-touch-target group flex min-w-0 items-center gap-3 rounded-sm py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    href={destinationHref(release, { locale, realm, returnTo })}
                    data-history-return-key={release.id + '/' + statement}
                    onClick={open}
                  >
                    {label}
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : !history.partial && !missing ? (
          <p className="text-sm text-muted-foreground">{m.game_reader_editions_empty({}, o)}</p>
        ) : null}
        <VisitedPageNavigation
          current={cursor}
          offered={history.next}
          section={m.subject_releases({}, o)}
          locale={locale}
          href={(target) => historyPageHref(firstHref, target)}
          onMove={move}
        />
      </ReleasePair>
    </div>
  );
}
