import { footprintTargetHref } from '../footprint/target-href';
import { literaryReaderType, type CompositionDocument, type View } from '@rezics/composition';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { SearchProgress } from '../search/search-window/progress';
import { rememberCursor, seenCursor, type CursorHistory } from '../search/visited-pages';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Map as MapIcon } from 'lucide-react';
import { atlasListHref } from '../atlas/address';
import { useLocation, useRouter, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { SubjectFrame, SubjectViewPage } from '../features/pages/subject-frame';
import { corroborateZoneSubject } from './subject-vocabulary';
import { subjectFrame } from '../features/pages/subject-frame-model';
import { subjectDetailIdentity } from '../features/pages/subject-read';
import { ZoneGeoClusterContext } from '../features/pages/type-list-context';
import {
  SubjectPage,
  subjectPageTitle,
  subjectPageType,
  type SubjectActionsInput,
  type SubjectPageData,
} from '../features/pages/subject';
import { SubjectLink, subjectPageMessages, viewTabLabels } from '../features/pages/route-support';
import { withSubjectVisitReturn } from '../features/pages/subject-visit-navigation';
import { RoutePage, type RoutePageData } from '../features/pages/route';
import type { PageLink } from '../features/pages/shared';
import { subjectHref } from '../subject/subject-href';
import { useZoneSubjectActions } from '../features/pages/zone-subject-actions';
import { loadSubjectReactions } from '../features/pages/subject-reactions';
import { SubjectLibrarySlot, subjectSlotName } from '../library/subject-slot-view';
import { loadSubjectLibrarySlot } from '../library/subject-slot-read';
import type { SubjectLibrarySlotData } from '../library/subject-slot-contract';
import type { SessionEnv } from '../session/client';
import type { ReadCredentialMode } from '../session/reader';
import { defaultReader, type Reader } from '../subject/reader';
import { loadReader } from '../subject/load-reader';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { PageHeading } from '../shell/page-heading';
import { ErrorPage, RouteState } from '../shell/route-state';
import { selectionRecovery, ZoneDirectoryRecovery, ZoneSubjectMissing, ZoneRouteNotFound } from './selection-recovery';
import {
  SecondaryNavigation,
  secondarySearchLinks,
  type SecondaryCrumb,
  type SecondaryMenu,
  type ZoneBranding,
} from '../shell/secondary-navigation';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import type { HeaderSearchPreset } from '../search/header-search/types';
import { continueZonePageRequest, zoneReturnHref, type ZonePageInput, type ZonePageRouteOutcome } from './zone-read';
import { zoneBranding, zonePageDocument, type ZonePublic } from './appearance';
import { ZonePageSurface } from './zone-page-surface';
import { advanceZoneCallback, type ZoneCallbackIdentity } from './callback';
import {
  disclosedZoneListReturn,
  parseZoneVisit,
  zoneSubjectHref,
  zoneVisitFromRequest,
  zoneVisitHref,
  zoneVisitIdentity,
  zoneVisitReturn,
  zoneVisitWithoutCursor,
  type ZoneVisit,
  withZoneListReturn,
} from './visit';
import type { ReceivedZonePage } from './receive';
import { useZoneReaderCurrent } from './use-zone-withdrawal';
import { useDocumentWithdrawal } from '../shell/use-document-withdrawal';
import { BookPage, bookPageComponents, bookPageContext, renderBookTab } from './book-page';
import { useAdmittedWindow } from '../search/use-admitted-page-trail';
import { emptyZoneWindow, projectZoneSlots } from './slots';
import { ZoneListFeeds } from './list-feed';
import { ZoneStatistic, type ZoneStatisticData } from './zone-statistic';
import { kernelClient } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { zoneLabel } from './zone-identity';
import { zoneHeadline, zonePageTitle, zoneShareTitle } from './zone-title';
import { zoneRouteHeading } from './route-heading';
import { zoneRouteHref } from './destinations';
import { ZoneHeaderActions } from './zone-header-actions';
import {
  readingComponents,
  readingSections,
  zoneReadingLayout,
  ZoneReadingPage,
  ZoneReadingSections,
} from './reading-sections';
import { isBriefIntroduction, isZoneProse, isZoneLead, ZoneProse, ZoneLead } from './zone-prose';
import { guidePage } from './guide-page';
import { ZonePageNavigation } from './zone-page-navigation';
import { zoneNavigationDestinations } from './navigation';
import { useShellWorkspaceNavigation } from '../shell/contextual-navigation';
import { ZoneSidebar, ZoneMenuTrigger, zonePageGroups, type ZoneRailGroup, type ZoneBack } from './zone-sidebar';
import { discoveryPage, ZoneAssetPage, type NativeAssetPage } from './assets/native';
import { assetNavigation } from './assets/navigation';
import { pagePanels, listGroups, type ZonePanels } from './panels';
import { PageSectionLinkContext } from '../features/pages/layout';
import type { ZoneSubjectRouteData } from './zone-subject-route-data';

export { readZoneSubjectRoute, zoneSubjectHead, type ZoneSubjectRouteData } from './zone-subject-route-data';

export function ZoneShell({
  zone,
  locale,
  route = '',
  statistic,
  subjectTitle,
  returnTo,
  menu,
  trail: authoredTrail,
  trailLabel,
  branding,
  searchPreset,
  sitePage,
  groups,
  panels,
  discovery,
  children,
}: {
  zone: ZonePublic;
  locale: string;
  route?: string;
  statistic?: ZoneStatisticData | undefined;
  subjectTitle?: string;
  returnTo?: ZoneBack;
  groups?: readonly ZoneRailGroup[] | undefined;
  panels?: ZonePanels;
  discovery?: NativeAssetPage | undefined;
  menu?: SecondaryMenu;
  trail?: readonly SecondaryCrumb[];
  trailLabel?: string;
  branding?: ZoneBranding;
  sitePage?:
    | {
        headline: ReturnType<typeof zoneHeadline>;
        prose: boolean;
        navigationAfterContent: boolean;
      }
    | undefined;
  searchPreset?: Pick<HeaderSearchPreset, 'params'> & { action?: string };
  children: ReactNode;
}) {
  const label = zoneLabel(zone, locale);
  const headline = sitePage?.headline;
  const identity = branding ?? zoneBranding(zone);
  const routes = useMemo(
    () =>
      zone.navigation.map(({ route: destination }) => ({
        route: destination,
        href: zoneRouteHref(locale, zone.id, destination),
      })),
    [zone.navigation, locale, zone.id],
  );
  const home = routes.find(({ route }) => route === '')?.href;
  const name = label?.text ?? m.zone_home();
  const language = label?.lang;
  const currentRoute = subjectTitle ? undefined : route;
  const root = useMemo(
    (): SecondaryMenu['home'] => ({
      label: name,
      ...(language ? { lang: language } : {}),
      ...(home ? { href: home } : {}),
      ...(home && currentRoute === '' ? { current: true } : {}),
    }),
    [name, language, home, currentRoute],
  );
  const currentMenu = useMemo(
    (): SecondaryMenu =>
      menu ?? {
        label: m.zone_navigation(),
        home: root,
        destinations: zoneNavigationDestinations(routes, locale, currentRoute, headline?.text, headline?.lang),
      },
    [menu, root, routes, locale, currentRoute, headline?.text, headline?.lang],
  );
  const workspace = useShellWorkspaceNavigation();
  const placement = panels?.left ?? (zone.sidebar ? 'browse' : 'header');
  const pageGroups = zonePageGroups(currentMenu, locale, zone.id);
  if (placement === 'browse' && groups?.length) {
    for (const group of pageGroups) for (const item of group.items) item.current = false;
  }
  const discoveryGroups = discovery
    ? assetNavigation(
        discovery.scope,
        placement === 'browse'
          ? pageGroups.flatMap((group) => group.items.filter((item) => item.id !== 'home' && !item.current))
          : [],
        [...(groups ?? [])],
      )
    : undefined;
  const groupsForPage = placement === 'browse' ? (discoveryGroups ?? [...pageGroups, ...(groups ?? [])]) : pageGroups;
  const sidebar = placement !== 'header' && groupsForPage.some((group) => group.items.length);
  const ancestor = route
    ? routes
        .filter((entry) => entry.route && route.startsWith(entry.route + '/'))
        .sort((a, b) => b.route.length - a.route.length)[0]
    : undefined;
  const parent = ancestor?.href ?? (route ? home : undefined);
  const back =
    returnTo ??
    (discovery && !discovery.scope.initial
      ? { href: discovery.scope.home, label: m.zone_asset_discover(), parent: true }
      : parent
        ? { href: parent, label: ancestor ? zoneRouteHeading(ancestor.route, locale) : name, parent: true }
        : sidebar
          ? { href: '/' + locale + '/zones', label: m.discover_zone_directory(), parent: true }
          : undefined);
  const avatar = identity.avatar;
  const searchAction = searchPreset?.action;
  const searchParams = searchPreset?.params;
  const search = useMemo((): HeaderSearchPreset => {
    const { home: start } = currentMenu;
    const pages = secondarySearchLinks(currentMenu);
    if (start.href && !pages.some((page) => page.href === start.href))
      pages.unshift({ href: start.href, label: start.label });
    return {
      scope: {
        kind: 'Zone',
        id: zone.id,
        name,
        ...(avatar ? { image: avatar } : {}),
        ...(searchAction ? { searchAction } : {}),
      },
      ...(searchParams ? { params: searchParams } : {}),
      pages,
    };
  }, [currentMenu, zone.id, name, avatar, searchAction, searchParams]);
  useRegisterHeaderSearchPreset(discovery ? null : search);
  const trail: SecondaryCrumb[] = [
    root,
    ...routes
      .filter(({ route: ancestor }) => ancestor && route.startsWith(`${ancestor}/`))
      .sort((left, right) => left.route.length - right.route.length)
      .map(({ route: ancestor, href }) => ({ label: zoneRouteHeading(ancestor, locale), href })),
  ];
  if (subjectTitle || route)
    trail.push(
      headline
        ? { label: headline.text, ...(headline.lang ? { lang: headline.lang } : {}) }
        : { label: subjectTitle ?? zoneRouteHeading(route, locale) },
    );
  return (
    <div
      data-zone-shell
      className={cn(
        'min-w-0 [&_[data-slot=type-list]_h2]:scroll-mt-[calc(var(--shell-header-height)+1rem)]',
        sitePage?.prose && 'mx-auto w-full md:pt-3',
        sitePage?.prose && (panels?.right === 'pinned' ? 'max-w-6xl' : 'max-w-prose'),
      )}
    >
      {(sidebar || back) && (
        <ZoneSidebar
          label={name}
          scope={zone.id}
          groups={sidebar ? groupsForPage : []}
          back={back}
          toggleLabel={
            (groups?.length || discovery) && placement === 'browse' ? m.zone_panel_categories() : currentMenu.label
          }
        />
      )}
      <SecondaryNavigation
        trail={authoredTrail ?? trail}
        showBreadcrumbs={!authoredTrail && !subjectTitle && trail.length > 2}
        branding={identity}
        {...(trailLabel ? { trailLabel } : {})}
        {...(zone.headerMode ? { headerMode: zone.headerMode } : {})}
        menu={
          (sidebar && workspace) || sitePage?.navigationAfterContent
            ? { ...currentMenu, destinations: [] }
            : currentMenu
        }
        actions={
          !subjectTitle && home ? (
            <>
              {discoveryGroups && placement !== 'browse' && (
                <ZoneMenuTrigger
                  label={m.zone_asset_categories()}
                  scope={zone.id + '/categories'}
                  groups={discoveryGroups}
                  toggleLabel={m.zone_panel_categories()}
                />
              )}
              <ZoneStatistic statistic={statistic} />
              {!sitePage && (
                <a
                  href={atlasListHref({ scope: 'public' })}
                  aria-label={m.atlas_entry_public()}
                  title={m.atlas_entry_public()}
                  className={buttonVariants({
                    variant: 'ghost',
                    size: 'sm',
                    className: 'ui-control-sm',
                  })}
                >
                  <MapIcon aria-hidden className="size-4" />
                  <span className="hidden lg:inline">{m.atlas_entry_public()}</span>
                </a>
              )}
              <ZoneHeaderActions
                zoneId={zone.id}
                followTargetId={zone.id}
                name={name}
                visibility={zone.visibility}
                shareHref={routes.find((entry) => entry.route === route)?.href}
                shareTitle={zoneShareTitle(name, route, locale, headline?.text)}
              />
            </>
          ) : null
        }
      >
        <ZonePageLinks route={route} zone={zone} locale={locale}>
          {children}
        </ZonePageLinks>
      </SecondaryNavigation>
    </div>
  );
}

const maxAutomaticContinuations = 4;

function continuationAfter(attempted: ZonePageInput, outcome: ZonePageRouteOutcome): ZonePageInput {
  if (outcome.kind === 'preparing' && outcome.cursor !== undefined) return { ...attempted, cursor: outcome.cursor };
  if (outcome.kind === 'unavailable' && outcome.retryCursor) return { ...attempted, cursor: outcome.retryCursor };
  if (!outcome.cursorRestarted) return attempted;
  const first = { ...attempted };
  delete first.cursor;
  return first;
}

// Never promote a preparation token to the address of the list a reader opened.
function resumedRead(previous: ZoneReadBoundaryState, next: ZonePageRouteOutcome) {
  const attempted = previous.continuation.cursor;
  const history = next.cursorRestarted
    ? undefined
    : attempted && previous.history?.recent.at(-1) !== attempted
      ? rememberCursor(previous.history, attempted)
      : previous.history;
  const result: ZonePageRouteOutcome =
    next.kind === 'preparing' && next.cursor && seenCursor(history, next.cursor) ? { kind: 'error' } : next;
  const outcome: ZonePageRouteOutcome = previous.outcome.cursorRestarted
    ? { ...result, cursorRestarted: true }
    : result;
  return { outcome, history, continuation: continuationAfter(previous.continuation, result) };
}

type ZoneRecoveryFocusCandidate = {
  visit: string;
  sequence: number;
  cancel: (event?: Event) => void;
};

function clearZoneRecoveryFocus(candidate: ZoneRecoveryFocusCandidate): void {
  if (typeof document === 'undefined') return;
  document.removeEventListener('pointerdown', candidate.cancel, true);
  document.removeEventListener('focusin', candidate.cancel, true);
  if (typeof window !== 'undefined') window.removeEventListener('blur', candidate.cancel, true);
}

type ZoneReadBoundaryState = {
  visit: string;
  outcome: ZonePageRouteOutcome;
  continuation: ZonePageInput;
  history: CursorHistory | undefined;
  retrying: boolean;
};

type ZoneReadProps = {
  initial: ZonePageRouteOutcome;
  request: ZonePageInput;
  children: (page: Extract<ZonePageRouteOutcome, { kind: 'page' }>) => ReactNode;
};

export function ZoneReadBoundary(props: ZoneReadProps) {
  const current = useZoneReaderCurrent(props.initial);
  if (!current)
    return (
      <RouteState
        kind="unavailable"
        heading={m.zone_unavailable_heading()}
        message={m.zone_unavailable_message()}
        onRetry={() => window.location.reload()}
      />
    );
  const reader = props.initial.reader;
  return <ZoneWindowRead {...props} request={reader ? { ...props.request, expectedReader: reader } : props.request} />;
}

/** Keep the exact continuation request in component state and resume the public read after hydration. */
function ZoneWindowRead({ initial, request, children }: ZoneReadProps) {
  const callbackRef = useRef<ZoneCallbackIdentity | undefined>(undefined);
  const callback = advanceZoneCallback(
    callbackRef.current,
    zoneVisitFromRequest(request.locale, request.id, request.target, undefined, request.selection),
    initial.kind === 'page' ? initial.page.zone.revision : '0',
  );
  callbackRef.current = callback;
  const requestKey = JSON.stringify([
    callback.key,
    request.credentialMode ?? null,
    request.expectedReader ?? null,
    request.cursor ?? null,
    request.returnRoute ?? null,
    request.directoryCursor ?? null,
    request.directoryPrimaryLanguage ?? null,
  ]);
  const visitRef = useRef({ requestKey, initial, revision: 0 });
  if (visitRef.current.requestKey !== requestKey || visitRef.current.initial !== initial) {
    visitRef.current = {
      requestKey,
      initial,
      revision: visitRef.current.revision + 1,
    };
  }
  const visit = JSON.stringify([requestKey, visitRef.current.revision]);
  const opening = (): ZoneReadBoundaryState => ({
    visit,
    outcome: initial,
    continuation: continuationAfter(request, initial),
    history: request.cursor && !initial.cursorRestarted ? rememberCursor(undefined, request.cursor) : undefined,
    retrying: false,
  });
  const [state, setState] = useState<ZoneReadBoundaryState>(opening);
  const current = state.visit === visit ? state : opening();
  if (state !== current) setState(current);
  useLoadingFeedback(current.retrying);
  const outcome = current.outcome;
  const kind = outcome.kind;
  const continuation = current.continuation;
  const retryAt = useMemo(() => {
    if (outcome.kind !== 'preparing' && outcome.kind !== 'unavailable') return;
    const now = Date.now();
    return parseRetryAfterDeadline(outcome.retryAfter, now) ?? now + 1000;
  }, [outcome]);
  const waiting = useRetryWait(kind === 'unavailable' ? retryAt : undefined);
  const automatic = useRef<AbortController | undefined>(undefined);
  const activeVisit = useRef(visit);
  activeVisit.current = visit;
  const retrySequence = useRef(0);
  const pendingManual = useRef<{ visit: string; sequence: number } | undefined>(undefined);
  const keyboardRecovery = useRef<ZoneRecoveryFocusCandidate | undefined>(undefined);
  const [recoveryResult, setRecoveryResult] = useState<{ visit: string; sequence: number } | undefined>();
  const recoveryResultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeVisit.current = visit;
    return () => {
      if (activeVisit.current === visit) activeVisit.current = '';
      retrySequence.current += 1;
      automatic.current?.abort();
      automatic.current = undefined;
      if (pendingManual.current?.visit === visit) pendingManual.current = undefined;
      const candidate = keyboardRecovery.current;
      if (candidate?.visit === visit) {
        clearZoneRecoveryFocus(candidate);
        keyboardRecovery.current = undefined;
      }
    };
  }, [visit]);

  useEffect(() => {
    if (!recoveryResult) return;
    const candidate = keyboardRecovery.current;
    // A newly admitted list can focus its exact returning row in layout. Keep that subtree mounted.
    if (!candidate && outcome.kind === 'page' && recoveryResultRef.current?.contains(document.activeElement)) return;
    if (
      recoveryResult.visit !== visit ||
      activeVisit.current !== visit ||
      retrySequence.current !== recoveryResult.sequence ||
      !candidate ||
      candidate.visit !== visit ||
      candidate.sequence !== recoveryResult.sequence
    ) {
      if (candidate && candidate.visit === recoveryResult.visit) {
        clearZoneRecoveryFocus(candidate);
        keyboardRecovery.current = undefined;
      }
      setRecoveryResult(undefined);
      return;
    }
    const result = recoveryResultRef.current;
    if (!result) return;
    clearZoneRecoveryFocus(candidate);
    keyboardRecovery.current = undefined;
    result.focus({ preventScroll: true });
  }, [recoveryResult, visit, outcome]);

  const advance = () => {
    if (activeVisit.current !== visit || automatic.current) return;
    const sequence = retrySequence.current;
    const controller = new AbortController();
    automatic.current = controller;
    const accept = (next: ZonePageRouteOutcome) => {
      if (automatic.current !== controller || activeVisit.current !== visit || retrySequence.current !== sequence)
        return;
      automatic.current = undefined;
      setState((previous) => (previous.visit === visit ? { ...previous, ...resumedRead(previous, next) } : previous));
    };
    void continueZonePageRequest({ data: continuation, signal: controller.signal }).then(accept, () =>
      accept({ kind: 'error' }),
    );
  };

  const retry = (event?: { detail: number; currentTarget: Element | null }) => {
    const retryAllowed = kind === 'error' || (kind === 'unavailable' && !waiting);
    if (!retryAllowed || current.retrying || activeVisit.current !== visit || pendingManual.current?.visit === visit)
      return;
    const sequence = ++retrySequence.current;
    pendingManual.current = { visit, sequence };
    const previousCandidate = keyboardRecovery.current;
    if (previousCandidate) {
      clearZoneRecoveryFocus(previousCandidate);
      keyboardRecovery.current = undefined;
    }
    if (
      event?.detail === 0 &&
      typeof document !== 'undefined' &&
      event.currentTarget !== null &&
      event.currentTarget === document.activeElement
    ) {
      const cancel = (inputEvent?: Event) => {
        if (
          inputEvent?.type === 'focusin' &&
          (inputEvent.target === document.body || inputEvent.target === document.documentElement)
        )
          return;
        const candidate = keyboardRecovery.current;
        if (candidate?.visit !== visit || candidate.sequence !== sequence) return;
        clearZoneRecoveryFocus(candidate);
        keyboardRecovery.current = undefined;
      };
      const candidate = { visit, sequence, cancel };
      keyboardRecovery.current = candidate;
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('focusin', cancel, true);
      window.addEventListener('blur', cancel, true);
    }
    setState((previous) => (previous.visit === visit ? { ...previous, retrying: true } : previous));
    void continueZonePageRequest({ data: continuation }).then(
      (next) => {
        if (
          activeVisit.current !== visit ||
          retrySequence.current !== sequence ||
          pendingManual.current?.visit !== visit ||
          pendingManual.current.sequence !== sequence
        )
          return;
        pendingManual.current = undefined;
        const candidate = keyboardRecovery.current;
        const ownsKeyboardRecovery = candidate?.visit === visit && candidate.sequence === sequence;
        if (ownsKeyboardRecovery) setRecoveryResult({ visit, sequence });
        else if (candidate) {
          clearZoneRecoveryFocus(candidate);
          keyboardRecovery.current = undefined;
        }
        setState((previous) =>
          previous.visit === visit
            ? {
                ...previous,
                ...resumedRead(previous, next),
                retrying: false,
              }
            : previous,
        );
      },
      () => {
        if (
          activeVisit.current !== visit ||
          retrySequence.current !== sequence ||
          pendingManual.current?.visit !== visit ||
          pendingManual.current.sequence !== sequence
        )
          return;
        pendingManual.current = undefined;
        const candidate = keyboardRecovery.current;
        if (candidate?.visit === visit && candidate.sequence === sequence) setRecoveryResult({ visit, sequence });
        else if (candidate) {
          clearZoneRecoveryFocus(candidate);
          keyboardRecovery.current = undefined;
        }
        setState((previous) =>
          previous.visit === visit
            ? { ...previous, ...resumedRead(previous, { kind: 'error' }), retrying: false }
            : previous,
        );
      },
    );
  };

  const focusAcceptedResult = recoveryResult?.visit === visit && recoveryResult.sequence === retrySequence.current;
  const recoveryRegion = (label: string, content: ReactNode) => (
    <div
      ref={focusAcceptedResult ? recoveryResultRef : undefined}
      role={focusAcceptedResult ? 'region' : undefined}
      aria-label={focusAcceptedResult ? label : undefined}
      tabIndex={focusAcceptedResult ? -1 : undefined}
      className="min-w-0"
    >
      {content}
    </div>
  );
  if (outcome.kind === 'page') {
    if (!focusAcceptedResult) return children(outcome);
    const pageVisit = zoneVisitFromRequest(request.locale, request.id, request.target, undefined, request.selection);
    return (
      <div
        ref={recoveryResultRef}
        role="region"
        aria-label={zonePageHeading(outcome.page, pageVisit).text}
        tabIndex={-1}
        className="min-w-0"
      >
        {children(outcome)}
      </div>
    );
  }
  if (outcome.kind === 'preparing')
    return recoveryRegion(
      m.zone_preparing_heading(),
      <section className="flex min-h-56 flex-col items-center justify-center gap-4 py-8 text-center">
        <PageHeading aria-live="polite" className="text-2xl sm:text-3xl">
          {m.zone_preparing_heading()}
        </PageHeading>
        <SearchProgress
          key={visit}
          receipt={outcome}
          retryAt={retryAt}
          locale={request.locale}
          limit={maxAutomaticContinuations + (initial.kind === 'preparing' ? (initial.deferred ?? 0) : 0)}
          read={advance}
          onStop={() => {
            automatic.current?.abort();
            automatic.current = undefined;
          }}
        />
      </section>,
    );
  if (outcome.kind === 'unavailable')
    return recoveryRegion(
      m.zone_unavailable_heading(),
      <RouteState
        kind="unavailable"
        heading={m.zone_unavailable_heading()}
        message={m.zone_unavailable_message()}
        recovery={'route' in request.target ? <ZoneDirectoryRecovery /> : undefined}
        onRetry={retry}
        retrying={current.retrying}
        retryDisabled={waiting}
      />,
    );
  const resetSelection = selectionRecovery(!!request.selection && 'route' in request.target);
  if (outcome.kind === 'missing')
    return recoveryRegion(
      m.not_found_heading(),
      'subject' in request.target && outcome.listOrigin ? (
        <ZoneSubjectMissing id={request.id} data={outcome.listOrigin} />
      ) : 'route' in request.target ? (
        <ZoneRouteNotFound />
      ) : (
        <RouteState kind="missing" recovery={resetSelection} />
      ),
    );
  return recoveryRegion(
    m.error_heading(),
    <RouteState
      kind="error"
      heading={m.error_heading()}
      message={m.error_message()}
      recovery={resetSelection}
      onRetry={retry}
      retrying={current.retrying}
    />,
  );
}

