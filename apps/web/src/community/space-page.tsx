import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { sharedRatio, type CoverSubject } from '@rezics/ui/cover';
import { CoverCard, CoverRow } from '@rezics/ui/cover-card';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { EllipsisIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { RealmMembership } from './realm-membership';
import { SpaceFollowSection, type SpaceFollowSession } from './space-follow-section';
import { RealmCommunityBoards } from './realm-community/boards';
import { RealmCharacters } from './realm-community/characters';
import { RealmDiscussionFeed } from './realm-community/feed';
import { RealmDiscussionSlowMode, RealmDiscussionWatch } from './realm-community/publication-controls';
import { CommunityFeedLayout } from '../features/feed/community-feed-layout';
import { RealmCommunityTags } from './realm-community/tags';
import { RealmCommunityPolls } from './realm-community/polls';
import { usePollDirectoryAdmission } from './realm-community/polls-admission';
import { RealmViewNavigation } from './realm-community/view-navigation';
import { realmVisit, realmViewHref } from './realm-community/views';
import { CommunitySectionNavigation } from './realm-community/navigation';
import { RealmShelfSection } from './realm-community/shelf-section';
import { RealmBansPanel } from './realm-bans-panel';
import { RealmMembersEntry } from './members/entry';
import type { PublishedSubject, RealmHome, SpacePageData } from './space';
import { SpaceSetupEntry, useSpaceSetupRead } from './space-setup-page';
import { useShelfList } from './space-queries';
import {
  nativeHomeBinding,
  nativeHomeSourceIdentity,
  sameNativeHomeBinding,
  useSpacePageLifetime,
} from './space-page-lifetime';
import {
  PublicationControls,
  ShelfContinuation,
  useShelfContinuationFocus,
  usePublicationControls,
} from './publication-controls-view';
import { ContainerLifecyclePanel } from './container-lifecycle-controls';
import type { ContainerLifecycleAdapter } from './container-lifecycle';
import { RealmAppearancePanel } from './realm-presentation-panel';
import { RealmClaimPanel } from './realm-claim-panel';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import {
  sameRealmClaimSource,
  type RealmClaimAdapter,
  type RealmClaimRead,
  type RealmClaimSnapshot,
} from './realm-claim';
import { RealmHomeDetails, RealmHomeHeader } from './realm-home-header';
import { ReadingScheduleEditor, ReadingScheduleView } from './reading-schedule-view';
import { RealmCatalogueCurrent } from './realm-catalogue-current';
import { Button } from '@rezics/ui/shadcn/button';
import { CommunityManagementContext, type CommunityManagementOperation } from './community-management';
import { CommunityQueueLinks, useCommunityModerationAdvice } from '../moderation/community/entry';
import { realmReadingSelection, realmShelfReturn } from './realm-reading-return';
import type { RealmCompleted, RealmPublicationCompletion } from './realm-community/completion';
import type { CommunityVisitApplication, RealmShelfTransport } from './contract/visit';
import { useRealmPublicationCompletion } from './application/publication-completion';
import { localizedSpaceHref, useSpaceReadingReturn, useSupplyingShelfCompletion } from './space-reading';
import { PostActions } from '../report/content-actions';

export type { RealmShelfTransport } from './contract/visit';

export type { RealmPublicationCompletion } from './realm-community/completion';

function subjectTitle(subject: PublishedSubject, locale: string): string {
  return (
    subject.labels[locale] ??
    subject.label ??
    subject.labels.en ??
    Object.values(subject.labels)[0] ??
    m.library_subject_unavailable()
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
  return (
    <RealmShelfSection
      node="publications"
      title={m.realm_published_heading()}
      focus={focus}
      continuation={continuation}
    >
      <div className="max-w-prose space-y-1 text-sm leading-relaxed text-muted-foreground">
        <p>{m.realm_publication_open_view()}</p>
        <p>{m.realm_catalogue_publications_context()}</p>
      </div>
      {editable ? (
        <PublicationControls control={control} refresh={refresh} search={search} onCommand={onCommand} />
      ) : null}
      {titled.length ? (
        <CoverRow ratio={ratio} label={`${m.realm_published_heading()} (${titled.length})`}>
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
              className="h-full focus-visible:outline-2 focus-visible:outline-ring"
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
                menuLabel={m.realm_publication_actions({ title: cover.title })}
                {...(editable
                  ? {
                      menuEntries: [
                        {
                          type: 'item' as const,
                          label: m.realm_publication_withdraw(),
                          disabled: control.locked || !subject.publicationId,
                          onSelect: () => void control.choose({ ...subject, title: cover.title }, 'withdraw'),
                        },
                        {
                          type: 'destructive' as const,
                          label: m.realm_publication_reject(),
                          disabled: control.locked || !subject.publicationId,
                          onSelect: () => void control.choose({ ...subject, title: cover.title }, 'reject'),
                        },
                      ],
                    }
                  : {})}
              />
            </div>
          ))}
        </CoverRow>
      ) : null}
      {(realm.unavailablePublished ?? 0) > 0 ? (
        <p className="text-muted-foreground">{m.realm_published_unavailable()}</p>
      ) : !titled.length && complete ? (
        <p className="text-muted-foreground">{m.realm_published_empty()}</p>
      ) : null}
    </RealmShelfSection>
  );
}

