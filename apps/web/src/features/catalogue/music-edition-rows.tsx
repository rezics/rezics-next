import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useContext, useId, useState, type ContextType } from 'react';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { subjectVisitReturn, withSubjectVisitReturn } from '../pages/subject-visit-navigation';
import { contextHref } from '../pages/context-navigation';
import { OverviewContext } from '../pages/overview-context';
import { subjectPageQuery } from '../pages/subject-queries';
import { subjectBody } from '../pages/subject-read';
import { fieldLabel, pageText, spoilerLevel, type PageLink } from '../pages/shared';
import { admittedProperty, historicalStatement, selectedStatements } from './release-fidelity/model';
import { MusicFact, MusicList } from './music-overview';
import { albumEditionProperty, type AlbumEditionAddress, type AlbumEditionRead } from './music-reader';
import { isMusicRelease, musicReleaseEntry } from './music-release-reader/model';
import { addressedMusicSubject } from './music-navigation';
import { musicReleaseReturnHref } from './music-release-reader/navigation';
import { PressingTracks, type Comparison, type RecordingChoice } from './music-release-reader/compare';
import type { Pressing } from './music-release-reader/track-order';
import { TrackComparison } from './music-release-reader/track-comparison';
import { EditionCopies } from './music-release-reader/copies';
import { EditionValue } from './music-release-reader/edition-value';

type Edition = Extract<AlbumEditionRead, { ok: true }>['rows'][number];
const fields = [
  'wdt:P437',
  'schema:musicReleaseFormat',
  'schema:datePublished',
  'schema:releaseDate',
  'schema:catalogNumber',
  'schema:recordLabel',
  'schema:contentLocation',
  'schema:spatialCoverage',
  'wdt:P495',
  'wdt:P17',
];
const textOnly: PageLink = ({ children }) => <>{children}</>;

