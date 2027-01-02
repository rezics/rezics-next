import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { useContext, useId, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSubjectCommunityReading } from '../pages/subject-community-lifetime';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { OverviewSection } from '../pages/overview-section';
import { OverviewContext, useWorkPublicationStatements } from '../pages/overview-context';
import { ReadingOverviewContext } from '../pages/reading-overview';
import { FactRows, FactRow, FactValue } from '../pages/fact-rows';
import { SubjectListPreview } from '../pages/subject-list-preview';
import { MusicFact } from './music-overview';
import { MusicEditionRows } from './music-edition-rows';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { CandidateValue } from '../pages/scalar-value';
import { fieldLabel, pageText, PlainLink, type PageLink, type Stmt } from '../pages/shared';
import { loadAlbumEditions } from './album-profile-actions';
import { AlbumProfileEntry } from './album-profile-entry';
import { SourceRecordList } from './source-record-list';
import type { ProfileBound } from '../pages/page-model';
import {
  musicReaderVisit,
  musicBacklinks,
  profileFields,
  moveAlbumEditionWindow,
  settleAlbumEditionWindow,
  type AlbumEditionAddress,
  type AlbumEditionMove,
  type AlbumEditionRead,
  type AlbumEditionWindow,
  type AlbumDefinitions,
  type MusicReaderVisit,
  type ProfileField,
  type ProfileGroup,
  type ProfileReaderState,
  type ProfileSourceRecord,
} from './music-reader';
import type { SubjectRead } from '@rezics/client';

const actionClass = 'ui-control';

export type EditionNavigation = {
  window: AlbumEditionWindow;
  move: (move: AlbumEditionMove, keyboardOrigin?: HTMLButtonElement) => void;
};

function options(locale: string) {
  return { locale: locale as never };
}

function statementOf(read: SubjectRead, property: string, id: string): Stmt | undefined {
  const held = read.subject.statements[property];
  return Array.isArray(held) ? (held.find((statement) => statement.id === id) as Stmt | undefined) : undefined;
}

function stateCopy(state: ProfileReaderState, locale: string, kind: 'music' | 'screen') {
  const o = options(locale);
  if (state === 'loading') return m.candidate_loading({}, o);
  if (state === 'denied') return kind === 'music' ? m.music_reader_denied({}, o) : m.screen_reader_denied({}, o);
  if (state === 'stale') return kind === 'music' ? m.music_reader_stale({}, o) : m.screen_reader_stale({}, o);
  if (state === 'empty') return kind === 'music' ? m.music_reader_empty({}, o) : m.screen_reader_empty({}, o);
  return kind === 'music' ? m.music_reader_unavailable({}, o) : m.screen_reader_unavailable({}, o);
}

function FieldList({
  field,
  group,
  read,
  locale,
  link,
}: {
  field: ProfileField;
  group: string;
  read: SubjectRead;
  locale: string;
  link: PageLink;
}) {
  const o = options(locale);
  const label = fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, locale);
  const contributors = field.property === 'schema:contributor';
  return (
    <FactRow
      data-property={field.property}
      data-profile-group={group}
      label={contributors ? m.subject_credit_contributors({}, o) : label.text}
      labelLang={contributors ? undefined : label.lang}
    >
      <FactValue>
        <div data-slot={`profile-group-${group}`}>
          {contributors && (
            <span lang={label.lang} className="sr-only">
              {label.text}
            </span>
          )}
          <SubjectListPreview
            locale={locale}
            label={label.text}
            count={field.values.length}
            limit={3}
            fullHref={undefined}
          >
            {(visible) =>
              field.values.slice(0, visible).map((value) => {
                const statement = statementOf(read, field.property, value.id);
                if (!statement) return null;
                const withheld =
                  statement.property.data_type === 'wikibase-item' &&
                  statement.value.type === 'value' &&
                  !value.targetLabel;
                return (
                  <MusicFact key={value.id} statement={statement} locale={locale}>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-0.5">
                      {withheld ? (
                        <span className="text-muted-foreground">{m.work_parts_unresolved({}, o)}</span>
                      ) : (
                        <CandidateValue
                          snak={statement}
                          related={read.related}
                          subject={read.subject.id}
                          locale={locale}
                          link={link}
                        />
                      )}
                      {!withheld && value.roleLabel && (
                        <span className="text-muted-foreground">({value.roleLabel})</span>
                      )}
                      {!withheld && value.creditedAs && value.creditedAs !== value.targetLabel && (
                        <span className="text-muted-foreground">
                          {m.music_reader_credited_as({}, o)} {value.creditedAs}
                        </span>
                      )}
                    </div>
                  </MusicFact>
                );
              })
            }
          </SubjectListPreview>
        </div>
      </FactValue>
    </FactRow>
  );
}

