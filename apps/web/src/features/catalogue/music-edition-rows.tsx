import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ContextType } from 'react';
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
import type { EditionNavigation } from './music-reader-view';
import { musicReleaseEntry } from './contract/media-types';
import { isMusicRelease } from './music-release-reader/model';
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
  blocked,
}: {
  blocked: boolean;
  choice: RecordingChoice;
  title: string;
  returnTo: string;
  row: Edition;
  overview: NonNullable<ContextType<typeof OverviewContext>>;
  address: AlbumEditionAddress;
}) {
  const instance = useId();
  const [retired, setRetired] = useState(false);
  useLayoutEffect(() => {
    if (blocked) setRetired(true);
  }, [blocked]);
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
    page.requestedRealm === overview.realm &&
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
  const selected = choice.pair.find((entry) => entry.address.id === row.subject && entry.membership === row.statement);
  const stale =
    selected && !read.isFetching && (!current || selected.address.expectedRevision !== body?.subject.revision);
  useLayoutEffect(() => {
    if (selected && stale) {
      setRetired(true);
      selected.retire();
    }
  }, [stale, selected]);
  if (read.isFetching) return <p role="status">{m.subject_relation_loading({}, o)}</p>;
  if (!current || retired || stale)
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
              label={editionName(row, locale) ?? ''}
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
  const track =
    position?.type === 'value' && typeof position.content === 'string'
      ? m.music_listing_track({ position: position.content }, o)
      : '';
  return [holder, track].filter(Boolean).join(' · ');
}

type EditionProps = {
  rows: Edition[];
  label?: string;
  locale: string;
  address: AlbumEditionAddress | undefined;
  navigation: EditionNavigation | undefined;
};

function focusEdition(target: HTMLElement | null | undefined) {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'center' });
}

// Only deliberate track list choices outlive a cursor. Edition disclosures and recording searches stay local.
export function MusicEditionRows(props: EditionProps) {
  const { address, navigation, locale, rows } = props;
  const o = { locale: locale as never };
  const overview = useContext(OverviewContext);
  const [pair, setPair] = useState<Pressing[]>([]);
  const [lost, setLost] = useState<string>();
  const [target, setTarget] = useState<string>();
  const notice = useRef<HTMLParagraphElement>(null);
  const region = useRef<HTMLDivElement>(null);
  const retireChoice = useCallback((membership: string) => {
    setPair([]);
    setLost(membership);
  }, []);
  const local = pair.filter((entry) => entry.position.address.cursor === address?.cursor);
  const missing = local.find(
    (entry) =>
      !rows.some(
        (row) =>
          row.subject === entry.address.id &&
          row.statement === entry.membership &&
          row.property === albumEditionProperty &&
          row.summary &&
          musicReleaseEntry(row.summary.type, row.summary.types) &&
          (!row.assertion || spoilerLevel(row.assertion) <= (overview?.reader.spoilerLevel ?? 0)),
      ),
  );
  if (missing) retireChoice(missing.membership);
  const previousCursor = useRef(address?.cursor);
  useLayoutEffect(() => {
    if (previousCursor.current === address?.cursor) return;
    previousCursor.current = address?.cursor;
    // A collapsed page can leave the old scroll position far below the editions.
    if (pair.length && !local.length)
      focusEdition(region.current?.closest('section')?.querySelector<HTMLElement>('h2, h3'));
  }, [address?.cursor, local.length, pair.length]);
  useLayoutEffect(() => {
    if (lost && !pair.length) focusEdition(notice.current);
  }, [lost, pair.length]);
  const returnTo =
    subjectVisitReturn(overview?.currentHref, locale) ??
    (address && overview?.subject === address.id
      ? addressedMusicSubject(
          subjectHref({ id: address.id, label: overview.subjectLabel ?? '' }, locale).href,
          address.context,
          overview.realm,
        )
      : '');
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere" ref={region} tabIndex={-1}>
      {lost && !pair.length && (
        <p role="alert" tabIndex={-1} ref={notice} className="text-sm">
          {m.music_edition_lost({}, o)}
        </p>
      )}
      {pair.map((entry, index) =>
        local.includes(entry) ? null : (
          <div key={entry.membership} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <p role="status" className="min-w-0 flex-[1_1_18rem] font-medium">
              {index === 0 ? 'A' : 'B'} · <bdi>{entry.name}</bdi>
            </p>
            <div className="flex flex-wrap items-center gap-x-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ui-control-sm"
                disabled={!!navigation?.window.pending}
                aria-description={entry.name}
                onClick={() => {
                  setTarget(entry.membership);
                  navigation?.move(entry.position);
                }}
              >
                {m.music_disctrack_jump({}, o)}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ui-control-sm"
                onClick={() => {
                  setPair([]);
                  focusEdition(region.current?.querySelector('button[aria-expanded]') ?? region.current);
                }}
              >
                {pair.length === 1 ? m.music_edition_clear({}, o) : m.music_pressing_close({}, o)}
              </Button>
            </div>
          </div>
        ),
      )}
      {!rows.length && <p role="status">{m.music_context_empty_page({}, o)}</p>}
      <EditionPage
        {...props}
        key={address?.cursor ?? ''}
        pair={pair}
        setPair={(next) => {
          setLost(undefined);
          setPair(next);
        }}
        retireChoice={retireChoice}
        returnTo={returnTo}
        local={local}
        target={target}
        lost={lost}
      />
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
            const opener = pair[1]?.opener.current ?? pair[0]?.opener.current;
            setPair([]);
            focusEdition(opener ?? region.current?.querySelector('button[aria-expanded]') ?? region.current);
          }}
        />
      )}
    </div>
  );
}

