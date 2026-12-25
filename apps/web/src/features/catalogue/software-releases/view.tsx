import { useId, type ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { ReadingDate } from '../../pages/reading-date';
import { OverviewSection } from '../../pages/overview-section';
import { FactRow, FactRows, FactValue } from '../../pages/fact-rows';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { contextHref } from '../../pages/context-navigation';
import { workReadingSectionClass } from '../work-reading-port';
import type { SoftwareCurrent, SoftwareDestination, SoftwareFact, SoftwareFacts, SoftwareHistory } from './model';

const textLink = 'font-medium underline underline-offset-4 [overflow-wrap:anywhere]';
const pageLink = buttonVariants({ variant: 'outline' });
type Text = SoftwareFacts['labels']['license'];
type Reading = { locale: string; realm?: string | undefined; returnTo?: string | undefined };

function SubjectLink({
  destination,
  row,
  locale,
  realm,
  returnTo,
}: Reading & { destination: SoftwareDestination; row?: boolean }) {
  const href = subjectHref({ id: destination.id, label: destination.label }, locale).href;
  return (
    <a
      className={row ? `ui-touch-target flex items-center py-2 ${textLink}` : textLink}
      href={withSubjectVisitReturn(contextHref(href, realm), returnTo ?? '', locale)}
      lang={destination.lang}
    >
      {destination.label}
    </a>
  );
}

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
            <a className={textLink} href={url}>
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

function Licenses({ fields, locale }: { fields: SoftwareFacts; locale: string }) {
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
                <Sources fact={fact} locale={locale} />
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
              <p className="text-muted-foreground">{m.release_fidelity_related_unreadable({}, o)}</p>
            </SoftwareFactRow>
          )}
          <Licenses fields={fields} locale={locale} />
        </FactRows>
      )}
    </OverviewSection>
  );
}

export function SoftwareReleaseFacts({ fields, locale, realm, returnTo }: Reading & { fields: SoftwareFacts }) {
  if (fields.kind !== 'release' || (!fields.application && !fields.version && !fields.date && !fields.licenses.length))
    return null;
  return (
    <FactRows data-slot="software-release-facts" className="max-w-3xl">
      {fields.application && (
        <SoftwareFactRow label={fields.labels.application}>
          <SubjectLink destination={fields.application} returnTo={returnTo} locale={locale} realm={realm} />
        </SoftwareFactRow>
      )}
      {fields.version && (
        <SoftwareFactRow label={fields.labels.version}>
          <p>
            <StringValue fact={fields.version} locale={locale} />
          </p>
          <Sources fact={fields.version} locale={locale} />
        </SoftwareFactRow>
      )}
      {fields.date && (
        <SoftwareFactRow label={fields.labels.date}>
          <ReadingDate
            value={fields.date.value.type === 'value' ? fields.date.value.content : fields.date.value}
            locale={locale}
          />
          <Sources fact={fields.date} locale={locale} />
        </SoftwareFactRow>
      )}
      <Licenses fields={fields} locale={locale} />
    </FactRows>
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
  history,
  firstHref,
  cursor,
  locale,
  realm,
}: Reading & {
  history: SoftwareHistory;
  firstHref: string;
  cursor?: string | undefined;
}) {
  const o = { locale: locale as never };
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
      <div data-slot="software-release-history" className={workReadingSectionClass}>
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
  const returnTo = historyPageHref(firstHref, cursor) + '#software-releases';
  return (
    <div id="software-releases" data-slot="software-release-history" className={workReadingSectionClass}>
      {history.partial && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.software_history_partial({}, o)}
        </p>
      )}
      {history.rows.length ? (
        <ul className="divide-y divide-border">
          {history.rows.map(({ statement, release }) => (
            <li className="min-w-0" key={statement}>
              <SubjectLink row destination={release} locale={locale} realm={realm} returnTo={returnTo} />
            </li>
          ))}
        </ul>
      ) : !history.partial ? (
        <p className="text-sm text-muted-foreground">{m.game_reader_editions_empty({}, o)}</p>
      ) : null}
      {(cursor || history.next) && (
        <div className="flex flex-wrap gap-2">
          {cursor && (
            <a className={pageLink} href={firstHref}>
              {m.av_first_page({}, o)}
            </a>
          )}
          {history.next && (
            <a className={pageLink} rel="next" href={historyPageHref(firstHref, history.next)}>
              {m.release_fidelity_next({}, o)}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