export function ProfileSourceList({ sources, locale }: { sources: readonly ProfileSourceRecord[]; locale: string }) {
  if (!sources.length) return null;
  const o = options(locale);
  return (
    <section data-slot="profile-source-evidence" className="min-w-0 space-y-3 text-sm">
      <ContentItemHeading level={2} className="font-semibold">
        {m.subject_sources({}, o)}
      </ContentItemHeading>
      <SourceRecordList sources={sources} empty={m.music_reader_source_unavailable({}, o)} />
    </section>
  );
}

export function ProfileBoundNotes({ bounds, locale }: { bounds: readonly ProfileBound[]; locale: string }) {
  const incomplete = bounds.filter((bound) => !bound.complete);
  if (!incomplete.length) return null;
  return (
    <ul data-slot="profile-bounded-relations" className="text-sm text-muted-foreground">
      {incomplete.map((bound) => (
        <li key={bound.property}>{m.profile_reader_page_incomplete({ label: bound.property }, options(locale))}</li>
      ))}
    </ul>
  );
}

function AlbumFacts({
  groups,
  read,
  locale,
  link,
}: {
  groups: readonly ProfileGroup[];
  read: SubjectRead;
  locale: string;
  link: PageLink;
}) {
  const inSubject = useContext(OverviewContext)?.subject === read.subject.id;
  const heading = useId();
  const publication = useWorkPublicationStatements(read.subject);
  // Summary, tags, external identifiers and the bibliography have their own Subject destinations.
  const fields = groups.flatMap((group) =>
    group.id === 'authored' || group.id === 'classification'
      ? []
      : group.fields
          .filter(
            (field) =>
              !field.values.every((value) => publication?.has(value.id)) &&
              ![
                'schema:track',
                'schema:keywords',
                'schema:genre',
                'schema:url',
                'wdt:P973',
                'rezics:furtherReadingUrl',
              ].includes(field.property) &&
              read.subject.statements[field.property]?.[0]?.property.data_type !== 'external-id',
          )
          .map((field) => ({ group: group.id, field })),
  );
  if (!fields.length) return null;
  const title = m.music_reader_details({}, options(locale));
  const facts = (
    <ReadingOverviewContext.Provider value={true}>
      <FactRows>
        {fields.map(({ group, field }) => (
          <FieldList key={field.property} group={group} field={field} read={read} locale={locale} link={link} />
        ))}
      </FactRows>
    </ReadingOverviewContext.Provider>
  );
  return inSubject ? (
    <NativeDisclosure label={title}>{facts}</NativeDisclosure>
  ) : (
    <OverviewSection headingId={heading} title={title}>
      {facts}
    </OverviewSection>
  );
}

