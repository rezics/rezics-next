import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Cover, sharedRatio, type CoverSubject } from '@rezics/ui/cover';
import { CoverCard, CoverGrid } from '@rezics/ui/cover-card';
import { subjectTitle as disclosedTitle } from './realm-community/category-presentation';
import type { MenuEntry } from '@rezics/ui/menu';
import { ArrowLeftIcon, CalendarCheckIcon, ChevronRightIcon } from 'lucide-react';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { RealmPresence } from '../presence/indicators';
import { DiscussionReturn } from './realm-discussion-return';
import { RealmMembership, useRealmMembershipCheck, type RealmMembershipCheck } from './realm-membership';
import { realmDiscussionAccess, RealmHomeActions, type RealmFollowSession } from './realm-home-actions';
import { RealmCategories } from './realm-community/categories';
import type { usePinRefresh } from './realm-community/pin-refresh';
import { RealmDiscussionFeed } from './realm-community/feed';
import { RealmDiscussionWatch } from './realm-community/publication-controls';
import { CommunityFeedLayout, FeedInformationSidebar } from '../features/feed/community-feed-layout';
import { FicRealmLink } from '../library/fic/community/href';
import { RealmClassification } from './realm-community/managed-discussions';
import { RealmCommunityPolls } from './realm-community/polls';
import { usePollDirectoryAdmission } from './realm-community/polls-admission';
import { RealmApps } from './realm-apps';
import { RealmManagementEntry } from './realm-management/entry';
import {
  RealmPageLink,
  RealmReadingLinks,
  RealmViewNavigation,
  type RealmPageNavigation,
} from './realm-community/view-navigation';
import { hasRealmCatalogue } from './realm-context';
import { isCatalogueView, realmVisit } from './realm-community/views';
import { CommunitySectionNavigation } from './realm-community/navigation';
import { RealmShelfSection } from './realm-community/shelf-section';
import type { PublishedSubject, RealmHome, RealmPageData } from './realm-page-model';
import { useShelfList } from './realm-queries';
import {
  nativeHomeBinding,
  nativeHomeSourceIdentity,
  sameNativeHomeBinding,
  useRealmPageLifetime,
} from './realm-page-lifetime';
import {
  PublicationControls,
  ShelfContinuation,
  useShelfContinuationFocus,
  usePublicationControls,
} from './publication-controls-view';
import { RealmClaimPanel } from './realm-claim-panel';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import {
  sameRealmClaimSource,
  type RealmClaimAdapter,
  type RealmClaimRead,
  type RealmClaimSnapshot,
} from './realm-claim';
import { RealmHomeDetails, RealmHomeHeader, RealmImageSources } from './realm-home-header';
import type { ReadingScheduleEntry } from './reading-schedule';
import { ReadingScheduleView } from './reading-schedule-view';
import { RealmCatalogueCurrent } from './realm-catalogue-current';
import { useCommunityModerationAdvice } from '../moderation/community/entry';
import { isShelfRow, realmReadingSelection, realmShelfReturn } from './realm-reading-return';
import type { RealmCompleted, RealmPublicationCompletion } from './realm-community/completion';
import type { CommunityVisitApplication, RealmShelfTransport } from './contract/visit';
import { useRealmPublicationCompletion } from './application/publication-completion';
import { localizedRealmHref, useRealmReadingReturn, useSupplyingShelfCompletion } from './realm-reading';
import { ResourceMoreActions } from '../report/content-actions';
import { realmHomePath } from './realm-destination';

export type { RealmShelfTransport } from './contract/visit';

export type { RealmPublicationCompletion } from './realm-community/completion';

function subjectTitle(subject: PublishedSubject, locale: string): string {
  return disclosedTitle(subject, locale) ?? m.library_subject_unavailable();
}

