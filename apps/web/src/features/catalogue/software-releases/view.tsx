import type { ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { timePresentation } from '../../../subject/time-presentation';
import { contextHref } from '../../pages/context-navigation';
import { workReadingSectionClass } from '../work-reading-port';
import type { SoftwareCurrent, SoftwareDestination, SoftwareFact, SoftwareFacts, SoftwareHistory } from './model';

const textLink = 'font-medium underline underline-offset-4 [overflow-wrap:anywhere]';
const pageLink = buttonVariants({ variant: 'outline' });
type Text = SoftwareFacts['labels']['license'];
type Reading = { locale: string; realm?: string | undefined };

function SubjectLink({ destination, locale, realm }: Reading & { destination: SoftwareDestination }) {
  const href = subjectHref({ id: destination.id, label: destination.label }, locale).href;
  return (
    <a className={textLink} href={contextHref(href, realm)} lang={destination.lang}>
      {destination.label}
    </a>
  );
}

function FactRow({ label, children }: { label: Text; children: ReactNode }) {
  if (!label.text) return null;
  return (
    <div className="min-w-0 space-y-1.5 border-b border-border py-3 last:border-b-0 sm:grid sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4 sm:space-y-0">
      <dt className="font-medium [overflow-wrap:anywhere]" lang={label.lang ?? undefined}>
        {label.text}
      </dt>
      <dd className="min-w-0 space-y-2 [overflow-wrap:anywhere]">{children}</dd>
    </div>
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
    <FactRow label={fields.labels.license}>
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
    </FactRow>
  );
}

export function SoftwareApplicationFacts({
  fields,
  current,
  historyHref,
  locale,
  realm,
}: Reading & { fields: SoftwareFacts; current?: SoftwareCurrent | undefined; historyHref?: string | undefined }) {
  const hasFacts = fields.licenses.length > 0 || current?.state === 'current' || current?.state === 'unavailable';
  const hasHistory = historyHref && fields.labels.history.text;
  if (fields.kind !== 'application' || (!hasFacts && !hasHistory)) return null;
  const o = { locale: locale as never };
  return (
    <div className={workReadingSectionClass} data-slot="software-application-facts">
      {hasFacts && (
        <dl>
          {current?.state === 'current' && (
            <FactRow label={fields.labels.current}>
              <SubjectLink destination={current.release} locale={locale} realm={realm} />
              {current.version?.value.type === 'value' && current.version.value.content !== current.release.label && (
                <p className="text-muted-foreground">
                  <StringValue fact={current.version} locale={locale} />
                </p>
              )}
              <Sources fact={current.designation} locale={locale} />
            </FactRow>
          )}
          {current?.state === 'unavailable' && (
            <FactRow label={fields.labels.current}>
              <p className="text-muted-foreground">{m.release_fidelity_related_unreadable({}, o)}</p>
            </FactRow>
          )}
          <Licenses fields={fields} locale={locale} />
        </dl>
      )}
      {hasHistory && (
        <a className={textLink} href={historyHref} lang={fields.labels.history.lang ?? undefined}>
          {fields.labels.history.text}
        </a>
      )}
    </div>
  );
}

export function SoftwareReleaseFacts({ fields, locale, realm }: Reading & { fields: SoftwareFacts }) {
  if (fields.kind !== 'release' || (!fields.application && !fields.version && !fields.date && !fields.licenses.length))
    return null;
  const value = fields.date?.value;
  const date =
    fields.date && value ? timePresentation(value.type === 'value' ? value.content : value, locale) : undefined;
  return (
    <dl className="min-w-0" data-slot="software-release-facts">
      {fields.application && (
        <FactRow label={fields.labels.application}>
          <SubjectLink destination={fields.application} locale={locale} realm={realm} />
        </FactRow>
      )}
      {fields.version && (
        <FactRow label={fields.labels.version}>
          <p>
            <StringValue fact={fields.version} locale={locale} />
          </p>
          <Sources fact={fields.version} locale={locale} />
        </FactRow>
      )}
      {fields.date && date && (
        <FactRow label={fields.labels.date}>
          {date.state === 'supported' && date.structuredDate ? (
            <time dateTime={date.structuredDate}>{date.text}</time>
          ) : (
            <p>{date.text}</p>
          )}
          <Sources fact={fields.date} locale={locale} />
        </FactRow>
      )}
      <Licenses fields={fields} locale={locale} />
    </dl>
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
  return (
    <div data-slot="software-release-history" className={workReadingSectionClass}>
      {history.rows.length ? (
        <ul className="divide-y divide-border">
          {history.rows.map(({ statement, release }) => (
            <li className="min-w-0 py-3" key={statement}>
              <SubjectLink destination={release} locale={locale} realm={realm} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{m.game_reader_editions_empty({}, o)}</p>
      )}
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