function EditionList({
  editions,
  locale,
  onRetry,
  title,
  navigation,
}: {
  editions: AlbumEditionRead | undefined;
  locale: string;
  onRetry?: () => void;
  navigation?: EditionNavigation;
  title?: string;
}) {
  const o = options(locale);
  const heading = useId();
  const overview = useContext(OverviewContext);
  const failure = navigation?.window.failure ?? (editions && !editions.ok ? editions : undefined);
  const pending = !!navigation?.window.pending;
  const retained = !!(editions?.ok && editions.admitted && (pending || failure));
  if (
    overview &&
    !pending &&
    !failure &&
    editions?.ok &&
    editions.admitted &&
    !editions.rows.length &&
    !editions.next &&
    editions.caughtUp &&
    !navigation?.window.address.cursor &&
    !navigation?.window.pageNumber
  )
    return null;
  return (
    <OverviewSection
      headingId={heading}
      headingProps={{ tabIndex: -1 }}
      title={title ?? m.subject_editions({}, o)}
      data-slot="music-album-editions"
      data-retained-page={retained || undefined}
      aria-busy={pending}
    >
      {failure ? (
        <p role="alert">
          {failure.reason === 'withheld'
            ? title
              ? m.music_location_withheld({}, o)
              : m.music_reader_denied({}, o)
            : failure.reason === 'invalid'
              ? m.music_context_invalid_address({}, o)
              : title
                ? m.music_location_unavailable({}, o)
                : m.album_tracks_unavailable({}, o)}
        </p>
      ) : null}
      {retained ? <p role="status">{m.music_context_last_good({}, o)}</p> : null}
      {pending && editions ? <p role="status">{m.music_context_page_loading({}, o)}</p> : null}
      {!editions && !failure ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !editions?.ok ? null : !editions.admitted ? (
        <p role="status">{title ? m.music_location_unavailable({}, o) : m.album_tracks_unconfigured({}, o)}</p>
      ) : editions.rows.length || (navigation && !navigation.window.address.type) ? (
        <MusicEditionRows
          key={JSON.stringify([
            navigation?.window.address.id,
            navigation?.window.address.context,
            navigation?.window.address.property,
            overview?.cacheReader,
            overview?.realm,
            overview?.releaseDigest,
            overview?.reader.spoilerLevel,
            locale,
          ])}
          navigation={navigation}
          rows={editions.rows}
          locale={locale}
          address={navigation?.window.address}
          label={title ?? m.subject_editions({}, o)}
        />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.music_context_empty_page({}, o)}
        </p>
      )}
      {editions?.ok && editions.admitted ? (
        <>
          <p role="status" className={editions.caughtUp ? 'sr-only' : 'text-sm text-muted-foreground'}>
            {editions.caughtUp ? m.album_tracks_current({}, o) : m.work_parts_pending({}, o)}
          </p>
        </>
      ) : null}
      {navigation ? (
        <div
          className={
            navigation.window.history.length || (editions?.ok && editions.next) || failure?.reason === 'unavailable'
              ? 'flex min-w-0 flex-wrap gap-3'
              : 'hidden'
          }
        >
          <VisitedPageNavigation
            section={title ?? m.subject_editions({}, o)}
            locale={locale}
            busy={pending}
            current={navigation.window.address.cursor}
            offered={!failure && editions?.ok && editions.admitted ? editions.next : undefined}
            trail={{
              page: navigation.window.pageNumber ?? (navigation.window.address.cursor ? null : 1),
              prior: navigation.window.history.map(({ cursor }) => cursor),
            }}
            onSelect={(target, direction, trigger, fromKeyboard) => {
              const { history, pageNumber } = navigation.window;
              const index = history.findIndex(({ cursor }) => cursor === target);
              const move =
                direction === 'next'
                  ? 'next'
                  : direction === 'first'
                    ? 1
                    : pageNumber && index >= 0
                      ? pageNumber - (history.length - index)
                      : 'previous';
              navigation.move(move, fromKeyboard ? trigger : undefined);
            }}
          />
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            hidden={failure?.reason !== 'unavailable'}
            disabled={pending || failure?.reason !== 'unavailable'}
            onClick={(event) => navigation.move('retry', event.detail === 0 ? event.currentTarget : undefined)}
          >
            {m.music_context_retry_page({}, o)}
          </Button>
        </div>
      ) : failure?.reason === 'unavailable' && onRetry ? (
        <Button type="button" variant="outline" className={actionClass} onClick={onRetry}>
          {m.music_context_retry_page({}, o)}
        </Button>
      ) : null}
    </OverviewSection>
  );
}