function zonePageHeading(page: ReceivedZonePage, visit: ZoneVisit) {
  if (visit.target.kind === 'subject' || visit.target.route === '')
    return { text: zonePageTitle(page.zone, '', visit.locale), headline: undefined };
  const headline = zoneHeadline(page.document, visit.locale);
  return { text: headline?.text ?? zoneRouteHeading(visit.target.route, visit.locale), headline };
}

export function zoneReturnTo(visit: ZoneVisit): string {
  return zoneVisitHref(zoneVisitWithoutCursor(visit));
}

/** A saved preview keeps local routes without registering its navigation or search in the editor shell. */
function ZonePageLinks({
  route,
  zone,
  locale,
  children,
}: {
  route: string;
  zone: ZonePublic;
  locale: string;
  children: ReactNode;
}) {
  return (
    <PageSectionLinkContext.Provider
      value={(target) =>
        target !== route && zone.navigation.some((entry) => entry.route === target)
          ? zoneRouteHref(locale, zone.id, target)
          : undefined
      }
    >
      <div className="min-w-0">{children}</div>
    </PageSectionLinkContext.Provider>
  );
}

export function ZoneComposedPage({
  fragment = '',
  routeWindow,
  siteHome,
  page,
  visit,
  nonce,
  link,
  embedded,
}: {
  fragment?: string;
  routeWindow?: { reader: string | undefined; replace: (cursor: string) => void } | undefined;
  embedded?: boolean;
  siteHome?: boolean;
  page: ReceivedZonePage;
  visit: ZoneVisit;
  nonce?: string;
  link?: PageLink;
}) {
  const slots = projectZoneSlots(page, visit);
  const next = routeWindow && !visit.focus?.includes('.') ? emptyZoneWindow(slots) : null;
  const { cycle } = useAdmittedWindow(
    JSON.stringify([zoneVisitIdentity(visit, page.zone.revision), routeWindow?.reader]),
    visit.cursor,
    next,
    'ready',
    routeWindow ? 'zone-window' : undefined,
    routeWindow?.replace,
  );
  if (cycle) {
    // Expose the existing list recovery for only the slots with the broken continuation.
    for (const [key, read] of Object.entries(slots.reads)) {
      if (
        (slots.plan.reads[key]?.kind === 'search' || slots.plan.reads[key]?.kind === 'members') &&
        read.status === 200 &&
        read.body &&
        typeof read.body === 'object' &&
        'next' in read.body &&
        read.body.next === next
      )
        slots.reads[key] = { status: 409, body: null };
    }
  }
  const layout = useMemo(() => zoneReadingLayout(page.document), [page.document]);
  const books = bookPageContext(page, visit, siteHome ? slots : undefined, layout, embedded);
  const Frame = embedded ? ZonePageLinks : ZoneShell;
  const returnTo = zoneReturnTo(visit);
  // Keep the shared link's accessible name and keyboard controls in the current Zone tab.
  const memberLink: PageLink = ({ target: _target, rel: _rel, ...props }) => {
    const href = props.href.startsWith(`/${visit.locale}/subjects/`)
      ? withSubjectVisitReturn(props.href, returnTo, visit.locale)
      : props.href;
    return <a {...props} href={href} />;
  };
  const memberHref = (subject: { id: string; label: string }) => slots.memberHref(subject);
  const listHref =
    visit.target.kind === 'route' ? (node: string, cursor?: string) => slots.listHref(node, cursor) : undefined;
  const route = visit.target.kind === 'route' ? visit.target.route : '';
  const routed =
    visit.target.kind === 'route' &&
    page.zone.id === visit.zoneId &&
    page.template.scope === 'route' &&
    page.template.key === route;
  const clusterScope = routed ? { zone: page.zone.id, revision: page.zone.revision, target: { route } } : undefined;
  const document = page.document as CompositionDocument;
  const reading = routed ? document : undefined;
  const panels = pagePanels(document);
  const discovery = reading ? discoveryPage(page, visit, slots, layout.nodes) : undefined;
  const left = panels.left ?? (page.zone.sidebar ? 'browse' : 'header');
  const groups = reading && !embedded && left === 'browse' ? listGroups(layout.nodes, slots.readableLists, visit) : [];
  const pageRail = !embedded && left !== 'header';
  // A missing or ambiguous hero heading is also a completed read for this render.
  const heading = routed && route ? zonePageHeading(page, visit) : undefined;
  const headline = heading?.headline;
  const prose = reading && isZoneProse(reading);
  const lead = !!reading && !embedded && !route && isZoneLead(reading, page.zone, visit.locale);
  const hasHome = page.zone.navigation.some((entry) => entry.route === '');
  const navigationAfterContent =
    !!reading &&
    !embedded &&
    hasHome &&
    page.zone.navigation.length === 2 &&
    (route
      ? !!headline && !!prose && page.zone.navigation.some((entry) => entry.route === route)
      : isBriefIntroduction(reading, visit.locale));
  const sections = useMemo(
    () => (reading ? readingSections(layout, visit.locale) : []),
    [reading, layout, visit.locale],
  );
  const guide =
    !!reading &&
    !embedded &&
    !books &&
    !siteHome &&
    page.zone.visibility !== 'private' &&
    page.zone.navigation.length > 1 &&
    page.zone.navigation.some((item) => item.route === route) &&
    document.content.length > 0 &&
    guidePage(page);
  const grouped = !!reading && layout.activeLists.size > 0;
  const timeline = !!reading && Object.values(slots.plan.reads).some((read) => read.kind === 'eventTimeline');
  const components = books
    ? { ...readingComponents, ...bookPageComponents }
    : grouped || timeline || sections.length || slots.multipleLists || discovery
      ? readingComponents
      : undefined;
  return (
    <ZoneReadingPage page={page} visit={visit}>
      <Frame
        zone={page.zone}
        locale={visit.locale}
        route={route}
        statistic={slots.statistic}
        panels={panels}
        discovery={discovery}
        groups={groups}
        sitePage={
          routed && !embedded
            ? {
                headline,
                prose: !!prose,
                navigationAfterContent,
              }
            : undefined
        }
      >
        <ZonePageSurface zone={page.zone} document={document}>
          {(merged) => {
            const routeContent = (
              <ZoneGeoClusterContext.Provider value={clusterScope}>
                <RoutePage
                  page={{ ...page, route, document: merged, reads: slots.reads } as unknown as RoutePageData}
                  locale={visit.locale}
                  heading={heading?.text ?? zonePageHeading(page, visit).text}
                  root={lead ? ZoneLead : prose ? ZoneProse : undefined}
                  messages={subjectPageMessages(visit.locale)}
                  link={link ?? memberLink}
                  {...(page.personalReader ? { cacheReader: page.personalReader } : {})}
                  currentHref={slots.currentHref}
                  {...(components ? { components } : {})}
                  {...(listHref ? { listHref } : {})}
                  memberHref={memberHref}
                  renderJsonLd={false}
                  {...(nonce !== undefined ? { nonce } : {})}
                />
              </ZoneGeoClusterContext.Provider>
            );
            const content =
              routed && !embedded ? (
                <ZoneListFeeds page={page} visit={visit}>
                  {routeContent}
                </ZoneListFeeds>
              ) : (
                routeContent
              );
            const body = (
              <>
                {content}
                {merged.content.length === 0 && (
                  <p role="status" className="max-w-prose py-5 text-base leading-7 text-muted-foreground">
                    {m.rw_zones_empty_page()}
                  </p>
                )}
                {/* A catalogue window owns its continuation. Site page turns remain on reading guides. */}
                {routed && !embedded && (
                  <ZonePageNavigation
                    zone={page.zone}
                    locale={visit.locale}
                    route={route}
                    compact={navigationAfterContent}
                    {...(discovery && visit.selection?.asset
                      ? { selectedHref: discovery.scope.href(discovery.scope.selection) }
                      : {})}
                    pageTurns={
                      !(pageRail && (navigationAfterContent || (!guide && (grouped || slots.readableLists.size > 0))))
                    }
                  />
                )}
              </>
            );
            if (reading && (guide || books || grouped || timeline || sections.length || slots.readableLists.size)) {
              const reader = (
                <ZoneReadingSections
                  fragment={books ? '' : fragment}
                  guide={guide}
                  visit={visit}
                  page={page}
                  nodes={grouped || books || timeline ? layout.nodes : undefined}
                  renderTab={books ? renderBookTab : undefined}
                  multipleLists={slots.multipleLists}
                  sections={sections}
                  railTabs={groups.length > 0}
                  discovery={
                    discovery
                      ? {
                          node: discovery.node,
                          content: (
                            <ZoneAssetPage page={discovery} embedded={!!embedded} pinned={panels.right === 'pinned'} />
                          ),
                        }
                      : undefined
                  }
                  pinned={!discovery && !embedded && panels.right === 'pinned'}
                  readableLists={slots.readableLists}
                >
                  {body}
                </ZoneReadingSections>
              );
              return books ? <BookPage context={books}>{reader}</BookPage> : reader;
            }
            return body;
          }}
        </ZonePageSurface>
      </Frame>
    </ZoneReadingPage>
  );
}