function EditionPage({
  address,
  navigation,
  rows,
  label: groupLabel,
  locale,
  local,
  target,
  pair,
  setPair,
  retireChoice,
  returnTo,
  lost,
}: EditionProps &
  Pick<RecordingChoice, 'pair' | 'setPair' | 'retireChoice'> & {
    returnTo: string;
    local: Pressing[];
    target: string | undefined;
    lost: string | undefined;
  }) {
  const overview = useContext(OverviewContext);
  const [comparison, choose] = useState<Comparison>();
  const [returning] = useState(() => {
    const entry = local.find((item) => item.membership === target) ?? local[0];
    return entry && rows.find((row) => row.subject === entry.address.id && row.statement === entry.membership);
  });
  const expanded = rows.findLast((row) =>
    local.some((entry) => row.subject === entry.address.id && row.statement === entry.membership),
  );
  const origin = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (returning) focusEdition(origin.current);
  }, [returning]);
  const [opened, setOpened] = useState<string[]>(() => local.map((entry) => entry.address.id + ':' + entry.membership));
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
      <MusicList
        selected={expanded}
        rows={rows}
        label={groupLabel ?? m.subject_editions({}, o)}
        locale={locale}
        limit={3}
      >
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
                    <ListRowControl className="w-full">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="ui-control-sm w-full justify-start px-0"
                        ref={row === returning ? origin : undefined}
                        aria-expanded={active}
                        aria-label={m.music_edition_check({}, o) + ' · ' + title}
                        onClick={() => {
                          if (lost) setPair([]);
                          const next = active ? opened.filter((k) => k !== key) : [...opened.slice(-2), key];
                          if (local.some((entry) => !next.includes(entry.address.id + ':' + entry.membership)))
                            setPair([]);
                          setOpened(next);
                        }}
                      >
                        {m.music_edition_check({}, o)}
                        <ChevronDown aria-hidden className={active ? 'rotate-180' : ''} />
                      </Button>
                    </ListRowControl>
                  )}
                </ListRow>
                {active && canRead && (
                  <EditionCheck
                    blocked={lost === row.statement}
                    choice={{
                      comparison,
                      choose,
                      pair,
                      setPair,
                      retireChoice,
                      paged: !!(address.cursor || navigation?.window.page?.next),
                      position: {
                        address,
                        pageNumber: navigation?.window.pageNumber ?? 1,
                        history: navigation?.window.history ?? [],
                      },
                    }}
                    title={title}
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
    </>
  );
}