export function MusicAlbumReader({
  locale,
  release,
  public: publicRead,
  bounds,
  editions,
  reason,
  loading,
  onRetry,
  onEditionRetry,
  editionNavigation,
  link = PlainLink,
}: {
  locale: string;
  release?: AlbumDefinitions;
  public?: SubjectRead | null;
  bounds?: readonly ProfileBound[];
  editions?: AlbumEditionRead;
  reason?: Exclude<ProfileReaderState, 'ready' | 'empty'>;
  loading?: boolean;
  onRetry?: () => void;
  onEditionRetry?: () => void;
  editionNavigation?: EditionNavigation;
  link?: PageLink;
}) {
  const visit: MusicReaderVisit = musicReaderVisit({
    locale,
    ...(publicRead !== undefined ? { public: publicRead } : {}),
    ...(release ? { release } : {}),
    ...(bounds ? { bounds } : {}),
    ...(editions ? { editions } : {}),
    ...(reason ? { reason } : {}),
    ...(loading ? { loading } : {}),
  });
  const o = options(locale);
  const inSubject = useContext(OverviewContext)?.subject === publicRead?.subject.id;
  return (
    <article data-slot="music-album-reader" className="min-w-0 space-y-8 [overflow-wrap:anywhere]">
      {visit.state !== 'ready' && visit.state !== 'empty' ? (
        <p role={visit.state === 'loading' ? 'status' : 'alert'}>{stateCopy(visit.state, locale, 'music')}</p>
      ) : null}
      {visit.state === 'empty' && !inSubject ? <p role="status">{stateCopy('empty', locale, 'music')}</p> : null}
      {onRetry && visit.state !== 'ready' && visit.state !== 'loading' ? (
        <Button type="button" variant="outline" className={actionClass} onClick={onRetry}>
          {m.catalogue_create_retry({}, o)}
        </Button>
      ) : null}
      {visit.state === 'ready' || visit.state === 'empty' ? (
        <EditionList
          editions={visit.editions}
          locale={locale}
          {...(onEditionRetry ? { onRetry: onEditionRetry } : {})}
          {...(editionNavigation ? { navigation: editionNavigation } : {})}
        />
      ) : null}
      {publicRead && visit.state === 'ready' ? (
        <AlbumFacts groups={visit.groups} read={publicRead} locale={locale} link={link} />
      ) : null}
      <ProfileBoundNotes
        bounds={visit.bounds.flatMap((bound) => {
          const label =
            bound.property === 'schema:releaseOf'
              ? m.subject_editions({}, o)
              : visit.groups.flatMap((group) => group.fields).find((field) => field.property === bound.property)?.label
                  .text;
          return label ? [{ ...bound, property: label }] : [];
        })}
        locale={locale}
      />
      {!inSubject && visit.correction ? (
        <div className="flex min-w-0 flex-wrap gap-3">
          <AlbumProfileEntry id={visit.correction.id} label={visit.grain.text} locale={locale} />
        </div>
      ) : null}
      {!inSubject && <ProfileSourceList sources={visit.sources} locale={locale} />}
    </article>
  );
}

/** Ordinary MusicAlbum overview: composed public facts with the released album grouping. */
export function MusicAlbumOverview({
  source,
  reader = null,
  locale,
  public: publicRead,
  release,
  bounds,
  link = PlainLink,
  transport = nativeAlbumEditions,
}: {
  source?: object;
  reader?: string | null;
  locale: string;
  public: SubjectRead;
  release?: AlbumDefinitions | undefined;
  bounds?: readonly ProfileBound[];
  link?: PageLink;
  transport?: (address: AlbumEditionAddress) => Promise<AlbumEditionRead>;
}) {
  const origin = source ?? publicRead;
  const [definitions, setDefinitions] = useState({ source: origin, release, revision: 0 });
  const revision = definitions.source !== origin ? 0 : definitions.revision + Number(definitions.release !== release);
  if (definitions.source !== origin || definitions.release !== release)
    setDefinitions({ source: origin, release, revision });
  const reading = useSubjectCommunityReading({
    source: origin,
    reader,
    descriptor: JSON.stringify([publicRead.subject.id, publicRead.subject.context, locale, revision]),
  });
  if (!reading.available) return <p role="status">{m.music_reader_stale({}, options(locale))}</p>;
  return (
    <AlbumOverviewWindow
      key={reading.key}
      locale={locale}
      public={publicRead}
      {...(release ? { release } : {})}
      {...(bounds ? { bounds } : {})}
      link={link}
      transport={transport}
      isCurrent={reading.isCurrent}
    />
  );
}

const nativeAlbumEditions = (address: AlbumEditionAddress) => loadAlbumEditions({ data: address });