export type ZoneComposedPageProps = ComponentProps<typeof ZoneComposedPage>;
export type ZonePageChildren = ReactNode;

const subjectInputId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const personalInput = (input: unknown) => {
  const allowedKeys = new Set(['id', 'subjectType', 'expectedReader', 'locale', 'overview']);
  const subjectType =
    typeof input === 'object' && input !== null && 'subjectType' in input ? input.subjectType : undefined;
  if (
    typeof input !== 'object' ||
    input === null ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !allowedKeys.has(key)) ||
    !('id' in input) ||
    typeof input.id !== 'string' ||
    !subjectInputId.test(input.id) ||
    (subjectType !== undefined && (typeof subjectType !== 'string' || !subjectType || subjectType.length > 128)) ||
    ('expectedReader' in input &&
      input.expectedReader !== undefined &&
      (typeof input.expectedReader !== 'string' || !input.expectedReader || input.expectedReader.length > 128)) ||
    !('locale' in input) ||
    typeof input.locale !== 'string' ||
    !locales.includes(input.locale as (typeof locales)[number]) ||
    !('overview' in input) ||
    typeof input.overview !== 'boolean'
  )
    throw notFound();
  return {
    id: input.id,
    locale: input.locale,
    overview: input.overview,
    ...('expectedReader' in input && typeof input.expectedReader === 'string'
      ? { expectedReader: input.expectedReader }
      : {}),
    ...(typeof subjectType === 'string' ? { subjectType } : {}),
  };
};