/** One reusable shelf region; its stories exercise the same controls used on Space and Realm pages. */
export function RealmShelf({
  application,
  realm,
  transport,
  frozen = false,
  search,
  returnTo,
  onReadingChange,
  onCompleted,
  shelfGeneration = 0,
  shown,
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
  shown?: 'boards' | 'publications';
}) {
  const { state, subject, csrfToken } = application.session;
  const lifetime = useSpacePageLifetime();
  const locale = application.locale;
  const { node, ...coordinate } = realmReadingSelection(returnTo);
  const selection: { node?: 'boards' | 'publications'; cursor?: string; focus?: string } =
    node === 'publications' || (node === 'boards' && shown !== 'publications') ? { ...coordinate, node } : {};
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
  const boards = useShelfList(
    {
      items: realm.boards.filter((board) => !board.defaultDiscussion),
      next: realm.boardNext ?? null,
      unavailable: realm.unavailableBoards ?? 0,
      credentialMode: realm.credentialMode ?? 'anonymous',
    },
    transport?.boards ?? reading.transport.boards,
    lifetime,
    !transport?.boards && reading.requireReaderOrigin,
    shelfGeneration,
  );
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
  const boardFocus = useShelfContinuationFocus(boards, m.realm_boards_heading());
  const publicationFocus = useShelfContinuationFocus(publications, m.realm_published_heading());
  const returnFor = (node: 'boards' | 'publications', id?: string) =>
    realmShelfReturn({
      href: returnTo ?? `/${locale}/realms/${encodeURIComponent(realm.id)}`,
      locale,
      node,
      cursor: id ? (node === 'boards' ? boards.cursors : publications.cursors).get(id) : undefined,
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
      if (selection.cursor) void (selection.node === 'boards' ? boards : publications).restore(selection.cursor);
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
      const shelf = selection.node === 'boards' ? boards : publications;
      if (shelf.busy || (selection.cursor && !shelf.continuation)) return;
      if (shelf.continuation && !shelf.continuation.current()) return;
      restore.current.focused = true;
      // A returning reader must not take focus back from an intervening user action.
      if (document.activeElement !== document.body) return;
      const focus = selection.node === 'boards' ? boardFocus : publicationFocus;
      const selected = selection.focus ? document.getElementById(selection.focus) : null;
      (shelf.failure ? focus.recoveryRef.current : (selected ?? focus.boundaryRef.current))?.focus();
    });
  }, [lease, boards.busy, boards.continuation, publications.busy, publications.continuation]);
  useEffect(() => {
    const receipt = boards.continuation;
    if (frozen || !current() || boards.failure || !receipt?.current()) return;
    const href = realmShelfReturn({
      href: returnTo ?? `/${locale}/realms/${realm.id}`,
      locale,
      node: 'boards',
      cursor: receipt.cursor,
    });
    if (href) onReadingChange?.(href);
  }, [boards.continuation]);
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
  const boardRestoring =
    !frozen && selection.node === 'boards' && Boolean(selection.cursor) && (!boards.continuation || boards.busy);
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
    <>
      {shown !== 'publications' ? (
        <RealmCommunityBoards
          returnFor={(id) => returnFor('boards', id)}
          canonicalLinkFor={(board) =>
            !!realm.nativeObservation &&
            realm.visibility === 'public' &&
            board.visibility === 'published' &&
            !selection.node &&
            boards.cursors.get(board.id) === null
          }
          current={current}
          origin={{
            key: JSON.stringify([lifetime?.scopeKey, visit, shelfGeneration]),
            reader: boards.credentialMode === 'session' && state === 'signed-in' ? subject || null : null,
            isCurrent: current,
            signedIn: state === 'signed-in',
            publicRealm: realm.visibility === 'public',
          }}
          directory={shown === 'boards'}
          focus={boardFocus}
          boards={boardRestoring ? [] : boards.items}
          unavailable={boards.unavailable}
          complete={!boardRestoring && !boards.next && !boards.failure}
          continuation={
            <ShelfContinuation
              {...boards}
              busy={boards.busy || boardRestoring}
              label={m.realm_boards_more()}
              onContinue={boardFocus.activate}
              recoveryRef={boardFocus.recoveryRef}
            />
          }
        />
      ) : null}
      {shown !== 'boards' ? (
        <Published
          application={application}
          returnFor={(id) => returnFor('publications', id)}
          current={current}
          focus={publicationFocus}
          realm={{
            ...realm,
            published: publicationRestoring ? [] : publications.items,
            publicationNext: publications.next,
            unavailablePublished: publications.unavailable,
          }}
          control={control}
          onCommand={captureCommandFocus}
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
      ) : null}
    </>
  );
}