function EditionCheck({
  row,
  overview,
  address,
  returnTo,
  title,
  choice,
}: {
  choice: RecordingChoice;
  title: string;
  returnTo: string;
  row: Edition;
  overview: NonNullable<ContextType<typeof OverviewContext>>;
  address: AlbumEditionAddress;
}) {
  const instance = useId();
  const [retired, setRetired] = useState(false);
  const { locale, cacheReader, releaseDigest, reader } = overview;
  const o = { locale: locale as never };
  const request = subjectPageQuery(row.subject, locale, 'overview', overview.realm, cacheReader ?? null);
  const read = useQuery({
    ...request,
    queryKey: ['album-edition-check', instance, ...request.queryKey],
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  if (read.isFetching) return <p role="status">{m.subject_relation_loading({}, o)}</p>;
  const page = read.data?.kind === 'page' ? read.data.page : undefined;
  const body = page && subjectBody(page);
  const catalogue = page?.catalogue;
  const definitions =
    catalogue?.state === 'released' && catalogue.digest === releaseDigest ? catalogue.definitions : undefined;
  const forward = (property: string) =>
    catalogue?.directions?.some(
      (d) =>
        d.property === property && d.direction === 'forward' && d.state === 'admitted' && d.release === releaseDigest,
    );
  const membership = address.property ?? albumEditionProperty;
  const current =
    !read.isError &&
    !!page &&
    !!body &&
    !body.account &&
    !!definitions &&
    !!releaseDigest &&
    body.subject.id === row.subject &&
    body.subject.type === row.summary?.type &&
    page.requestedReader === (cacheReader ?? null) &&
    body.subject.context === address.context &&
    page.context?.id === address.context &&
    isMusicRelease(definitions, body.subject.type) &&
    row.property === membership &&
    forward(membership) &&
    selectedStatements(body.subject.statements[membership]).some(
      (s) =>
        s.id === row.statement &&
        s.property.id === membership &&
        s.value.type === 'value' &&
        s.value.content === address.id &&
        spoilerLevel(s) <= reader.spoilerLevel,
    );
  if (!current || retired)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="text-sm text-muted-foreground">
          {m.literary_edition_compare_unavailable({}, o)}
        </p>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => {
            setRetired(false);
            void read.refetch();
          }}
        >
          {m.catalogue_create_retry({}, o)}
        </Button>
      </div>
    );
  const facts = fields.flatMap((property) => {
    if (!admittedProperty(definitions, body.subject.type, property)) return [];
    const descriptor = definitions.properties[property]!;
    if (descriptor.relation && !forward(property)) return [];
    const selected = selectedStatements(body.subject.statements[property]).filter((s) => s.property.id === property);
    if (!selected.length) return [];
    const label = fieldLabel(pageText(descriptor.labels, locale), locale);
    return [
      <div key={property} className="min-w-0">
        <dt className="text-xs text-muted-foreground" lang={label.lang}>
          {label.text || property}
        </dt>
        <dd className="space-y-1 text-sm font-medium">
          {selected.map((statement) => (
            <MusicFact key={statement.id} statement={statement} locale={locale}>
              <div>
                <EditionValue
                  statement={statement}
                  digest={releaseDigest}
                  date={descriptor.datatype === 'time'}
                  related={body.related}
                  link={textOnly}
                  locale={locale}
                />
              </div>
              {historicalStatement(statement, releaseDigest) && (
                <span className="text-sm font-normal text-muted-foreground">
                  {m.release_fidelity_historical({}, o)}
                </span>
              )}
            </MusicFact>
          ))}
        </dd>
      </div>,
    ];
  });
  const number = admittedProperty(definitions, body.subject.type, 'schema:catalogNumber')
    ? selectedStatements(body.subject.statements['schema:catalogNumber']).find(
        (s) =>
          s.property.id === 'schema:catalogNumber' &&
          spoilerLevel(s) <= reader.spoilerLevel &&
          s.value.type === 'value' &&
          typeof s.value.content === 'string',
      )?.value
    : undefined;
  const track =
    membership === 'schema:track' &&
    musicReleaseReturnHref({
      address: { id: row.subject, context: address.context, stream: 'forward:schema:track' },
      locale,
      ...(overview.realm ? { realm: overview.realm } : {}),
      label: editionName(row, locale) ?? '',
      revision: body.subject.revision,
      digest: releaseDigest,
      focus: { holder: row.subject, statementId: row.statement },
    });
  return (
    <>
      {facts.length ? (
        <dl
          aria-live="polite"
          className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-4 gap-y-2 pb-2"
        >
          {facts}
        </dl>
      ) : (
        <p role="status">{m.music_edition_missing({}, o)}</p>
      )}
      {membership === albumEditionProperty && (
        <div className="space-y-2 pb-2">
          {forward('schema:track') ? (
            <PressingTracks
              {...choice}
              title={number?.type === 'value' ? title + ' · ' + number.content : title}
              overview={overview}
              membership={row.statement}
              address={{
                id: row.subject,
                context: address.context,
                stream: 'forward:schema:track',
                expectedRevision: body.subject.revision,
                expectedDigest: releaseDigest,
              }}
              returnTo={returnTo}
              retire={() => setRetired(true)}
            />
          ) : (
            <EditionCopies edition={row.subject} title={title} />
          )}
        </div>
      )}
      {track && (
        <a
          className="ui-touch-target inline-flex items-center text-sm font-medium text-destination hover:underline"
          href={withSubjectVisitReturn(track, returnTo, locale)}
          aria-description={title}
        >
          {m.music_edition_find_track({}, o)}
        </a>
      )}
    </>
  );
}

function editionName(row: Edition, locale: string) {
  return row.summary
    ? row.summary.label?.value || row.label || m.subject_value_unlabelled({}, { locale: locale as never })
    : undefined;
}

function trackListing(row: Edition, locale: string) {
  if (!row.summary || row.property !== 'schema:track') return '';
  const o = { locale: locale as never };
  const holder = musicReleaseEntry(row.summary.type, row.summary.types)
    ? m.music_release_edition({}, o)
    : row.summary.type === 'schema:MusicAlbum'
      ? m.music_release_album({}, o)
      : '';
  const position = row.assertion?.qualifiers.find(
    (part) => part.property.id === 'schema:position' && part.property.data_type === 'string',
  )?.value;
  const number = admittedProperty(definitions, body.subject.type, 'schema:catalogNumber')
    ? selectedStatements(body.subject.statements['schema:catalogNumber']).find(
        (s) =>
          s.property.id === 'schema:catalogNumber' &&
          spoilerLevel(s) <= reader.spoilerLevel &&
          s.value.type === 'value' &&
          typeof s.value.content === 'string',
      )?.value
    : undefined;
  const track =
    position?.type === 'value' && typeof position.content === 'string'
      ? m.music_listing_track({ position: position.content }, o)
      : '';
  return [holder, track].filter(Boolean).join(' · ');
}

