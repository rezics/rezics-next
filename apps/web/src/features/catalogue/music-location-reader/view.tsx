import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import { countFromLinks } from '../../count';
import { MusicFact, MusicList } from '../music-overview';
import { ExternalLink } from 'lucide-react';
import { FactRows, FactRow, FactValue } from '../../pages/fact-rows';
import { bestRank, fieldLabel, pageText } from '../../pages/shared';
import { ReadingOverviewContext } from '../../pages/reading-overview';
import { CandidateValue } from '../../pages/scalar-value';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useRef } from 'react';
import { cn } from '@rezics/ui/utils';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { SubjectRead } from '@rezics/client';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { ReadingValue } from './reading/value';
import { addressedMusicSubject } from '../music-navigation';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';

import type { MusicLocationRead, MusicLocationTransport } from './model';
import { musicLocationSnapshot } from './model';
import { useMusicLocationReading } from './reading/use-reading';
import { useEndpointReturn } from './reading/focus';

const action = 'ui-control justify-start text-start';
type Ready = Extract<MusicLocationRead, { ok: true }>;

export type MusicLocationReaderProps = {
  subject: SubjectRead;
  overview?: boolean;
  context: string;
  source: object | string;
  reader: string | null;
  locale: string;
  realm?: string | undefined;
  transport: MusicLocationTransport;
  initial?: MusicLocationRead | undefined;
  refresh?: ((stream?: string) => Promise<void>) | undefined;
  restoreStream?: string | undefined;
};

function kindLabel(kind: Ready['kind'], locale: string) {
  const options = { locale: locale as never };
  if (kind === 'place') return m.music_context_place({}, options);
  if (kind === 'event') return m.music_context_event({}, options);
  if (kind === 'area') return m.music_context_area({}, options);
  if (kind === 'instrument') return m.music_context_instrument({}, options);
  return m.music_location_unsupported({}, options);
}

/** Read the exact current Subject's admitted music-context relationships in its ordinary overview. */
export function MusicLocationReader(props: MusicLocationReaderProps) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const snapshot = musicLocationSnapshot(props.subject.subject, props.context);
  const reading = useSubjectCommunityReading({
    source: props.source,
    reader: props.reader,
    descriptor: JSON.stringify([snapshot, props.locale, props.realm]),
  });
  const options = { locale: props.locale as never };
  const dates = ['schema:startDate', 'schema:endDate'].flatMap((property) => {
    const facts = bestRank(
      (props.subject.subject.statements[property] ?? []).filter(
        (fact) => fact.property.data_type === 'time' && fact.property.id === property,
      ),
    );
    const label = fieldLabel(pageText(props.subject.related[property]?.labels, props.locale), props.locale);
    return facts.length && label.text ? [{ property, facts, label }] : [];
  });
  return (
    <>
      {!props.overview && reading.available && dates.length > 0 && (
        <ReadingOverviewContext.Provider value={true}>
          <FactRows>
            {dates.map(({ property, facts, label }) => (
              <FactRow key={property} label={label.text} labelLang={label.lang}>
                {facts.map((fact) => (
                  <FactValue key={fact.id}>
                    <MusicFact statement={fact} locale={props.locale}>
                      <CandidateValue snak={fact} related={props.subject.related} locale={props.locale} />
                    </MusicFact>
                  </FactValue>
                ))}
              </FactRow>
            ))}
          </FactRows>
        </ReadingOverviewContext.Provider>
      )}
      <OverviewSection
        data-slot="music-location-reader"
        className="has-[[data-reference=true]]:[&>[data-slot=subject-section-heading]]:sr-only"
        headingId={headingId}
        title={m.subject_relations({}, options)}
        headingProps={{ ref: heading, tabIndex: -1 }}
      >
        {reading.available ? (
          <MusicLocationWindow
            key={reading.key}
            {...props}
            current={reading.isCurrent}
            focusHeading={() => heading.current?.focus()}
          />
        ) : (
          <p role="status">{m.music_context_unavailable({}, options)}</p>
        )}
      </OverviewSection>
    </>
  );
}

