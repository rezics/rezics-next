import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useContext, useId, useLayoutEffect, useRef } from 'react';
import type { TrackLink } from './track-inspector';
import { m } from '../../../paraglide/messages.js';
import { OverviewContext } from '../../pages/overview-context';
import { spoilerLevel } from '../../pages/shared';
import { subjectPageQuery } from '../../pages/subject-queries';
import { subjectBody } from '../../pages/subject-read';
import { workQuantity } from '../../pages/work-quantity';
import { MusicEvidenceValue } from '../music-overview';
import { admittedProperty, historicalStatement, selectedStatements } from '../release-fidelity/model';
import { StatementReferenceGroups } from '../statement-reference-groups';
import { loadMusicRelease } from './actions';
import { currentPressing } from './pressing';
import { listingEntry, type Entry, type Pressing } from './track-order';

const policy = { gcTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, throwOnError: false };

function Retry({ locale, retry }: { locale: string; retry: () => void }) {
  return (
    <Button type="button" size="sm" className="ui-control-sm" variant="outline" onClick={retry}>
      {m.catalogue_create_retry({}, { locale: locale as never })}
    </Button>
  );
}

/** Recording length is only a clue. The release has no per-occurrence duration field. */
function RecordingTime({ entry, locale }: { entry: Entry; locale: string }) {
  const instance = useId();
  const overview = useContext(OverviewContext)!;
  const { cacheReader, realm, releaseDigest, reader } = overview;
  const o = { locale: locale as never };
  const request = subjectPageQuery(entry.target, locale, 'overview', realm, cacheReader ?? null);
  const read = useQuery({ ...request, ...policy, queryKey: ['track-duration', instance, ...request.queryKey] });
  if (read.isPending || read.isFetching) return <p role="status">{m.subject_relation_loading({}, o)}</p>;
  const page = read.data?.kind === 'page' ? read.data.page : undefined;
  const body = page && subjectBody(page);
  const catalogue = page?.catalogue;
  if (
    read.isError ||
    !page ||
    !body ||
    body.account ||
    !releaseDigest ||
    catalogue?.state !== 'released' ||
    !catalogue.definitions ||
    catalogue.digest !== releaseDigest ||
    releaseDigest !== entry.address.expectedDigest ||
    page.requestedReader !== (cacheReader ?? null) ||
    page.requestedRealm !== realm ||
    page.context?.id !== entry.address.context ||
    body.subject.context !== entry.address.context ||
    body.subject.id !== entry.recording ||
    body.subject.type !== 'schema:MusicRecording'
  )
    return (
      <div role="status" className="flex items-center flex-wrap gap-2">
        {m.music_disctrack_unknown({}, o)}
        <Retry locale={locale} retry={() => void read.refetch()} />
      </div>
    );
  const key = 'schema:duration';
  const times = admittedProperty(catalogue.definitions, body.subject.type, key)
    ? selectedStatements(body.subject.statements[key]).filter(
        (s) => s.property.id === key && spoilerLevel(s) <= reader.spoilerLevel,
      )
    : [];
  const values = times.flatMap((s) => {
    const value = workQuantity(s, locale);
    return value
      ? [
          <span key={s.id} className="font-medium tabular-nums">
            {value}
            {historicalStatement(s, releaseDigest) && ' · ' + m.release_fidelity_historical({}, o)}
          </span>,
        ]
      : [];
  });
  return (
    <p role="status" className="flex flex-wrap gap-x-2">
      {values.length ? (
        <>
          <span className="text-muted-foreground">{m.music_disctrack_time({}, o)}</span>
          {values}
        </>
      ) : (
        m.music_disctrack_unknown({}, o)
      )}
    </p>
  );
}

export type TrackLocation = { edition: Pressing; entry: Entry; pageNumber: number; locale: string };

export function useTrackEvidence({ edition, entry, pageNumber, locale }: TrackLocation) {
  const instance = useId();
  const { subject, reader } = useContext(OverviewContext)!;
  const read = useQuery({
    ...policy,
    queryKey: ['checked-track', instance, entry.address],
    queryFn: ({ signal }) => loadMusicRelease({ data: entry.address, signal }),
  });
  const result = read.isFetching || read.isError ? undefined : read.data;
  const page = result?.ok ? result : undefined;
  const row = page?.rows.find((row) => row.statementId === entry.statement && row.holder === edition.address.id);
  const current =
    page &&
    row?.summary &&
    row.statement &&
    spoilerLevel(row.statement) <= reader.spoilerLevel &&
    currentPressing(page, entry.address, edition.membership, subject, reader.spoilerLevel)
      ? listingEntry(row, page, pageNumber, locale)
      : undefined;
  const changed = result?.ok
    ? !current ||
      current.target !== entry.target ||
      current.recording !== entry.recording ||
      current.identity !== entry.identity ||
      current.title !== entry.title ||
      current.alternate !== entry.alternate
    : result?.ok === false && result.reason !== 'unavailable';
  useLayoutEffect(() => {
    if (changed) edition.retire();
  }, [changed, edition]);
  return { read, page, row, changed };
}

export function TrackCheck({
  edition,
  entry,
  letter,
  locale,
  pageNumber,
  back,
  link,
}: {
  edition: Pressing;
  letter: string;
  locale: string;
  pageNumber: number;
  entry: Entry;
  back: (remove: boolean) => void;
  link: TrackLink;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const o = { locale: locale as never };
  const { read, page, row, changed } = useTrackEvidence({ edition, entry, pageNumber, locale });
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('[data-slot=track-checks]')?.scrollIntoView({ block: 'start' });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  if (changed) return null;
  return (
    <section
      className="min-w-0 space-y-1 border-s-2 border-border ps-3"
      onKeyDown={(e) => {
        if (!e.defaultPrevented && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          back(true);
        }
      }}
    >
      <h4 ref={heading} tabIndex={-1} className="scroll-mt-32 font-medium">
        <bdi>
          {letter} · {edition.name}
        </bdi>
      </h4>
      {read.isFetching || read.isPending ? (
        <p role="status">{m.subject_relation_loading({}, o)}</p>
      ) : !page || !row?.statement ? (
        <div role="alert">
          {m.music_release_unavailable({}, o)} <Retry locale={locale} retry={() => void read.refetch()} />
        </div>
      ) : (
        <>
          <a className="ui-touch-target flex items-center flex-wrap gap-x-2 text-destination hover:underline" {...link}>
            <bdi className="font-semibold">{entry.title}</bdi>
            <bdi>{entry.identity}</bdi>
          </a>
          {entry.recording ? (
            <RecordingTime entry={entry} locale={locale} />
          ) : (
            <p>{m.music_trackorder_unresolved({}, o)}</p>
          )}
          {row.statement.references.length ? (
            <StatementReferenceGroups
              references={row.statement.references}
              locale={locale}
              showPropertyIds={false}
              label={(id) => page.labels[id] ?? { text: id }}
              value={(snak) => (
                <MusicEvidenceValue
                  snak={snak}
                  related={row.related}
                  locale={locale}
                  link={({ children }) => <>{children}</>}
                />
              )}
            />
          ) : (
            <p>{m.music_reader_source_unavailable({}, o)}</p>
          )}
          {historicalStatement(row.statement, page.digest) && <p>{m.release_fidelity_historical({}, o)}</p>}
        </>
      )}
      <div className="flex items-center flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={() => back(false)}>
          {m.music_disctrack_jump({}, o)}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => back(true)}>
          {m.music_listing_hide({}, o)}
        </Button>
      </div>
    </section>
  );
}