/** A changed actor or container discards private controllers before the new viewer can render them. */
export function SpacePage(props: {
  application: CommunityVisitApplication;
  page: SpacePageData;
  realmTabs?: boolean;
  realmManagement?: ReactNode;
  realmAppearance?: ReactNode;
  lifecycleAdapter?: ContainerLifecycleAdapter;
  realmClaimAdapter?: RealmClaimAdapter;
  onDiscussionPinsChanged?: () => void;
}) {
  const { application } = props;
  const { state, subject, csrfToken } = application.session;
  const locale = application.locale;
  const visit = props.realmTabs && props.page.realm ? realmVisit(application.href) : undefined;
  const sourceHref = visit?.path ?? application.href;
  const viewer = state === 'signed-in' && subject ? subject : null;
  const lifetime = useSpacePageLifetime();
  const retired = useRef(new WeakSet<SpacePageData>());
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
      <SpaceHome
        key={`${props.page.space.id}:${props.page.realm?.id ?? ''}:${viewer ?? state}:${shellRevision}`}
        {...props}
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

function SpaceHome({
  application,
  page,
  realmManagement,
  realmAppearance,
  lifecycleAdapter,
  realmClaimAdapter,
  onDiscussionPinsChanged,
  viewer,
  followSession,
  shelfGeneration,
  visit,
}: Parameters<typeof SpacePage>[0] & {
  viewer: string | null;
  followSession: SpaceFollowSession;
  shelfGeneration: number;
  visit: ReturnType<typeof realmVisit> | undefined;
}) {
  const { localizedHref, initialReturn, readingReturn, readingReturnRef, updateReadingReturn, setReadingReturn } =
    useSpaceReadingReturn(page, visit?.sourceHref ?? application.href, application.locale);
  const navigate = useNavigate();
  const pageRoot = useRef<HTMLElement | null>(null);
  const lifetime = useSpacePageLifetime();
  const catalogueRevision = useRef(0);
  const catalogueVersion = catalogueRevision.current;
  const [spaceRestriction, restrictSpace] = useState<{ id: string; state: 'removed' | 'orphaned' } | null>(null);
  const [realmRestriction, restrictRealm] = useState<{ id: string; state: 'removed' | 'orphaned' } | null>(null);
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
      if (read.kind === 'ready' && read.snapshot.ownershipState === 'owned') {
        restrictRealm((previous) => (previous?.state === 'orphaned' && previous.id === realmId ? null : previous));
      }
    },
    [realmId, pageSource],
  );
  const onRealmRestriction = useCallback(
    (state: 'removed' | 'orphaned') => {
      catalogueRevision.current++;
      if (!realmId) return;
      updateReadingReturn(`/${application.locale}/realms/${realmId}`);
      restrictRealm((previous) =>
        previous?.id === realmId && previous.state === state ? previous : { id: realmId, state },
      );
    },
    [realmId, updateReadingReturn],
  );
  const spaceRemoved = spaceRestriction?.id === page.space.id && spaceRestriction.state === 'removed';
  const realmRestricted = realmRestriction?.id === page.realm?.id ? realmRestriction?.state : null;
  const realmRemoved = spaceRemoved || realmRestricted === 'removed';
  const readable = claimRead?.kind !== 'denied' && claimRead?.kind !== 'closed';
  const frozen =
    nativeObservation?.viewer.state === 'orphaned' ||
    realmRestricted === 'orphaned' ||
    (claimRead
      ? claimRead.kind !== 'ready' || claimRead.snapshot.governanceReadOnly
      : page.realm?.continuity?.governanceReadOnly === true);
  const [managementExpanded, setEntered] = useState(false);
  const entered = visit ? visit.view === 'settings' : managementExpanded;
  const managementId = useId();
  const managementHeadingId = `${managementId}-heading`;
  const catalogueId = `${managementId}-catalogue`;
  const managementTrigger = useRef<HTMLButtonElement>(null);
  const managementHeading = useRef<HTMLHeadingElement>(null);
  const closeManagement = () => {
    if (visit) {
      void navigate({ href: realmViewHref(visit.path, 'home'), resetScroll: false });
      return;
    }
    setEntered(false);
    managementTrigger.current?.focus();
  };
  const [admissions, setAdmissions] = useState<Partial<Record<CommunityManagementOperation, boolean>>>({});
  const report = useCallback((operation: CommunityManagementOperation, admitted: boolean) => {
    setAdmissions((previous) => (previous[operation] === admitted ? previous : { ...previous, [operation]: admitted }));
  }, []);
  const management = useMemo(() => ({ entered, report }), [entered, report]);
  const currentReader = useSyncExternalStore(
    lifetime?.subscribe ?? subscribeWithoutLifetime,
    lifetime?.current ?? currentWithoutLifetime,
    lifetime?.current ?? currentWithoutLifetime,
  );
  const managementReader =
    viewer !== null && currentReader && (!lifetime || lifetime.admission.credentialMode === 'session');
  const { targets: reportTargets, banRealmId } = useCommunityModerationAdvice({
    spaceId: spaceRemoved ? undefined : page.space.id,
    realmId: realmRemoved || !readable ? undefined : realmId,
    active: managementReader,
    visit: visit?.sourceHref ?? application.href,
  });
  const orphaned =
    nativeObservation?.viewer.state === 'orphaned' ||
    realmRestricted === 'orphaned' ||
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
    realmRemoved,
    orphaned,
    frozen,
    readable,
  });
  const managementRestricted = realmRemoved || orphaned || !readable;
  const nativeManageAdmitted = nativeObservation?.actions.manage === 'admitted' && !orphaned;
  const nativeBanAdmitted = banRealmId !== null && banRealmId === realmId && !managementRestricted;
  const showRealmSettings = !nativeObservation || (entered && nativeManageAdmitted);
  const showRealmBans =
    !nativeObservation ||
    (entered && managementReader && !managementRestricted && (nativeBanAdmitted || nativeManageAdmitted));
  // Native home already decides management admission; setup details belong to the opened workspace.
  const setup = useSpaceSetupRead(
    page.space.id,
    !nativeObservation || (entered && nativeManageAdmitted && !managementRestricted),
  );
  const setupAdmitted =
    !managementRestricted && setup?.kind === 'ready' && Object.values(setup.permitted).some(Boolean);
  const admitted =
    managementReader &&
    (reportTargets.length > 0 ||
      (nativeObservation
        ? nativeManageAdmitted || nativeBanAdmitted
        : setupAdmitted ||
          admissions['space-lifecycle'] ||
          (!orphaned && admissions['realm-lifecycle']) ||
          (!managementRestricted && (admissions.appearance || admissions.bans))));
  const settingsOpen = entered && (!visit || Boolean(admitted));
  useEffect(() => {
    if (settingsOpen && admitted) managementHeading.current?.focus();
  }, [settingsOpen, admitted]);
  const presentationCurrent =
    !realmRemoved &&
    readable &&
    (realmRestricted !== 'orphaned' || pageSource?.governanceReadOnly === true) &&
    (!claimRead ||
      (claimRead.kind === 'ready' && !!pageSource && sameRealmClaimSource(pageSource, claimRead.snapshot)));
  const showCommunity = presentationCurrent && page.realm && page.realm.presentation?.state !== 'hidden';
  const showViews = Boolean(visit && showCommunity);
  const currentView = showViews ? visit?.view : undefined;
  const pollAdmission = usePollDirectoryAdmission(showViews);
  const readingSchedule = showCommunity && managementReader ? page.realm?.readingSchedule : undefined;
  const scheduleHead = page.realm?.nativeSource?.realm.headRevisionId;
  const verification = page.reportVerification?.sitekey ? page.reportVerification : null;
  const sourceIsCurrent = lifetime ? () => lifetime.current() : undefined;
  const waitingForReader =
    application.session.state === 'unknown' || (viewer !== null && lifetime?.admission.credentialMode === 'anonymous');
  const checkInEntry: MenuEntry | null =
    lifetime?.admission.target.kind === 'space' &&
    managementReader &&
    !orphaned &&
    showCommunity &&
    (!visit || currentView === 'home') &&
    nativeObservation?.viewer.state === 'member' &&
    nativeObservation.viewer.membership === 'member'
      ? {
          type: 'link',
          label: m.checkin_title(),
          href: `/${locale}/check-in?${new URLSearchParams({ space: page.space.id })}`,
        }
      : null;
  const spaceActions =
    verification && !spaceRemoved ? (
      <PostActions
        target={{ kind: 'space', id: page.space.id }}
        verification={verification}
        labels={{ moreActions: m.report_space_actions(), report: m.report_space_title() }}
        waitingForReader={waitingForReader}
        {...(checkInEntry ? { extraEntries: [checkInEntry] } : {})}
        {...(sourceIsCurrent ? { sourceIsCurrent } : {})}
      />
    ) : checkInEntry ? (
      <Menu
        title={m.report_space_actions()}
        entries={[checkInEntry]}
        closeOnNavigation
        trigger={
          <Button type="button" size="icon-sm" variant="ghost" aria-label={m.report_space_actions()}>
            <EllipsisIcon aria-hidden="true" />
          </Button>
        }
      />
    ) : null;
  const realmReport =
    verification && showCommunity && page.realm ? (
      <PostActions
        target={{ kind: 'realm', id: page.realm.id }}
        verification={verification}
        canonicalHref={`/${locale}/realms/${encodeURIComponent(page.realm.id)}`}
        labels={{ moreActions: m.report_realm_actions(), report: m.report_realm_title() }}
        waitingForReader={waitingForReader}
        {...(sourceIsCurrent ? { sourceIsCurrent } : {})}
      />
    ) : null;
  const { Follow: FollowTargetControl, ResourceAccess: ResourceAccessLink, Heading: PageHeading } = application;
  const coverSrc = application.coverSrc;
  const participationReturn = showViews ? localizedSpaceHref(application.href, locale) : readingReturn;
  const participation = !spaceRemoved ? (
    <div className="flex min-w-0 flex-col items-stretch gap-5 sm:flex-row sm:flex-wrap sm:items-start">
      <SpaceFollowSection
        targetId={page.space.id}
        Follow={FollowTargetControl}
        returnTo={participationReturn}
        locale={locale}
        session={followSession}
        showsRealm={Boolean(showCommunity)}
      />
      {page.realm && !realmRemoved && (nativeObservation ? true : readable && !frozen) ? (
        <RealmMembership
          realm={page.realm}
          spaceId={page.space.id}
          returnTo={participationReturn}
          onCompleted={onRealmCompleted}
          sourceIdentity={nativeHomeSourceIdentity(page)}
          {...(nativeObservation ? { nativeObservation } : {})}
        />
      ) : null}
    </div>
  ) : null;
  const banner = page.space.banner;
  const bannerVariant = banner?.variants.find((variant) => variant.format === 'webp') ?? banner?.variants.at(-1);
  const previewSrc =
    banner && 'previewSrc' in banner && typeof banner.previewSrc === 'string' ? banner.previewSrc : null;
  const bannerSrc =
    previewSrc ??
    (banner && bannerVariant ? coverSrc(banner.media, bannerVariant.format, bannerVariant.width) : undefined);
  const discussionControls = useMemo(
    () => ({
      key: JSON.stringify([lifetime?.scopeKey, localizedHref, shelfGeneration]),
      isCurrent: () => !lifetime || (lifetime.current() && lifetime.matchesPage(page)),
    }),
    [lifetime, localizedHref, page, shelfGeneration],
  );
  return (
    <article
      ref={pageRoot}
      className="mx-auto w-full min-w-0 max-w-6xl space-y-6 text-foreground [overflow-wrap:anywhere]"
      {...(page.realmCarrier ? { 'data-realm-carrier': page.realmCarrier } : {})}
    >
      {page.realmCarrier === 'unavailable' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.realm_shelf_unavailable()}
        </p>
      ) : null}
      <div data-slot="community-home-identity" className="min-w-0 space-y-6">
        {showCommunity && page.realm ? (
          <RealmHomeHeader
            realm={page.realm}
            space={page.space}
            participation={participation}
            spaceActions={spaceActions}
            realmActions={realmReport}
            showDetails={!showViews}
          />
        ) : (
          <>
            <header className="min-w-0 overflow-hidden rounded-2xl bg-card text-card-foreground">
              {bannerSrc && !spaceRemoved ? (
                <img
                  src={bannerSrc}
                  alt=""
                  className="max-h-56 w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              ) : null}
              <div className="min-w-0 space-y-4 px-4 py-6 sm:px-6 sm:py-8">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <PageHeading className="min-w-0">{page.space.title}</PageHeading>
                  {spaceActions}
                </div>
                {page.space.summary && !spaceRemoved ? (
                  <p className="max-w-prose leading-relaxed whitespace-pre-wrap text-muted-foreground">
                    {page.space.summary}
                  </p>
                ) : null}
              </div>
            </header>
            {participation ? (
              <aside
                data-slot="space-home-participation"
                className="min-w-0 max-w-full rounded-xl bg-muted/40 p-3 sm:p-4 [&>*]:min-w-0 [&>*]:max-w-full [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal"
              >
                {participation}
              </aside>
            ) : null}
          </>
        )}
        {spaceRemoved || realmRemoved || orphaned ? (
          <p role="status" className="text-sm text-muted-foreground">
            {spaceRemoved || realmRemoved ? m.container_lifecycle_removed_state() : m.container_lifecycle_orphaned()}
          </p>
        ) : null}
        {!showViews && readingSchedule !== undefined && (readingSchedule === null || readingSchedule.length > 0) ? (
          <ReadingScheduleView schedule={readingSchedule} locale={locale} currentHref={localizedHref} />
        ) : null}
        {!visit && page.realm && !realmRemoved && readable ? (
          <CommunitySectionNavigation
            catalogueId={catalogueId}
            pageRoot={pageRoot}
            current={() => !lifetime || lifetime.current()}
          />
        ) : null}
      </div>
      {showViews && visit ? (
        <RealmViewNavigation
          view={visit.view}
          path={visit.path}
          settings={Boolean(admitted)}
          polls={currentReader && pollAdmission === 'available'}
          current={() => !lifetime || lifetime.current()}
        />
      ) : null}
      <div data-slot="community-public-discovery" className="min-w-0 space-y-6">
        <RealmCatalogueCurrent
          page={page}
          headingId={catalogueId}
          available={Boolean(page.realm && !realmRemoved && !orphaned && presentationCurrent)}
          sourceRevision={catalogueVersion}
          isCurrentSource={() => catalogueRevision.current === catalogueVersion}
          visible={!visit || currentView === 'catalogue'}
        />
        {page.realm && showViews && visit && currentView === 'home' ? (
          <CommunityFeedLayout>
            <RealmDiscussionFeed
              realm={page.realm}
              locale={locale}
              path={localizedHref.split(/[?#]/u, 1)[0]!}
              origin={{
                ...discussionControls,
                reader: managementReader && page.realm.credentialMode === 'session' ? viewer : null,
                signedIn: application.session.state === 'signed-in',
                publicRealm: page.realm.visibility === 'public',
              }}
              {...(onDiscussionPinsChanged ? { onPinsChanged: onDiscussionPinsChanged } : {})}
            />
            <aside
              className="min-w-0 space-y-4 rounded-xl bg-muted/45 p-4 sm:p-5 xl:sticky xl:top-[calc(var(--shell-header-height)+1rem)]"
              aria-label={m.realm_view_about()}
            >
              <h2 className="text-base font-semibold">{m.realm_view_about()}</h2>
              <RealmHomeDetails realm={page.realm} summary />
              {onDiscussionPinsChanged && page.realm.nativeObservation ? (
                <RealmDiscussionWatch
                  placeId={page.realm.id}
                  returnTo={readingReturn}
                  session={application.session}
                  authority={discussionControls}
                />
              ) : null}
            </aside>
          </CommunityFeedLayout>
        ) : null}
        {page.realm && showViews && currentView === 'about' ? (
          <section className="max-w-2xl space-y-4" aria-labelledby="realm-about-heading">
            <h2 id="realm-about-heading" className="text-2xl font-semibold">
              {m.realm_view_about()}
            </h2>
            <RealmHomeDetails realm={page.realm} summary />
            {readingSchedule !== undefined && (readingSchedule === null || readingSchedule.length > 0) ? (
              <ReadingScheduleView schedule={readingSchedule} locale={locale} currentHref={localizedHref} />
            ) : null}
          </section>
        ) : null}
        {page.realm && showViews && currentView === 'tags' ? <RealmCommunityTags realm={page.realm} /> : null}
        {page.realm && showViews && currentView === 'polls' ? (
          <RealmCommunityPolls
            realmId={page.realm.id}
            admission={currentReader ? pollAdmission : 'denied'}
            current={() => !lifetime || lifetime.current()}
          />
        ) : null}
        {page.realm && showViews && currentView === 'categories' && !frozen ? (
          <RealmCharacters
            key={`${page.realm.id}:${shelfGeneration}:${initialReturn}`}
            application={application}
            realm={page.realm}
            returnTo={initialReturn}
            onReadingChange={updateReadingReturn}
          />
        ) : null}
        {page.realm && !realmRemoved && readable && (!visit || currentView === 'publications') ? (
          <RealmShelf
            realm={page.realm}
            frozen={frozen}
            returnTo={initialReturn}
            onReadingChange={updateReadingReturn}
            onCompleted={onRealmCompleted}
            shelfGeneration={shelfGeneration}
            application={application}
            {...(visit ? { shown: 'publications' } : {})}
          />
        ) : null}
        {showViews && currentView === 'settings' && !admitted ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.access_denied()}
          </p>
        ) : null}
      </div>
      {page.realm && !realmRemoved && (!nativeObservation || nativeObservation.actions.claim === 'admitted') ? (
        <RealmClaimPanel
          realmId={page.realm.id}
          initial={page.realm.continuity ?? null}
          returnTo={readingReturn}
          onRead={onClaimRead}
          {...(realmClaimAdapter ? { adapter: realmClaimAdapter } : {})}
        />
      ) : null}
      {admitted && !visit ? (
        <section data-slot="community-management-entry" className="min-w-0 space-y-3" aria-label={m.community_manage()}>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.community_manage_description()}
          </p>
          <Button
            ref={managementTrigger}
            variant="outline"
            className="h-auto min-h-7 max-w-full whitespace-normal"
            aria-expanded={entered}
            aria-controls={managementId}
            onClick={() => (entered ? closeManagement() : setEntered(true))}
          >
            {m.community_manage()}
          </Button>
        </section>
      ) : null}
      <CommunityManagementContext.Provider value={management}>
        <section
          id={managementId}
          data-slot="community-management-workspace"
          aria-labelledby={managementHeadingId}
          hidden={!settingsOpen}
          inert={!settingsOpen}
          className="min-w-0 space-y-8 border-t border-border pt-5 [&_button]:max-w-full [&_button]:whitespace-normal"
        >
          {settingsOpen ? (
            <header className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id={managementHeadingId}
                ref={managementHeading}
                tabIndex={-1}
                className="text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {visit ? m.realm_view_settings() : m.community_manage()}
              </h2>
              <Button variant="ghost" className="h-auto min-h-7 whitespace-normal" onClick={closeManagement}>
                {visit ? m.nav_home() : m.community_manage_close()}
              </Button>
            </header>
          ) : null}
          {settingsOpen && setupAdmitted ? <SpaceSetupEntry spaceId={page.space.id} read={setup} /> : null}
          {settingsOpen && onDiscussionPinsChanged && page.realm && managementReader && viewer ? (
            <RealmDiscussionSlowMode placeId={page.realm.id} viewerId={viewer} authority={discussionControls} />
          ) : null}
          {settingsOpen && reportTargets.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <CommunityQueueLinks targets={reportTargets} />
            </div>
          ) : null}
          {settingsOpen && !managementRestricted ? (
            <ResourceAccessLink resourceId={page.realm?.id ?? page.space.id} />
          ) : null}
          {settingsOpen && !managementRestricted && page.realm ? (
            <Button
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal"
              nativeButton={false}
              render={<Link to="/realms/$id/questions" params={{ id: page.realm.id }} />}
            >
              {m.realm_question_management_link()}
            </Button>
          ) : null}
          {settingsOpen && !managementRestricted && page.realm ? (
            <RealmMembersEntry
              realmId={page.realm.id}
              nativeCanManage={nativeObservation ? nativeManageAdmitted : undefined}
              appearance={admissions.appearance === true}
              setup={setup}
            />
          ) : null}
          {viewer && page.realm && (showRealmSettings || showRealmBans) ? (
            <div hidden={managementRestricted} inert={managementRestricted} className="min-w-0 space-y-8">
              {showRealmSettings ? (realmAppearance ?? <RealmAppearancePanel realmId={page.realm.id} />) : null}
              {settingsOpen && nativeManageAdmitted && scheduleHead && readingSchedule ? (
                <ReadingScheduleEditor
                  key={scheduleHead}
                  application={application}
                  realmId={page.realm.id}
                  head={scheduleHead}
                  schedule={readingSchedule}
                />
              ) : null}
              {showRealmBans ? (
                <CommunityManagementContext.Provider value={nativeObservation ? null : management}>
                  {realmManagement ?? <RealmBansPanel realmId={page.realm.id} />}
                </CommunityManagementContext.Provider>
              ) : null}
            </div>
          ) : null}
          <ContainerLifecyclePanel
            key={`space:${page.space.id}`}
            target={{ kind: 'space', id: page.space.id }}
            title={page.space.title}
            {...(lifecycleAdapter ? { adapter: lifecycleAdapter } : {})}
            onRestriction={(state) => {
              catalogueRevision.current++;
              setReadingReturn(localizedHref.split(/[?#]/, 1)[0]!);
              restrictSpace((previous) =>
                previous?.id === page.space.id && previous.state === state ? previous : { id: page.space.id, state },
              );
            }}
          />
          {page.realm ? (
            <ContainerLifecyclePanel
              key={`realm:${page.realm.id}`}
              target={{ kind: 'realm', id: page.realm.id }}
              title={page.realm.title}
              {...(lifecycleAdapter ? { adapter: lifecycleAdapter } : {})}
              onRestriction={onRealmRestriction}
            />
          ) : null}
        </section>
      </CommunityManagementContext.Provider>
    </article>
  );
}