function NextReadingMeeting({
  schedule,
  navigation,
  locale,
}: {
  schedule: ReadingScheduleEntry[];
  navigation: RealmPageNavigation;
  locale: string;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const next = schedule.filter((event) => event.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(next.date));
  return (
    <RealmPageLink
      navigation={navigation}
      to="about"
      meetingId={next.id}
      className="flex min-h-11 items-center gap-3 rounded-lg bg-muted/50 px-3 py-2 text-sm hover:bg-muted"
    >
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="flex flex-wrap items-baseline gap-x-3 font-medium">
          {m.bd_meeting_next()}
          <time dateTime={next.date}>{date}</time>
        </span>
        <span className="line-clamp-2 wrap-anywhere text-muted-foreground">
          {next.edition
            ? next.edition.label || m.realm_reading_schedule_edition()
            : m.realm_reading_schedule_edition_unavailable()}
          {next.reading && ` · ${next.reading}`}
        </span>
      </span>
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
    </RealmPageLink>
  );
}

function RealmReadingPreview({
  heading,
  application,
  realm,
  navigation,
}: {
  application: CommunityVisitApplication;
  realm: RealmHome;
  navigation: RealmPageNavigation;
  heading: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { locale } = application;
  function guard(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!navigation.current()) event.preventDefault();
  }
  return (
    <RealmReadingLinks navigation={navigation} headingRef={heading}>
      {realm.published.length ? (
        <ul className="grid min-w-0 gap-3 px-2 pt-2">
          {realm.published.slice(0, 2).map((subject) => {
            const title = subjectTitle(subject, locale);
            return (
              <li key={subject.id} className="flex min-w-0 items-center gap-3">
                <Cover
                  size="xs"
                  subject={{ id: subject.id, title, types: subject.types }}
                  cover={subject.cover}
                  src={application.coverSrc}
                  decorative
                />
                <div className="min-w-0">
                  <a
                    href={application.publicationHref(
                      { id: subject.id, label: title },
                      realm.id,
                      navigation.path,
                      locale,
                    )}
                    className="ui-touch-target inline-flex min-h-9 items-center rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={guard}
                    onAuxClick={guard}
                    onContextMenu={guard}
                  >
                    {title}
                  </a>
                  {subject.typeName ? <p className="text-xs text-muted-foreground">{subject.typeName}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </RealmReadingLinks>
  );
}

function Published({
  application,
  realm,
  control,
  editable,
  continuation,
  complete,
  refresh,
  search,
  focus,
  returnFor,
  current,
  onCommand,
}: {
  application: CommunityVisitApplication;
  returnFor: (id: string) => string | undefined;
  current: () => boolean;
  realm: RealmHome;
  control: ReturnType<typeof usePublicationControls>;
  editable: boolean;
  continuation: React.ReactNode;
  complete: boolean;
  refresh: () => Promise<void>;
  search?: EntityPickerSearch | undefined;
  focus: ReturnType<typeof useShelfContinuationFocus>;
  onCommand?: ((event: React.MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const locale = application.locale;
  const titled: { subject: PublishedSubject; cover: CoverSubject }[] = realm.published.map((subject) => ({
    subject,
    cover: { id: subject.id, title: subjectTitle(subject, locale), types: subject.types },
  }));
  const ratio = sharedRatio(titled.map((item) => item.cover));
  const shelf = (review: ((id: string) => void) | null) =>
    titled.length ? (
      <CoverGrid ratio={ratio} fixedDensity>
        {titled.map(({ subject, cover }) => (
          <div
            key={subject.id}
            id={`realm-publication-${subject.id}`}
            onClickCapture={(event) => {
              if (!current()) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onAuxClickCapture={(event) => {
              if (!current()) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onContextMenu={(event) => {
              if (!current()) event.preventDefault();
            }}
            ref={subject.id === focus.firstId ? focus.itemRef : undefined}
            role="group"
            tabIndex={-1}
            aria-label={subject.id === focus.firstId ? focus.regionLabel : undefined}
            className="h-full scroll-my-28 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <CoverCard
              href={application.publicationHref(
                { id: subject.id, label: cover.title },
                realm.id,
                returnFor(subject.id) ?? '',
                locale,
              )}
              cover={{ subject: cover, cover: subject.cover, src: application.coverSrc }}
              title={cover.title}
              secondary={subject.typeName}
              state={
                review && subject.publicationId ? (
                  <div className="flex justify-center">
                    <Button
                      className="ui-control-sm scroll-my-28"
                      variant="outline"
                      size="sm"
                      aria-label={m.realm_publication_review_item({ title: cover.title })}
                      onClick={() => review(subject.id)}
                    >
                      {m.realm_publication_review_button()}
                    </Button>
                  </div>
                ) : undefined
              }
            />
          </div>
        ))}
      </CoverGrid>
    ) : null;
  return (
    <RealmShelfSection
      node="publications"
      title={m.realm_published_heading()}
      focus={focus}
      continuation={continuation}
    >
      {editable ? (
        <PublicationControls control={control} refresh={refresh} search={search} onCommand={onCommand} shelf={shelf} />
      ) : (
        shelf(null)
      )}
      {(realm.unavailablePublished ?? 0) > 0 ? (
        <p className="text-muted-foreground">{m.realm_published_unavailable()}</p>
      ) : !titled.length && complete ? (
        <p className="text-muted-foreground">{m.realm_published_empty()}</p>
      ) : null}
    </RealmShelfSection>
  );
}

/** One reusable shelf region; its stories exercise the same controls used on Realm pages. */
export function RealmShelf(props: Parameters<typeof PublicationShelf>[0]) {
  return hasRealmCatalogue(props.realm) ? <PublicationShelf {...props} /> : null;
}

function PublicationShelf({
  application,
  realm,
  transport,
  frozen = false,
  search,
  returnTo,
  onReadingChange,
  onCompleted,
  shelfGeneration = 0,
}: {
  application: CommunityVisitApplication;
  returnTo?: string;
  onReadingChange?: (href: string) => void;
  onCompleted?: RealmCompleted<RealmPublicationCompletion>;
  realm: RealmHome;
  transport?: RealmShelfTransport;
  frozen?: boolean;
  search?: EntityPickerSearch | undefined;
  shelfGeneration?: number;
}) {
  const { state, csrfToken } = application.session;
  const lifetime = useRealmPageLifetime();
  const locale = application.locale;
  const { node, ...coordinate } = realmReadingSelection(returnTo);
  const selection: { node?: 'publications'; cursor?: string; focus?: string } =
    node === 'publications' ? { ...coordinate, node } : {};
  const returnAddress = returnTo?.split('#', 1)[0];
  const visit = `${realm.id}:${returnAddress ?? ''}:${selection.node ?? ''}:${selection.cursor ?? ''}`;
  const lease = useMemo(() => ({ active: true, connected: false }), [visit, lifetime, locale, frozen]);
  const latestLease = useRef(lease);
  if (latestLease.current !== lease) latestLease.current.active = false;
  latestLease.current = lease;
  useEffect(() => {
    lease.connected = true;
    return () => {
      lease.connected = false;
    };
  }, [lease]);
  const current = () => lease.active && lease.connected && (!lifetime || lifetime.current());
  const reading = useMemo(() => application.reading(realm.id, locale), [application.reading, realm.id, locale]);
  const publications = useShelfList(
    {
      items: realm.published,
      next: realm.publicationNext ?? null,
      unavailable: realm.unavailablePublished ?? 0,
      credentialMode: realm.credentialMode ?? 'anonymous',
    },
    transport?.publications ?? reading.transport.publications,
    lifetime,
    !transport?.publications && reading.requireReaderOrigin,
    shelfGeneration,
  );
  useVisibleRead(
    lease,
    !frozen &&
      !selection.cursor &&
      !isShelfRow(returnTo) &&
      !realm.published.length &&
      realm.publicationNext &&
      !publications.busy &&
      !publications.continuation
      ? 0
      : null,
    () => {
      if (current()) void publications.fill();
    },
  );
  const publicationFocus = useShelfContinuationFocus(publications, m.realm_published_heading());
  const returnFor = (id?: string) =>
    realmShelfReturn({
      href: returnTo ?? `/${locale}/realms/${encodeURIComponent(realm.id)}`,
      locale,
      node: 'publications',
      cursor: id ? publications.cursors.get(id) : undefined,
      ...(id ? { id } : {}),
    });
  const restore = useRef<{ visit: string; started: boolean; focused: boolean }>({
    visit,
    started: false,
    focused: false,
  });
  if (restore.current.visit !== visit) restore.current = { visit, started: false, focused: false };
  useEffect(() => {
    restore.current = { visit, started: false, focused: false };
  }, [shelfGeneration]);
  useEffect(() => {
    queueMicrotask(() => {
      if (!current() || frozen || restore.current.started) return;
      restore.current.started = true;
      if (selection.cursor) void publications.restore(selection.cursor);
    });
  }, [lease, shelfGeneration]);
  useEffect(() => {
    if (!selection.node) return;
    const cancel = () => {
      restore.current.focused = true;
    };
    document.addEventListener('pointerdown', cancel);
    document.addEventListener('focusin', cancel);
    return () => {
      document.removeEventListener('pointerdown', cancel);
      document.removeEventListener('focusin', cancel);
    };
  }, [lease]);
  useEffect(() => {
    queueMicrotask(() => {
      if (!selection.node || frozen || !current() || restore.current.focused) return;
      const shelf = publications;
      if (shelf.busy || (selection.cursor && !shelf.continuation)) return;
      if (shelf.continuation && !shelf.continuation.current()) return;
      restore.current.focused = true;
      // A returning reader must not take focus back from an intervening user action.
      if (document.activeElement !== document.body) return;
      const focus = publicationFocus;
      const selected = selection.focus ? document.getElementById(selection.focus) : null;
      (shelf.failure ? focus.recoveryRef.current : (selected ?? focus.boundaryRef.current))?.focus();
    });
  }, [lease, publications.busy, publications.continuation]);
  useEffect(() => {
    const receipt = publications.continuation;
    if (frozen || !current() || publications.failure || !receipt?.current()) return;
    const href = realmShelfReturn({
      href: returnTo ?? `/${locale}/realms/${realm.id}`,
      locale,
      node: 'publications',
      cursor: receipt.cursor,
    });
    if (href) onReadingChange?.(href);
  }, [publications.continuation]);
  const publicationRestoring =
    !frozen &&
    selection.node === 'publications' &&
    Boolean(selection.cursor) &&
    (!publications.continuation || publications.busy);
  const { control, captureCommandFocus } = useRealmPublicationCompletion({
    realm,
    application,
    transport,
    reading,
    publications,
    selection,
    current,
    frozen,
    publicationFocus,
    onCompleted,
  });
  return (
    <Published
      application={application}
      returnFor={returnFor}
      current={current}
      focus={publicationFocus}
      realm={{
        ...realm,
        published: publicationRestoring ? [] : publications.items,
        publicationNext: publications.next,
        unavailablePublished: publications.unavailable,
      }}
      control={control}
      onCommand={onCompleted ? captureCommandFocus : undefined}
      editable={!frozen && !publicationRestoring && state === 'signed-in' && Boolean(csrfToken)}
      complete={!publicationRestoring && !publications.next && !publications.failure}
      refresh={() => publications.load(true)}
      search={search}
      continuation={
        <ShelfContinuation
          {...publications}
          busy={publications.busy || publicationRestoring}
          label={m.realm_publications_more()}
          onContinue={publicationFocus.activate}
          recoveryRef={publicationFocus.recoveryRef}
        />
      }
    />
  );
}

/** A changed actor or container discards private controllers before the new viewer can render them. */
export function RealmPage(props: {
  application: CommunityVisitApplication;
  page: RealmPageData;
  realmTabs?: boolean;
  realmClaimAdapter?: RealmClaimAdapter;
  membershipCheck?: RealmMembershipCheck | null;
  onCheckMembership?: () => Promise<unknown>;
  pinRead?: ReturnType<typeof usePinRefresh>;
}) {
  const { application } = props;
  const { state, subject, csrfToken } = application.session;
  const locale = application.locale;
  const visit = props.realmTabs && props.page.realm ? realmVisit(application.href) : undefined;
  const sourceHref = visit?.path ?? application.href;
  const viewer = state === 'signed-in' && subject ? subject : null;
  const lifetime = useRealmPageLifetime();
  const retired = useRef(new WeakSet<RealmPageData>());
  const source = useRef({
    page: props.page,
    revision: 0,
    shelfGeneration: 0,
    state,
    subject,
    csrfToken,
    locale,
    route: sourceHref,
    operations: application.operationsIdentity,
    binding: nativeHomeBinding(props.page),
    identity: nativeHomeSourceIdentity(props.page),
  });
  if (source.current.page !== props.page) {
    const previous = source.current;
    retired.current.add(previous.page);
    const hostChanged =
      previous.state !== state ||
      previous.subject !== subject ||
      previous.csrfToken !== csrfToken ||
      previous.locale !== locale ||
      previous.route !== sourceHref ||
      previous.operations !== application.operationsIdentity;
    const nextIdentity = nativeHomeSourceIdentity(props.page);
    source.current = {
      page: props.page,
      revision: previous.revision + Number(!lifetime || hostChanged),
      shelfGeneration:
        previous.shelfGeneration +
        Number(!!lifetime && !hostChanged && previous.identity === nextIdentity && nextIdentity !== null),
      state,
      subject,
      csrfToken,
      locale,
      route: sourceHref,
      operations: application.operationsIdentity,
      binding: nativeHomeBinding(props.page),
      identity: nextIdentity,
    };
  }
  const native = props.page.realm?.nativeObservation;
  // Reuse the route lifetime's admission of the first browser session for an anonymous read.
  if (
    native?.viewer.state === 'anonymous' &&
    source.current.state === 'unknown' &&
    state !== 'unknown' &&
    lifetime?.admission.credentialMode === 'anonymous' &&
    lifetime.admission.sessionState === 'unknown' &&
    lifetime.admitted()
  )
    source.current = { ...source.current, state, subject, csrfToken };
  // A replacement credential/route cannot adopt the old native response, even with the same subject.
  if (
    (native || source.current.binding) &&
    (!sameNativeHomeBinding(source.current.binding, nativeHomeBinding(props.page)) ||
      source.current.state !== state ||
      source.current.subject !== subject ||
      source.current.csrfToken !== csrfToken ||
      source.current.locale !== locale ||
      source.current.route !== sourceHref ||
      source.current.operations !== application.operationsIdentity)
  )
    retired.current.add(props.page);
  const pageRoot = useRef<HTMLElement | null>(null);
  const currentReader = useSyncExternalStore(
    lifetime?.subscribe ?? subscribeWithoutLifetime,
    lifetime?.current ?? currentWithoutLifetime,
    lifetime?.current ?? currentWithoutLifetime,
  );
  useEffect(() => {
    if (currentReader && pageRoot.current) props.pinRead?.arrive(pageRoot.current);
  }, [currentReader, props.page, props.pinRead]);
  const membershipStatus = useRealmMembershipCheck({
    check: props.membershipCheck,
    scope: JSON.stringify([props.page.realm.id, source.current.revision, lifetime?.admission.sessionRevision]),
    currentReader,
    pageRoot,
  });

  if (
    (native || source.current.binding) &&
    (retired.current.has(props.page) || (lifetime && !lifetime.matchesPage(props.page)))
  )
    return null;
  // Keep the native membership controller mounted across an admitted same-route refresh; its own acknowledgement
  // still has to match the refreshed membership before the existing outer focus host accepts it. Preserve the
  // admission's reader, credential and target boundary while ignoring only the per-read identifier.
  const nativeShellLifetime = lifetime
    ? JSON.stringify([
        lifetime.admission.sessionRevision,
        lifetime.admission.sessionState,
        lifetime.admission.sessionSubject,
        lifetime.admission.sessionCredentialFingerprint,
        lifetime.admission.expectedReader,
        lifetime.admission.credentialMode,
        lifetime.admission.target,
        lifetime.admission.realmId,
        lifetime.admission.locale,
      ])
    : 'standalone';
  const shellRevision = native
    ? `native-home:${nativeShellLifetime}:${source.current.revision}`
    : `${lifetime?.scopeKey ?? 'standalone'}:${source.current.revision}`;
  const Departure = application.Departure;
  return (
    <Departure>
      <RealmHome
        key={`${props.page.realm.id}:${viewer ?? state}:${shellRevision}`}
        {...props}
        pageRoot={pageRoot}
        currentReader={currentReader}
        membershipStatus={membershipStatus}
        viewer={viewer}
        followSession={state === 'signed-in' && !viewer ? 'unavailable' : state}
        shelfGeneration={source.current.shelfGeneration}
        visit={visit}
      />
    </Departure>
  );
}

const subscribeWithoutLifetime = () => () => {};
const currentWithoutLifetime = () => true;

function RealmHome({
  pageRoot,
  currentReader,
  membershipStatus,
  application,
  page,
  realmClaimAdapter,
  onCheckMembership,
  pinRead,
  viewer,
  followSession,
  shelfGeneration,
  visit,
}: Parameters<typeof RealmPage>[0] & {
  pageRoot: React.RefObject<HTMLElement | null>;
  currentReader: boolean;
  membershipStatus: React.ReactNode;
  viewer: string | null;
  followSession: RealmFollowSession;
  shelfGeneration: number;
  visit: ReturnType<typeof realmVisit> | undefined;
}) {
  const publicRealm = page.realm.visibility === 'public';
  const managed =
    visit?.view === 'classification' && new URL(visit.sourceHref, 'https://rezics.invalid').searchParams.has('source');
  const privateFilters = useOperationAdmission(
    managed ? 'realm.discussion_classifications' : 'realm.discussion_subjects',
    undefined,
    !publicRealm,
  );
  const classification =
    publicRealm ||
    (currentReader && page.realm.credentialMode === 'session' && viewer !== null && privateFilters === 'available');
  const closedClassification = !classification && visit?.view === 'classification';
  const [privateRead, setPrivateRead] = useState<string>();
  const omitSelection =
    !publicRealm && visit?.view === 'classification' && (!classification || privateRead !== application.href);
  const { localizedHref, initialReturn, readingReturn, readingReturnRef, updateReadingReturn } = useRealmReadingReturn(
    page,
    omitSelection ? visit.path : (visit?.sourceHref ?? application.href),
    application.locale,
  );
  const readingHeading = useRef<HTMLHeadingElement>(null);
  const lifetime = useRealmPageLifetime();
  const catalogueRevision = useRef(0);
  const catalogueVersion = catalogueRevision.current;
  const [claim, setClaim] = useState<{
    realmId: string;
    read: RealmClaimRead;
    pageSource: RealmClaimSnapshot | null | undefined;
  } | null>(null);
  const realmId = page.realm?.id;
  const nativeObservation = page.realm?.nativeObservation;
  const locale = application.locale;
  const pageSource = page.realm?.continuity;
  const claimRead = claim?.realmId === realmId && claim?.pageSource === pageSource ? claim?.read : null;
  const onClaimRead = useCallback(
    (read: RealmClaimRead) => {
      catalogueRevision.current++;
      if (realmId) setClaim({ realmId, read, pageSource });
    },
    [realmId, pageSource],
  );
  const readable = claimRead?.kind !== 'denied' && claimRead?.kind !== 'closed';
  const frozen =
    nativeObservation?.viewer.state === 'orphaned' ||
    (claimRead
      ? claimRead.kind !== 'ready' || claimRead.snapshot.governanceReadOnly
      : page.realm?.continuity?.governanceReadOnly === true);
  const catalogueId = useId();
  const managementReader =
    viewer !== null && currentReader && (!lifetime || lifetime.admission.credentialMode === 'session');
  const nativeReader =
    managementReader &&
    !frozen &&
    readable &&
    page.realm.credentialMode === 'session' &&
    nativeObservation?.viewer.state === 'member';
  const {
    targets: reportTargets,
    banRealmId,
    discussionRealmId,
  } = useCommunityModerationAdvice({
    realmId: readable ? realmId : undefined,
    active: nativeReader,
    visit: lifetime?.scopeKey ?? visit?.sourceHref ?? application.href,
  });
  const orphaned =
    nativeObservation?.viewer.state === 'orphaned' ||
    (claimRead?.kind === 'ready'
      ? claimRead.snapshot.ownershipState === 'orphaned'
      : pageSource?.ownershipState === 'orphaned');
  const onRealmCompleted = useSupplyingShelfCompletion({
    page,
    lifetime,
    locale,
    initialReturn,
    readingReturnRef,
    pageRoot,
    realmRemoved: page.realm.presentation?.state === 'hidden',
    orphaned,
    frozen,
    readable,
  });
  const managementRestricted = frozen || orphaned || !readable;
  const nativeManageAdmitted = nativeObservation?.actions.manage === 'admitted' && !orphaned;
  const nativeBanAdmitted = banRealmId !== null && banRealmId === realmId && !managementRestricted;
  const presentationCurrent =
    readable &&
    (!claimRead ||
      (claimRead.kind === 'ready' && !!pageSource && sameRealmClaimSource(pageSource, claimRead.snapshot)));
  const showCommunity = presentationCurrent && page.realm && page.realm.presentation?.state !== 'hidden';
  const showViews = Boolean(visit && showCommunity);
  const currentView = showViews ? visit?.view : undefined;
  const hasCatalogue = hasRealmCatalogue(page.realm);
  const unconfiguredView = currentView !== undefined && isCatalogueView(currentView) && pageSource?.contextId === null;
  const pollAdmission = usePollDirectoryAdmission(showViews);
  const selection = page.realm?.nativeSource?.realm;
  const apps =
    showCommunity && currentReader && !frozen && !orphaned && selection?.appIds?.length ? (
      <RealmApps
        key={JSON.stringify([lifetime?.scopeKey, page.realm.id, selection.headRevisionId, selection.appIds])}
        appIds={selection.appIds}
      />
    ) : null;
  const readingSchedule = showCommunity && managementReader ? page.realm?.readingSchedule : undefined;
  const verification = page.reportVerification?.sitekey ? page.reportVerification : null;
  const sourceIsCurrent = lifetime ? () => lifetime.current() : undefined;
  const waitingForReader =
    application.session.state === 'unknown' || (viewer !== null && lifetime?.admission.credentialMode === 'anonymous');
  const checkInEntry: MenuEntry | null =
    managementReader &&
    !orphaned &&
    showCommunity &&
    (!visit || currentView === 'home') &&
    nativeObservation?.viewer.state === 'member' &&
    nativeObservation.viewer.membership === 'member'
      ? {
          type: 'link',
          label: m.checkin_title(),
          icon: <CalendarCheckIcon />,
          href: `/${locale}/check-in?${new URLSearchParams({ realm: page.realm.id })}`,
        }
      : null;
  const address = lifetime?.admission.target.kind === 'address' ? (page.realm.address ?? null) : null;
  const actionHref = `/${locale}${realmHomePath(page.realm.id, address)}`;
  const homeActions = (followEntries: MenuEntry[]) => {
    const entries = [...followEntries, checkInEntry].filter((entry) => entry !== null);
    return (
      <ResourceMoreActions
        target={{ kind: 'realm', id: page.realm.id }}
        verification={verification ?? undefined}
        canonicalHref={actionHref}
        contentTitle={page.realm.title}
        waitingForReader={waitingForReader}
        extraEntries={entries}
        {...(sourceIsCurrent ? { sourceIsCurrent } : {})}
      />
    );
  };
  const { Follow: FollowTargetControl } = application;
  const coverSrc = application.coverSrc;
  const participationReturn = showViews
    ? localizedRealmHref(omitSelection ? visit.path : application.href, locale)
    : readingReturn;
  // Membership refresh resets the shelf while keeping the completion and focus owners mounted.
  const shelfVisit = useMemo(() => Symbol(), [page, lifetime, currentView, initialReturn, shelfGeneration]);
  const [suppliedBy, setSuppliedBy] = useState<symbol>();
  const onShelfReadingChange = useCallback(
    (href: string) => {
      updateReadingReturn(href);
      setSuppliedBy(shelfVisit);
    },
    [shelfVisit, updateReadingReturn],
  );
  const returnShelf = realmReadingSelection(readingReturn).node;
  const returnToShelf =
    suppliedBy === shelfVisit &&
    ((currentView === 'publications' && returnShelf === 'publications') ||
      (currentView === 'categories' && returnShelf !== undefined && returnShelf !== 'publications'));
  const discussionControls = useMemo(
    () => ({
      key: JSON.stringify([lifetime?.scopeKey, localizedHref, shelfGeneration]),
      isCurrent: () => !lifetime || (lifetime.current() && lifetime.matchesPage(page)),
    }),
    [lifetime, localizedHref, page, shelfGeneration],
  );
  const navigation =
    showViews && visit
      ? {
          view: visit.view,
          classification,
          hasCatalogue,
          path: localizedRealmHref(visit.path, locale),
          polls: currentReader && pollAdmission === 'available',
          current: discussionControls.isCurrent,
        }
      : null;
  const management =
    showCommunity && nativeReader && !managementRestricted ? (
      <RealmManagementEntry
        realm={page.realm}
        locale={locale}
        showSettings={unconfiguredView}
        href={readingReturn !== initialReturn && returnToShelf ? readingReturn : participationReturn}
        permissions={{
          manage: nativeManageAdmitted,
          reports: reportTargets.some((target) => target.kind === 'realm' && target.id === realmId),
          bans: nativeBanAdmitted,
          discussions: discussionRealmId === realmId,
        }}
      />
    ) : null;
  const discussion =
    showViews &&
    currentReader &&
    !waitingForReader &&
    !frozen &&
    !orphaned &&
    nativeObservation &&
    (nativeReader || (followSession === 'signed-out' && page.realm.credentialMode === 'anonymous'))
      ? realmDiscussionAccess(nativeObservation, discussionControls.isCurrent, followSession)
      : null;
  const participation = showCommunity ? (
    <RealmHomeActions
      targetId={page.realm.id}
      panelTarget={page.realm.title}
      Follow={FollowTargetControl}
      returnTo={participationReturn}
      locale={locale}
      session={followSession}
      atlasHome={nativeReader && !orphaned && (!visit || currentView === 'home') ? nativeObservation : null}
      moreActions={homeActions}
      discussion={discussion}
      discussionWatch={
        showCommunity && page.realm && nativeObservation ? (
          <RealmDiscussionWatch
            placeId={page.realm.id}
            returnTo={participationReturn}
            session={application.session}
            authority={discussionControls}
          />
        ) : null
      }
      membership={
        membershipStatus ??
        (page.realm && (nativeObservation ? true : readable && !frozen) ? (
          <RealmMembership
            realm={page.realm}
            returnTo={participationReturn}
            guide={
              navigation && nativeReader && viewer && !managementRestricted
                ? { realm: page.realm, navigation, reader: viewer, locale }
                : undefined
            }
            onCompleted={onRealmCompleted}
            onCheckMembership={publicRealm || !visit || currentView === 'home' ? onCheckMembership : undefined}
            admissionReader={
              !managementRestricted && (nativeObservation ? nativeReader : managementReader) ? viewer : null
            }
            sourceIdentity={nativeHomeSourceIdentity(page)}
            compact
            {...(nativeObservation ? { nativeObservation } : {})}
          />
        ) : null)
      }
    />
  ) : null;
  return (
    <article
      ref={pageRoot}
      className="mx-auto w-full min-w-0 max-w-6xl space-y-4 text-foreground [overflow-wrap:anywhere]"
    >
      {showCommunity && navigation?.view === 'home' && currentReader && !frozen && !orphaned ? (
        <DiscussionReturn kind="realm" id={page.realm.id} current={navigation.current} />
      ) : null}
      <div data-slot="community-home-identity" className="min-w-0 space-y-6">
        {showCommunity ? (
          <RealmHomeHeader
            realm={page.realm}
            presence={
              viewer && currentReader && readable && !frozen && !orphaned ? (
                <RealmPresence realmId={page.realm.id} />
              ) : null
            }
            participation={participation}
            management={management}
            showDetails={!showViews}
            showRules={false}
            current={currentView === 'home'}
            renderName={
              navigation && navigation.view !== 'home'
                ? (name) => (
                    <RealmPageLink
                      navigation={navigation}
                      to="home"
                      className="inline-flex max-w-full items-center gap-2"
                    >
                      <ArrowLeftIcon aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
                      <span className="line-clamp-2 min-w-0 wrap-anywhere">{name}</span>
                    </RealmPageLink>
                  )
                : undefined
            }
            about={
              navigation ? (
                <>
                  <RealmPageLink
                    navigation={navigation}
                    to="about"
                    className="ui-touch-target inline-flex min-h-9 items-center text-sm font-medium"
                  >
                    {m.realm_view_about()}
                  </RealmPageLink>
                  {currentView === 'home' &&
                  page.realm.presentation?.state === 'available' &&
                  page.realm.presentation.value.rules.state === 'available' ? (
                    <RealmPageLink
                      navigation={navigation}
                      to="about"
                      rules
                      className="ui-control-sm text-sm font-medium"
                    >
                      {m.board_community_rules()}
                    </RealmPageLink>
                  ) : null}
                  {currentView === 'home' && hasCatalogue ? (
                    <Button
                      type="button"
                      variant="link"
                      className="ui-control-sm px-0 @min-[40rem]/realm:hidden"
                      onClick={() => {
                        if (navigation.current()) readingHeading.current?.focus();
                      }}
                    >
                      {m.rw_realm_public_reading()}
                    </Button>
                  ) : null}
                </>
              ) : null
            }
          />
        ) : null}
        {page.realm && (!nativeObservation || nativeObservation.actions.claim === 'admitted') ? (
          <RealmClaimPanel
            realmId={page.realm.id}
            initial={page.realm.continuity ?? null}
            returnTo={readingReturn}
            onRead={onClaimRead}
            {...(realmClaimAdapter ? { adapter: realmClaimAdapter } : {})}
          />
        ) : null}
        {!showCommunity && membershipStatus}
        {showCommunity && !showViews ? <RealmHomeDetails realm={page.realm} /> : null}
        {orphaned && !(claimRead?.kind === 'ready' && claimRead.snapshot.ownershipState === 'orphaned') ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.container_lifecycle_orphaned()}
          </p>
        ) : null}
        {navigation?.view === 'home' && page.realm.credentialMode === 'session' && readingSchedule?.length ? (
          <NextReadingMeeting schedule={readingSchedule} navigation={navigation} locale={locale} />
        ) : null}
        {!visit ? apps : null}
        {!showViews && readingSchedule !== undefined ? (
          <ReadingScheduleView schedule={readingSchedule} locale={locale} currentHref={localizedHref} />
        ) : null}
        {!visit && hasCatalogue && readable ? (
          <CommunitySectionNavigation
            catalogueId={catalogueId}
            pageRoot={pageRoot}
            current={() => !lifetime || lifetime.current()}
          />
        ) : null}
      </div>
      {navigation && navigation.view !== 'home' ? <RealmViewNavigation navigation={navigation} /> : null}
      <div data-slot="community-public-discovery" className="min-w-0 space-y-6">
        {unconfiguredView || (showViews && closedClassification) ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-4">
            <p role="status">
              {closedClassification
                ? privateFilters === 'unknown'
                  ? m.rw_realm_checking()
                  : m.rcm_denied()
                : m.realm_catalogue_not_configured()}
            </p>
            {navigation && (
              <RealmPageLink
                navigation={navigation}
                to="home"
                className="ui-touch-target inline-flex min-h-11 items-center font-medium underline"
              >
                {m.realm_board_recent()}
              </RealmPageLink>
            )}
          </div>
        ) : null}
        {hasCatalogue && currentView !== 'classification' ? (
          <RealmCatalogueCurrent
            page={page}
            headingId={catalogueId}
            available={Boolean(!orphaned && presentationCurrent)}
            sourceRevision={catalogueVersion}
            isCurrentSource={() => catalogueRevision.current === catalogueVersion}
            visible={!visit || currentView === 'catalogue'}
          />
        ) : null}
        {navigation?.view === 'home' ? (
          <CommunityFeedLayout>
            <RealmDiscussionFeed
              realm={page.realm}
              locale={locale}
              path={`/${locale}${realmHomePath(page.realm.id)}`}
              discovery={<RealmViewNavigation navigation={navigation} />}
              origin={{
                ...discussionControls,
                reader: managementReader && page.realm.credentialMode === 'session' ? viewer : null,
                signedIn: application.session.state === 'signed-in',
                publicRealm,
              }}
              {...(verification ? { verification } : {})}
              {...(pinRead ? { onPinsChanged: () => pinRead.refresh(pageRoot.current) } : {})}
            />
            <FeedInformationSidebar label={m.realm_view_about()}>
              {!publicRealm &&
              nativeReader &&
              !waitingForReader &&
              !orphaned &&
              nativeObservation?.actions.participate === 'admitted' ? (
                <FicRealmLink realmId={page.realm.id} />
              ) : null}
              {hasCatalogue ? (
                <RealmReadingPreview
                  heading={readingHeading}
                  application={application}
                  realm={page.realm}
                  navigation={navigation}
                />
              ) : null}
              {apps}
            </FeedInformationSidebar>
          </CommunityFeedLayout>
        ) : null}
        {page.realm && showViews && currentView === 'about' ? (
          <section className="max-w-2xl space-y-4" aria-labelledby="realm-about-heading">
            <h2 id="realm-about-heading" className="text-2xl font-semibold">
              {m.realm_view_about()}
            </h2>
            <RealmHomeDetails realm={page.realm} about />
            {apps}
            {readingSchedule !== undefined ? (
              <ReadingScheduleView
                schedule={readingSchedule}
                locale={locale}
                currentHref={localizedHref}
                manage={nativeReader && nativeManageAdmitted && !managementRestricted}
                polls={navigation?.polls === true}
                discussion={
                  nativeReader &&
                  !waitingForReader &&
                  !orphaned &&
                  nativeObservation?.actions.participate === 'admitted'
                    ? { realmId: page.realm.id, current: discussionControls.isCurrent }
                    : null
                }
              />
            ) : null}
          </section>
        ) : null}
        {classification && showViews && currentView === 'classification' ? (
          <RealmClassification
            realm={page.realm}
            discussion={discussion}
            coverSrc={coverSrc}
            onPrivateRead={setPrivateRead}
          />
        ) : null}
        {page.realm && showViews && currentView === 'polls' ? (
          <RealmCommunityPolls
            realmId={page.realm.id}
            admission={currentReader ? pollAdmission : 'denied'}
            current={() => !lifetime || lifetime.current()}
          />
        ) : null}
        {hasCatalogue && showViews && currentView === 'categories' && !frozen ? (
          <RealmCategories
            key={`${page.realm.id}:${shelfGeneration}:${initialReturn}`}
            application={application}
            realm={page.realm}
            returnTo={initialReturn}
            onReadingChange={onShelfReadingChange}
          />
        ) : null}
        {readable && (!visit || currentView === 'publications') ? (
          <RealmShelf
            realm={page.realm}
            frozen={frozen}
            returnTo={initialReturn}
            onReadingChange={onShelfReadingChange}
            onCompleted={onRealmCompleted}
            shelfGeneration={shelfGeneration}
            application={application}
          />
        ) : null}
      </div>
      {showCommunity && (!visit || currentView === 'about') ? <RealmImageSources realm={page.realm} /> : null}
    </article>
  );
}