export const loadZoneSubjectPersonal = createServerFn({ method: 'GET', strict: false })
  .validator(personalInput)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const client = kernelClient(data.locale);
    const request = getRequest();
    const sessionEnv = env as Partial<SessionEnv>;
    const [reader, library, reactions] = await Promise.all([
      loadReader(client, request, sessionEnv),
      data.overview
        ? loadSubjectLibrarySlot(client, request, sessionEnv, data.id, {
            locale: data.locale,
            subjectType: data.subjectType,
          })
        : Promise.resolve<SubjectLibrarySlotData | undefined>(undefined),
      data.overview && !literaryReaderType(data.subjectType ?? '')
        ? loadSubjectReactions(client, request, sessionEnv, data.id, data.expectedReader)
        : Promise.resolve(undefined),
    ]);
    const config = env as { TURNSTILE_SITE_KEY?: string; TURNSTILE_SCRIPT_URL?: string };
    return {
      reader,
      ...(library ? { library } : {}),
      ...(reactions !== undefined ? { reactions } : {}),
      verification: {
        sitekey: config.TURNSTILE_SITE_KEY ?? '',
        scriptUrl:
          (import.meta.env.DEV && config.TURNSTILE_SCRIPT_URL) ||
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
      },
    };
  });

type ZoneSubjectPersonal = Awaited<ReturnType<typeof loadZoneSubjectPersonal>>;