/** Compare at most three deliberately opened rows on this membership page. No row prefetch. */
export function MusicEditionRows({
  rows,
  label: groupLabel,
  locale,
  address,
}: {
  rows: Edition[];
  label?: string;
  locale: string;
  address: AlbumEditionAddress | undefined;
}) {
  const overview = useContext(OverviewContext);
  const [pair, setPair] = useState<Pressing[]>([]);
  const [comparison, choose] = useState<Comparison>();
  const [opened, setOpened] = useState<string[]>([]);
  const returnTo =
    subjectVisitReturn(overview?.currentHref, locale) ??
    (address && overview?.subject === address.id
      ? addressedMusicSubject(
          subjectHref({ id: address.id, label: overview.subjectLabel ?? '' }, locale).href,
          address.context,
          overview.realm,
        )
      : '');
  const names = rows.map((row) => editionName(row, locale));
  const listings = rows.map((row) => trackListing(row, locale));
  const o = { locale: locale as never };
  return (
    <>
      {opened.length === 3 && rows.length > 3 && (
        <p className="text-sm text-muted-foreground" role="status">
          {m.music_edition_limit({}, o)}
        </p>
      )}
      <MusicList rows={rows} label={groupLabel ?? m.subject_editions({}, o)} locale={locale} limit={3}>
        {(row, i) => {
          const key = row.subject + ':' + row.statement;
          const label = names[i];
          if (!label || !row.summary)
            return (
              <ListRow key={key} className="py-3 text-muted-foreground">
                {m.work_parts_unresolved({}, o)}
              </ListRow>
            );
          const isEdition = musicReleaseEntry(row.summary.type, row.summary.types);
          const ambiguous = names.some(
            (name, index) => index !== i && name === label && listings[index] === listings[i],
          );
          const choice = [listings[i], ambiguous ? m.music_edition_option({ number: i + 1 }, o) : '']
            .filter(Boolean)
            .join(' · ');
          const title = choice ? choice + ' · ' + label : label;
          const canRead =
            (!address?.type || (address.property === 'schema:track' && !!row.assertion)) &&
            overview?.releaseDigest &&
            address &&
            overview.subject === address.id &&
            isEdition;
          const active = opened.includes(key);
          const titleHref = subjectHref({ id: row.subject, label }, locale).href;
          return (
            <li key={key} className="min-w-0 py-1 wrap-anywhere">
              <MusicFact statement={row.assertion ?? undefined} locale={locale}>
                <ListRow as="div" className="flex min-h-12 min-w-0 flex-wrap items-center justify-between gap-x-2">
                  <ListRowLink
                    href={withSubjectVisitReturn(
                      address
                        ? addressedMusicSubject(titleHref, address.context, overview?.realm)
                        : contextHref(titleHref, overview?.realm),
                      returnTo,
                      locale,
                    )}
                    className="inset-0"
                  >
                    {title}
                  </ListRowLink>
                  <div aria-hidden="true" className="min-w-0 flex-[1_1_12rem] py-2 font-medium text-destination">
                    {choice && <span className="block text-sm font-normal text-muted-foreground">{choice}</span>}
                    <bdi lang={row.summary.label?.language}>{label}</bdi>
                  </div>
                  {canRead && (
                    <ListRowControl className="shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="ui-control-sm px-1.5"
                        aria-expanded={active}
                        aria-label={m.music_edition_check({}, o) + ' · ' + title}
                        onClick={() =>
                          setOpened((old) =>
                            old.includes(key) ? old.filter((k) => k !== key) : [...old.slice(-2), key],
                          )
                        }
                      >
                        {m.music_edition_check({}, o)}
                        <ChevronDown aria-hidden className={active ? 'rotate-180' : ''} />
                      </Button>
                    </ListRowControl>
                  )}
                </ListRow>
                {active && canRead && (
                  <EditionCheck
                    choice={{ comparison, choose, pair, setPair }}
                    title={number?.type === 'value' ? title + ' · ' + number.content : title}
                    row={row}
                    overview={overview}
                    address={address}
                    returnTo={returnTo}
                  />
                )}
              </MusicFact>
            </li>
          );
        }}
      </MusicList>
      {pair[0] && pair[1] && overview?.subject && (
        <TrackComparison
          first={pair[0]}
          second={pair[1]}
          album={overview.subject}
          locale={locale}
          realm={overview.realm}
          threshold={overview.reader.spoilerLevel}
          returnTo={returnTo}
          onClose={() => {
            setPair([]);
            pair[1]?.opener.focus();
          }}
        />
      )}
    </>
  );
}