function AlbumOverviewWindow({
  transport,
  isCurrent,
  related,
  ...props
}: Parameters<typeof MusicAlbumReader>[0] & {
  transport: (address: AlbumEditionAddress) => Promise<AlbumEditionRead>;
  isCurrent: () => boolean;
  related?: Required<Pick<AlbumEditionAddress, 'type' | 'property'>> & { label: string };
}) {
  const [window, setWindow] = useState<AlbumEditionWindow>(() => {
    const address = {
      ...(related ? { type: related.type, property: related.property } : {}),
      id: props.public!.subject.id,
      context: props.public!.subject.context!,
    };
    return {
      address,
      history: [],
      ...(props.release && address.context
        ? { pending: { address, history: [] } }
        : { failure: { address, history: [], reason: 'unavailable' } }),
    };
  });
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const read = useRef(transport).current;
  const opener = useRef<HTMLButtonElement | undefined>(undefined);
  const pending = window.pending;
  useLayoutEffect(() => {
    if (pending) return;
    const target = opener.current;
    opener.current = undefined;
    if (!target?.isConnected || !current.current()) return;
    if (document.activeElement !== target && document.activeElement !== document.body) return;
    if (!target.disabled) target.focus();
    else target.closest('section')?.querySelector<HTMLElement>('h2, h3')?.focus();
  }, [pending]);
  useEffect(() => {
    if (!pending || !current.current()) return;
    let retired = false;
    const receive = (result: AlbumEditionRead) => {
      if (!retired && current.current()) setWindow((window) => settleAlbumEditionWindow(window, pending, result));
    };
    // One exact native read; no cache of old page bodies, refill or background refetch.
    void Promise.resolve()
      .then(() => {
        if (!retired && current.current()) return read(pending.address);
        return { ok: false, reason: 'unavailable' } as const;
      })
      .then(receive, () => receive({ ok: false, reason: 'unavailable' }));
    return () => {
      retired = true;
    };
  }, [pending, read]);
  const editions = window.page ?? (window.failure ? { ok: false as const, reason: window.failure.reason } : undefined);
  const navigation: EditionNavigation = {
    window,
    move: (move, keyboardOrigin) => {
      if (current.current() && !window.pending) {
        opener.current = keyboardOrigin;
        setWindow((window) => moveAlbumEditionWindow(window, move));
      }
    },
  };
  if (related)
    return editions?.ok && !editions.admitted ? null : (
      <EditionList title={related.label} locale={props.locale} editions={editions} navigation={navigation} />
    );
  return (
    <MusicAlbumReader
      {...props}
      {...(editions ? { editions } : {})}
      {...(props.release && window.address.context ? { editionNavigation: navigation } : {})}
    />
  );
}

/** A composition may have recordings, direct placements, or both. Keep their cursors independent. */
export function MusicRelatedOverview({
  source,
  reader,
  public: read,
  release,
  locale,
  link,
}: {
  source: object;
  reader: string | null;
  public: SubjectRead;
  release: AlbumDefinitions;
  locale: string;
  link: PageLink;
}) {
  const { type, id, context } = read.subject;
  const reading = useSubjectCommunityReading({
    source,
    reader,
    descriptor: JSON.stringify([id, context, type, locale]),
  });
  if (!reading.available || (type !== 'schema:MusicComposition' && type !== 'schema:MusicRecording')) return null;
  const credits =
    type === 'schema:MusicComposition'
      ? profileFields(
          release,
          read,
          ['schema:musicBy', 'schema:author', 'schema:contributor'].filter((property) =>
            release.types[type]?.properties.includes(property),
          ),
          locale,
        )
      : [];
  return (
    <>
      {!!credits.length && (
        <FactRows>
          {credits.map((field) => (
            <FieldList key={field.property} field={field} group="credits" read={read} locale={locale} link={link} />
          ))}
        </FactRows>
      )}
      {musicBacklinks[type].map((property) => {
        const descriptor = release.properties[property];
        if (
          !descriptor?.targets?.includes(type) ||
          !descriptor.relation?.inverse ||
          descriptor.relation.inverse === 'none'
        )
          return null;
        const label = fieldLabel(pageText(descriptor.relation.inverseLabels, locale), locale);
        return label.text ? (
          <AlbumOverviewWindow
            key={reading.key + property}
            locale={locale}
            public={read}
            release={release}
            related={{ type, property, label: label.text }}
            transport={nativeAlbumEditions}
            isCurrent={reading.isCurrent}
          />
        ) : null;
      })}
    </>
  );
}