type ZoneSubjectPersonalInput = {
  data: {
    id: string;
    locale: string;
    overview: boolean;
    expectedReader?: string;
    subjectType?: string;
  };
};

export type ZoneSubjectPersonalTransport = (input: ZoneSubjectPersonalInput) => Promise<ZoneSubjectPersonal>;

const defaultZoneSubjectPersonalTransport: ZoneSubjectPersonalTransport = (input) => loadZoneSubjectPersonal(input);

function ZoneSubjectPage({
  outcome,
  locale,
  view,
  personalTransport = defaultZoneSubjectPersonalTransport,
}: {
  outcome: Extract<ZonePageRouteOutcome, { kind: 'page' }>;
  locale: string;
  view: View;
  personalTransport?: ZoneSubjectPersonalTransport;
}) {
  const zone = outcome.page.zone;
  const subjectId = outcome.page.subject;
  const common = outcome.common;
  const browserSession = useSession();
  const { state: session } = browserSession;
  const sessionObservation = JSON.stringify([session, browserSession.subject ?? null, browserSession.csrfToken]);
  const routeSignature = JSON.stringify([zone.id, zone.revision, subjectId, locale, view, sessionObservation]);
  const routeVisit = useRef({ signature: routeSignature, page: outcome.page, revision: 0 });
  if (routeVisit.current.signature !== routeSignature || routeVisit.current.page !== outcome.page) {
    routeVisit.current = {
      signature: routeSignature,
      page: outcome.page,
      revision: routeVisit.current.revision + 1,
    };
  }
  const currentPersonalTarget = JSON.stringify([routeSignature, routeVisit.current.revision]);
  const [personalObservation, setPersonalObservation] = useState<{
    target: string;
    value: ZoneSubjectPersonal;
  } | null>(null);
  const personal = personalObservation?.target === currentPersonalTarget ? personalObservation.value : null;
  const desiredPersonalTarget = useRef(currentPersonalTarget);
  desiredPersonalTarget.current = currentPersonalTarget;
  const personalLoad = useRef<{
    target: string;
    transport: ZoneSubjectPersonalTransport;
    active: boolean;
  } | null>(null);
  const subjectType = common?.overview ? subjectPageType(common.overview) : undefined;
  const renderSubjectActions = useZoneSubjectActions({
    subjectId: subjectId ?? '',
    locale,
    view,
    session: browserSession,
    subjectType,
    counts: personal?.reactions?.counts,
  });
  const location = useLocation();
  const publicHref = location.publicHref.split(/[?#]/, 1)[0] ?? '';
  const listReturn = disclosedZoneListReturn(location.searchStr, locale, zone.id, zone.navigation);
  const returnTo = zoneVisitReturn(publicHref, locale) ?? publicHref;
  // Following an Edition's Work retains the exact issuing list without nesting visit history.
  const relationReturn =
    common?.overview && subjectPageType(common.overview) === 'bf:Instance' && listReturn ? listReturn.href : returnTo;
  const subjectLink: PageLink = (props) => {
    const href = props.href.startsWith(`/${locale}/subjects/`)
      ? withSubjectVisitReturn(props.href, relationReturn, locale)
      : props.href;
    return <SubjectLink {...props} href={href} />;
  };
  const nonce = useRouter().options.ssr?.nonce;

  useEffect(() => {
    if (!subjectId) return;
    let load = personalLoad.current;
    if (!load || load.target !== currentPersonalTarget || load.transport !== personalTransport) {
      load = { target: currentPersonalTarget, transport: personalTransport, active: false };
      personalLoad.current = load;
      const invocationTransport = load.transport;
      let pending: Promise<ZoneSubjectPersonal>;
      try {
        pending = invocationTransport({
          data: {
            id: subjectId,
            locale,
            overview: view === 'overview',
            ...(subjectType ? { subjectType } : {}),
          },
        });
      } catch (error) {
        pending = Promise.reject(error);
      }
      void pending.then(
        (data) => {
          if (load?.active && personalLoad.current === load && desiredPersonalTarget.current === load.target)
            setPersonalObservation({ target: load.target, value: data });
        },
        () => {
          if (load?.active && personalLoad.current === load && desiredPersonalTarget.current === load.target)
            setPersonalObservation({
              target: load.target,
              value: { reader: defaultReader, verification: { sitekey: '', scriptUrl: '' } },
            });
        },
      );
    }
    load.active = true;
    return () => {
      if (load) load.active = false;
    };
  }, [subjectId, locale, view, subjectType, currentPersonalTarget, sessionObservation, personalTransport]);

  const overview = common?.overview;
  const page = useMemo(() => {
    const localPage = {
      ...outcome.page,
      document: zonePageDocument(outcome.page.zone.appearance, outcome.page.document as CompositionDocument),
    } as unknown as SubjectPageData;
    return overview ? corroborateZoneSubject(localPage, overview) : localPage;
  }, [outcome.page, overview]);

  if (!zone || !subjectId || !common) return <ErrorPage />;
  const type = common.type ?? {};
  const tabs = common.tabs ?? [];
  const relations = common.relations ?? {};
  const tabLabels = viewTabLabels();
  const base = zoneSubjectHref(locale, zone.id, subjectId);
  const mediaVisit =
    withZoneListReturn(zoneSubjectHref(locale, zone.id, subjectId, view), locale, listReturn?.href) +
    (location.hash.startsWith('video?') || location.hash.startsWith('media-') ? '#' + location.hash : '');
  const actions = (subject: SubjectActionsInput) => {
    const canonicalHref = subjectHref(
      { id: subject.id, label: subjectPageTitle(page, subject.locale) },
      subject.locale,
    ).href;
    if (!personal?.library)
      return renderSubjectActions({ id: subject.id, canonicalHref, verification: personal?.verification });
    return renderSubjectActions({
      panelTarget: subjectPageTitle(page, subject.locale),
      id: subject.id,
      canonicalHref,
      locale: subject.locale,
      returnTo,
      verification: personal.verification,
      library: (
        <SubjectLibrarySlot
          allowLike={subject.allowLike}
          presentation={subject.presentation}
          subject={{
            id: subject.id,
            type: subject.type,
            ...subjectSlotName(subjectFrame(page, subject.locale), subject.locale),
          }}
          locale={subject.locale}
          data={personal.library}
        />
      ),
    });
  };

  const siteName = zoneLabel(zone, locale)?.text ?? m.zone_home();
  const backHref =
    listReturn?.href ??
    (zone.navigation.some((entry) => entry.route === '') ? zoneReturnHref(locale, zone.id) : undefined);
  const backName = listReturn?.route ? zoneRouteHeading(listReturn.route, locale) : siteName;
  const fromAssets = listReturn && parseZoneVisit(listReturn.href, locale)?.selection?.asset;
  return (
    <ZoneShell
      zone={zone}
      locale={locale}
      subjectTitle={subjectPageTitle(page, locale)}
      {...(backHref
        ? {
            returnTo: {
              href: backHref,
              label: fromAssets
                ? m.zone_asset_return()
                : listReturn
                  ? m.zone_subject_return({ name: backName })
                  : siteName,
              parent: !listReturn,
            },
          }
        : {})}
    >
      <ZonePageSurface zone={zone} document={outcome.page.document as CompositionDocument}>
        {(document) => {
          const zonePage = { ...page, document };
          if (view === 'overview') {
            return (
              <SubjectPage
                page={zonePage}
                currentHref={mediaVisit}
                locale={locale}
                messages={subjectPageMessages()}
                reader={personal?.reader ?? defaultReader}
                readerPreferencesPending={!personal}
                {...(type.label ? { typeLabel: type.label } : {})}
                {...(type.ratio ? { ratio: type.ratio } : {})}
                relations={relations}
                link={subjectLink}
                tabs={tabs}
                tabLabels={tabLabels}
                base={base}
                zoneListReturn={listReturn?.href}
                geographyZone={zone.id}
                invitation={m.subject_empty()}
                actions={actions}
                bookActions={{
                  title: subjectPageTitle(page, locale),
                  footprintHref: session === 'signed-in' ? footprintTargetHref(locale, subjectId, 'add') : undefined,
                }}
                {...(personal?.verification ? { verification: personal.verification } : {})}
                {...(nonce !== undefined ? { nonce } : {})}
                renderJsonLd={false}
              />
            );
          }

          const frame = common.frame ?? subjectFrame(common.overview, locale);
          if (!frame) return <ErrorPage />;
          return (
            <SubjectViewPage
              page={zonePage}
              currentHref={view === 'gallery' ? mediaVisit : undefined}
              detailNavigation={
                view === 'details' || view === 'characters'
                  ? { base, locale, tabs, labels: tabLabels, zoneListReturn: listReturn?.href }
                  : undefined
              }
              detailIdentity={subjectDetailIdentity(common.overview, view)}
              subjectLabel={frame.title.text}
              locale={locale}
              messages={subjectPageMessages()}
              reader={personal?.reader ?? defaultReader}
              {...(type.label ? { typeLabel: type.label } : {})}
              {...(type.ratio ? { ratio: type.ratio } : {})}
              relations={relations}
              link={subjectLink}
              view={view}
              label={tabLabels.names[view]}
              frame={
                <SubjectFrame
                  frame={frame}
                  locale={locale}
                  link={subjectLink}
                  reader={personal?.reader ?? defaultReader}
                  coverLabels={{
                    withheld: m.subject_cover_withheld(),
                    reveal: m.subject_cover_reveal(),
                    credit: m.subject_cover_credit(),
                    via: m.subject_cover_via(),
                  }}
                  unlabelled={m.subject_value_unlabelled()}
                  {...(type.label ? { typeLabel: type.label } : {})}
                  {...(type.ratio ? { ratio: type.ratio } : {})}
                  tabs={tabs}
                  tabLabels={tabLabels}
                  view={view}
                  base={base}
                  zoneListReturn={listReturn?.href}
                  geographyZone={zone.id}
                />
              }
              {...(nonce !== undefined ? { nonce } : {})}
              renderJsonLd={false}
            />
          );
        }}
      </ZonePageSurface>
    </ZoneShell>
  );
}

export { ZoneSubjectPage };

export function ZoneSubjectRoute({
  data,
  id,
  subjectId,
  locale,
  credentialMode,
  view,
}: {
  data: ZoneSubjectRouteData;
  id: string;
  subjectId: string;
  locale: string;
  credentialMode?: ReadCredentialMode;
  view?: View;
}) {
  const { returnRoute } = data;
  const withdrawn = useDocumentWithdrawal(data.outcome);
  if (withdrawn)
    return (
      <RouteState
        heading={m.zone_preparing_heading()}
        message={m.zone_preparing_message()}
        onRetry={() => window.location.reload()}
      />
    );
  const pageView = view ?? 'overview';
  const target: ZonePageInput['target'] = {
    subject: subjectId,
    ...(pageView !== 'overview' ? { view: pageView } : {}),
  };
  return (
    <ZoneReadBoundary
      initial={data.outcome}
      request={{
        id,
        locale,
        target,
        ...(returnRoute === undefined ? {} : { returnRoute }),
        ...(credentialMode === undefined ? {} : { credentialMode }),
      }}
    >
      {(outcome) => <ZoneSubjectPage outcome={outcome} locale={locale} view={pageView} />}
    </ZoneReadBoundary>
  );
}