/** The native reader owns admission; this window only records explicit navigation intent. */
export function MusicLocationWindow({
  subject,
  overview,
  context,
  locale,
  realm,
  transport,
  initial,
  current,
  focusHeading,
  refresh,
  restoreStream,
}: Omit<MusicLocationReaderProps, 'source' | 'reader'> & { current: () => boolean; focusHeading: () => void }) {
  const options = { locale: locale as never };
  const reading = useMusicLocationReading({
    snapshot: musicLocationSnapshot(subject.subject, context),
    initial,
    transport,
    current,
    refresh,
    restoreStream,
  });
  const { navigation, selected, requested, failure, busy, refreshing } = reading;
  const accepted = navigation.accepted;
  const page = accepted?.page;
  const returnFocus = useEndpointReturn({ accepted, current, heading: focusHeading });
  const selectedDescriptor = page?.streams.find((stream) => stream.key === selected);
  const retained = !!page && !!requested;
  const streamRequest = requested?.intent === 'open' || requested?.intent === 'stream';
  const continuationRequest = !!requested && !streamRequest;
  const disabled = busy || refreshing;
  // The Subject lead already gives the date and venue for simple events. Keep their
  // supporting statements and the other admitted directions available on demand.
  const referenceOnly = !!(
    overview &&
    page?.stream &&
    page.caughtUp &&
    !page.next &&
    !accepted?.address.cursor &&
    !retained &&
    !failure &&
    page.stream.key === page.streams[0]?.key &&
    (!page.rows.length ||
      (page.kind === 'event' && page.stream.key === 'out:schema:location' && page.rows.length === 1))
  );
  const failureText = () => {
    switch (failure?.reason) {
      case 'stale':
        return m.music_location_changed({}, options);
      case 'denied':
        return m.music_context_denied({}, options);
      case 'withheld':
        return m.music_location_withheld({}, options);
      case 'invalid':
        return m.music_location_invalid({}, options);
      default:
        return m.music_location_unavailable({}, options);
    }
  };
  const results = page ? (
    <section
      className="min-w-0 space-y-2"
      aria-label={retained ? m.music_location_retained({}, options) : m.music_location_accepted({}, options)}
    >
      <header className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="sr-only">{kindLabel(page.kind, locale)}</span>
        {page.stream ? (
          <h3 className="text-base font-semibold" lang={page.stream.label.lang ?? undefined}>
            {fieldLabel({ text: page.stream.label.text, lang: page.stream.label.lang ?? undefined }, locale).text}
          </h3>
        ) : null}
        <OverviewSectionCount count={countFromLinks(page.count, page.rows.length)} locale={locale} />
        {retained ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.music_location_retained_help({}, options)}
          </p>
        ) : null}
      </header>
      {page.stream?.property === 'schema:instrument' && page.rows.length > 0 && (
        <p className="max-w-prose text-sm text-muted-foreground">{m.music_instrument_credit({}, options)}</p>
      )}
      {page.kind === 'unsupported' ? <p role="status">{m.music_location_unsupported({}, options)}</p> : null}
      {page.stream ? (
        <>
          {!page.caughtUp ? <p role="status">{m.work_parts_pending({}, options)}</p> : null}
          {!page.rows.length ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.music_location_empty({}, options)}
            </p>
          ) : null}
          <MusicList
            key={JSON.stringify([page.stream.key, accepted?.address.cursor])}
            label={page.stream.label.text}
            locale={locale}
            rows={page.rows}
          >
            {(row) => {
              const summary = row.summary;
              const type = summary ? page.types[summary.type] : undefined;
              const qualifiers =
                row.statement?.qualifiers.filter(
                  (snak) => !['schema:position', 'rezics:spoilerLevel'].includes(snak.property.id),
                ) ?? [];
              const href = summary
                ? addressedMusicSubject(
                    subjectHref({ id: summary.id, label: summary.label?.value ?? '' }, locale).href,
                    context,
                    realm,
                  )
                : undefined;
              return (
                <li key={`${row.holder}:${row.statementId}`} data-slot="music-location-row" className="min-w-0">
                  <MusicFact statement={row.statement} locale={locale}>
                    <ContentItemFrame
                      as="div"
                      className="grid min-w-0 items-baseline gap-x-5 gap-y-1 py-3 [overflow-wrap:anywhere] sm:grid-cols-[minmax(0,1fr)_auto]"
                    >
                      <h4 className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-base font-medium">
                        {summary && href ? (
                          <a
                            className="ui-touch-target inline-flex min-w-0 items-center gap-2 text-primary underline-offset-4 hover:underline"
                            href={href}
                            lang={summary.label?.language}
                            target="_blank"
                            rel="noopener"
                            title={m.catalogue_context_new_tab({}, options)}
                            data-occurrence={`${row.holder}:${row.statementId}`}
                            onClick={returnFocus}
                          >
                            {summary.label?.value || m.subject_value_unlabelled({}, options)}
                            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                          </a>
                        ) : (
                          m.work_parts_unresolved({}, options)
                        )}
                        {type?.text && type.text !== summary?.type && (
                          <span className="text-sm font-normal text-muted-foreground" lang={type.lang ?? undefined}>
                            {type.text}
                          </span>
                        )}
                      </h4>
                      {qualifiers.length ? (
                        <div className="col-span-full min-w-0">
                          <dl className="grid min-w-0 gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                            {qualifiers.map((snak, index) => (
                              <div key={index} className="min-w-0">
                                <dt
                                  className="text-sm font-medium text-muted-foreground"
                                  lang={page.labels[snak.property.id]?.lang ?? undefined}
                                >
                                  {page.labels[snak.property.id]?.text || snak.property.id}
                                </dt>
                                <dd className="min-w-0 pt-1">
                                  <ReadingValue snak={snak} related={row.related} locale={locale} />
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ) : !row.statement ? (
                        <p role="status" className="col-span-full text-sm text-muted-foreground">
                          {m.work_parts_assertion_unavailable({}, options)}
                        </p>
                      ) : null}
                      {row.statement?.references.length ? (
                        <details className="min-w-0 text-sm text-muted-foreground sm:col-start-2 sm:row-start-1">
                          <NativeDisclosureSummary className={`${action} cursor-pointer font-medium`}>
                            {m.sources_citations({}, options)}
                          </NativeDisclosureSummary>
                          {row.statement.references.map((reference, index) => (
                            <dl key={index} className="mt-3 space-y-2">
                              {reference.parts.map((snak, part) => (
                                <div key={part}>
                                  <dt lang={page.labels[snak.property.id]?.lang ?? undefined}>
                                    {page.labels[snak.property.id]?.text || snak.property.id}
                                  </dt>
                                  <dd>
                                    <ReadingValue snak={snak} related={row.related} locale={locale} />
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          ))}
                        </details>
                      ) : null}
                    </ContentItemFrame>
                  </MusicFact>
                </li>
              );
            }}
          </MusicList>
        </>
      ) : null}
    </section>
  ) : null;
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]" aria-busy={disabled}>
      <div className="min-w-0 space-y-3">
        {retained && selectedDescriptor && selected !== page.stream?.key ? (
          <p data-slot="music-location-selected" className="min-w-0">
            <span className="font-medium">{m.music_location_selected({}, options)}</span>{' '}
            <span lang={selectedDescriptor.label.lang ?? undefined}>{selectedDescriptor.label.text}</span>
          </p>
        ) : null}
        <div aria-live="polite" aria-atomic="true" className="space-y-2">
          {streamRequest && busy ? <p role="status">{m.music_context_loading({}, options)}</p> : null}
          {reading.restoredUnavailable ? <p>{m.music_location_stream_removed({}, options)}</p> : null}
        </div>
      </div>
      {!referenceOnly && results}
      {page && (referenceOnly || page.streams.length > 1) ? (
        <NativeDisclosure
          data-reference={referenceOnly || undefined}
          label={referenceOnly ? m.subject_relations({}, options) : m.subject_relations_more({}, options)}
        >
          {referenceOnly && results}
          {page.streams.length > 1 && (
            <nav className="flex min-w-0 flex-wrap gap-2" aria-label={m.subject_relations({}, options)}>
              {page.streams.map((stream) => (
                <button
                  key={stream.key}
                  type="button"
                  aria-pressed={stream.key === selected}
                  disabled={disabled}
                  className={cn(buttonVariants({ variant: selected === stream.key ? 'secondary' : 'ghost' }), action)}
                  onClick={() => {
                    if (stream.key !== selected) void reading.select(stream.key);
                  }}
                >
                  <span lang={stream.label.lang ?? undefined}>
                    {fieldLabel({ text: stream.label.text, lang: stream.label.lang ?? undefined }, locale).text}
                  </span>
                </button>
              ))}
            </nav>
          )}
        </NativeDisclosure>
      ) : null}
      {page?.stream && (reading.previous || page.next || accepted?.address.cursor || continuationRequest) ? (
        <section className="min-w-0 space-y-3 border-t border-border pt-4">
          <nav className="flex min-w-0 flex-wrap gap-2" aria-label={m.music_location_navigation({}, options)}>
            <button
              type="button"
              className={cn(buttonVariants({ variant: 'outline' }), action)}
              disabled={disabled || !reading.previous || !!failure || selected !== page.stream.key}
              onClick={() => void reading.back()}
            >
              {m.music_location_previous({}, options)}
            </button>
            {accepted?.address.cursor && selected === page.stream.key && requested?.intent !== 'start' ? (
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'outline' }), action)}
                disabled={disabled}
                onClick={() => void reading.start()}
              >
                {m.music_location_start({}, options)}
              </button>
            ) : null}
            {page.next && selected === page.stream.key ? (
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'outline' }), action)}
                disabled={disabled || !!failure}
                onClick={() => void reading.more()}
              >
                {m.work_parts_more({}, options)}
              </button>
            ) : null}
          </nav>
          <div aria-live="polite" aria-atomic="true" className="space-y-2">
            {continuationRequest && busy ? <p role="status">{m.music_context_loading({}, options)}</p> : null}
          </div>
          {page && navigation.evicted && !reading.previous ? <p>{m.music_location_boundary({}, options)}</p> : null}
        </section>
      ) : null}
      {failure || reading.refreshing || reading.refreshFailed ? (
        <section className="min-w-0 space-y-3">
          {reading.refreshing ? (
            <div aria-live="polite" aria-atomic="true">
              <p role="status">{m.music_location_refreshing({}, options)}</p>
            </div>
          ) : null}
          {failure ? (
            <div role="alert" className="space-y-2">
              <p>{failureText()}</p>
              {failure.reason === 'unavailable' ? (
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                  disabled={disabled}
                  onClick={() => void reading.retry()}
                >
                  {m.music_location_retry({}, options)}
                </button>
              ) : null}
              {failure.reason === 'stale' && refresh ? (
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                  disabled={disabled}
                  onClick={() => void reading.refresh()}
                >
                  {m.music_location_refresh({}, options)}
                </button>
              ) : null}
              {failure.reason === 'invalid' ? (
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                  disabled={disabled}
                  onClick={() => void reading.choices()}
                >
                  {m.music_location_choices({}, options)}
                </button>
              ) : null}
            </div>
          ) : null}
          {reading.refreshFailed ? <p role="alert">{m.music_location_refresh_failed({}, options)}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
