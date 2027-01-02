import { SyncSelection } from '../account-sync/selection';
import { RecommendationPreferences } from '../feeds/recommendation-preferences';
import { useHostedDisplayAccess } from '../ai/hosted-access';
import { WatchesSection } from './watches';
import type { WatchManagementIO } from './watch-native';
import { MutedDiscussionsSection } from './muted-discussions';
import type { MutedDiscussionsIO } from './muted-discussions-native';
import {
  productionSettingsShellPort,
  useSettingsOperation,
  useSettingsOperationAdmission,
  useSettingsSession,
  useSettingsShell,
} from './adapters/shell';
import type { SettingsSessionObservation } from './ports/shell';
import { useQueryClient, type QueryClient, type QueryState } from '@tanstack/react-query';
import {
  Fragment,
  useState,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  useCallback,
  type ComponentType,
  type MouseEvent,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
} from 'react';
import { ArrowLeft, ChevronRightIcon, FileClock, Link2 } from 'lucide-react';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useAccounts } from './managed-account-capabilities';
import { pairingPrefix } from '../accounts/publishing/pairing';
import { SettingsViewer } from './settings-viewer';
import { useSettingsAmbient } from './adapters/ambient-view';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { m } from '../paraglide/messages.js';
import { sessionRecoveryLinks } from '../session/return-target';
import { getLocale } from '../paraglide/runtime.js';
import { ProfileSection } from './profile';
import { ReadingCard } from './reading-card';
import { BoundCollectionPrivacySection, BoundShelfPreferencesCard } from './adapters/library-view.tsx';
import { ReadingNavigation, SettingsNavigationProvider, useSettingsNavigationOwner } from './reading-navigation';
import { DisplayPreferences } from './display-preferences';
import { SearchPreferences } from './search-preferences';
import { RecordDefaults } from './record-defaults';
import { BrowserWritingPrivacy } from './browser-writing-privacy';
import { EditorPreferencesCard } from './editor-preferences-card';
import { confirmAccountPreferenceVersion } from '../editor/preference-version';
import { NotificationsCard } from './notifications';
import { notificationPreferenceTarget } from './notification-target';
import { PublicViewsSection } from './public-views';
import type { NativePreferenceFailure, SettingsPage } from './preferences';
import { preferenceRetryDeadline } from './ports/ambient';
import { VerificationSection } from './verification';
import { observeVerificationRead, verificationQueryKey } from './verification-recovery';
import { AccountSafetyCard, AccountSafetySection } from './account-safety';
import { accountSafetyLinks } from './account-safety-links';
import { GameSaveSettings } from './game-save-settings';
import { TrashPanel } from './trash';
import { AccountDataExport } from './account-data-export';
import { PaymentMethodsLink } from './payment-methods-link';
import { ContributionProgressSettings } from '../features/engagement/progression-settings';
import {
  SectionsNavigation,
  SettingsReviewLinks,
  VisibilityNavigation,
  selectedSettingsSection,
  settingsSections,
  type SettingsSection,
  type SettingsWorkspaceProps,
} from './sections-navigation';
import { ManagedAccountDetail } from './managed-account-detail';
import { managedAccountTarget, managedAccountsBackHref } from './managed-account-detail-read';
import { saveNotifications, savePreferences } from './actions';
import { readMountedPreferences } from './mounted-preferences';
import type { ReadingIO } from './reading-preferences';
import type { NotificationEditorIO } from './notification-recovery';
import { SettingsSessionContext, useSettingsSessionOwner } from './settings-session-owner';
import { isWatchReturnReceipt, type WatchReturnReceipt } from './watch-controller';
import {
  readSettingsWatchReturn,
  settingsWatchReturnCarrier,
  settingsWatchReturnKey,
  withoutSettingsWatchReturn,
} from './settings-return';
import { SettingsReturnProvider, useSettingsProfileReturn, type SettingsSectionFocus } from './settings-return-context';
import type { SettingsContentPort } from './ports/content';

type PreferenceProjection = Pick<Extract<SettingsPage, { preferences: unknown }>, 'preferences' | 'page'>;

type PreferenceIO = {
  read: typeof readMountedPreferences;
  saveReading: (input: Parameters<ReadingIO['save']>[0], csrfToken: string) => ReturnType<ReadingIO['save']>;
  saveNotifications: (
    input: Parameters<NotificationEditorIO['save']>[0],
    csrfToken: string,
  ) => ReturnType<NotificationEditorIO['save']>;
};

function accountsDirectoryHref(href: string) {
  const url = new URL(managedAccountsBackHref(href), 'https://rezics.local');
  return url.pathname.replace(/\/settings\/?$/, '/accounts') + url.search;
}

export function ManagedAccountSelectionUnavailable({
  backHref,
  onBack,
}: {
  backHref: string;
  onBack?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  return (
    <ContentSection className="min-w-0 max-w-full">
      <ContentSectionHeader className="min-w-0">
        <a
          className={cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start')}
          href={backHref}
          onClick={onBack}
        >
          {m.managed_back()}
        </a>
        <ContentSectionTitle>
          <h2 id="settings-account-heading">{m.managed_detail_title()}</h2>
        </ContentSectionTitle>
      </ContentSectionHeader>
      <ContentSectionBody>
        <p role="status">{m.settings_managed_navigation_unavailable()}</p>
      </ContentSectionBody>
    </ContentSection>
  );
}

const nativePreferences: PreferenceIO = {
  read: readMountedPreferences,
  saveReading: (data, token) => savePreferences({ data, headers: { 'X-CSRF-Token': token } }),
  saveNotifications: (data, token) => saveNotifications({ data, headers: { 'X-CSRF-Token': token } }),
};

/** Every callback belongs to one mounted viewer, including recovery reads and late receipts. */
export function accountPreferenceIO(
  accountId: string,
  credential: () => string | null,
  confirmed: (version: number) => void,
  transport: PreferenceIO = nativePreferences,
  readCurrent: () => boolean = () => !!credential(),
  observe?: (projection: PreferenceProjection) => void,
): {
  reading: ReadingIO;
  shelf: ReadingIO;
  editor: ReadingIO;
  notifications: NotificationEditorIO & { confirmed: (version: number) => void };
} {
  let pending: { request: Promise<SettingsPage>; signal: AbortSignal | undefined } | undefined;
  const read = async (signal?: AbortSignal) => {
    if (signal?.aborted || !readCurrent()) throw new Error('Settings viewer unavailable');
    // Quick section changes can share one account GET. A completed write always needs a subsequent read.
    const token = credential();
    if (!pending || pending.signal?.aborted) {
      const expected = token ? { expectedReader: accountId, expectedCredential: token } : undefined;
      pending = { request: transport.read(signal, expected), signal };
    }
    const current = pending;
    let page: SettingsPage;
    try {
      page = await current.request;
    } finally {
      if (pending === current) pending = undefined;
    }
    if (signal?.aborted || !readCurrent() || token !== credential() || (page.signedIn && page.accountId !== accountId))
      throw new Error('Settings viewer changed');
    // A shared revision alone cannot authorize a sibling form. Reuse only the current GET's own values and advice.
    if (
      'preferences' in page &&
      page.preferences.advice?.allowedActions.read.allowed &&
      Number.isSafeInteger(page.preferences.version)
    ) {
      observe?.({
        preferences: page.preferences,
        ...(page.notifications && page.page?.version === page.preferences.version ? { page: page.page } : {}),
      });
    }
    return page;
  };
  const notify = (version: number) => {
    if (readCurrent()) confirmed(version);
  };
  const settled = () => {
    pending = undefined;
  };
  const save: ReadingIO['save'] = async (input) => {
    const token = credential();
    if (!token) return { ok: false, reason: 'forbidden' };
    const result = await transport.saveReading(input, token).finally(settled);
    if (credential() !== token) throw new Error('Settings viewer changed');
    return result;
  };
  const reading = { read, save };
  return {
    reading,
    shelf: reading,
    editor: reading,
    notifications: {
      read,
      confirmed: notify,
      save: async (input) => {
        const token = credential();
        if (!token) return { ok: false, reason: 'forbidden' };
        const result = await transport.saveNotifications(input, token).finally(settled);
        if (credential() !== token) throw new Error('Settings viewer changed');
        return result;
      },
    },
  };
}

function SettingsRecovery({
  state = 'unavailable',
  failure,
  retryAt,
  pending,
  onRetry,
  children,
}: {
  state?: 'closed' | 'preparing' | 'unavailable';
  failure?: NativePreferenceFailure;
  retryAt: number;
  pending: boolean;
  onRetry: MouseEventHandler<HTMLButtonElement>;
  children?: ReactNode;
}) {
  const ambient = useSettingsAmbient();
  const [, tick] = useState(0);
  const remaining = Math.max(0, retryAt - ambient.now());
  const seconds = Math.ceil(remaining / 1000);
  useEffect(() => {
    if (!remaining) return;
    const timer = ambient.timer.schedule(() => tick((value) => value + 1), remaining % 1000 || 1000);
    return () => timer.cancel();
  }, [ambient, remaining]);
  return (
    <div className="flex min-w-0 flex-col items-start gap-x-6 gap-y-3 rounded-xl border p-4 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <p
          role="alert"
          className="scroll-mt-20 font-medium"
          data-response-status={failure?.status ?? ''}
          data-response-code={failure?.code ?? ''}
          data-retry-after={failure?.retryAfter}
        >
          {pending
            ? m.status_retrying()
            : state === 'closed'
              ? m.settings_closed_text()
              : state === 'preparing'
                ? m.settings_preparing_title()
                : m.settings_unavailable_title()}
        </p>
        {seconds > 0 && !pending && (
          <p role="timer" className="text-muted-foreground tabular-nums">
            {m.settings_retry_available_in({
              duration: new Intl.NumberFormat(getLocale(), {
                style: 'unit',
                unit: 'second',
                unitDisplay: 'long',
              }).format(seconds),
            })}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button
          type="button"
          className="ui-control min-h-11"
          variant={remaining > 0 || pending ? 'outline' : 'default'}
          disabled={remaining > 0 || pending}
          onClick={onRetry}
        >
          {m.settings_retry()}
        </Button>
        {children}
      </div>
    </div>
  );
}

type SectionSelection = {
  id: SettingsSection['id'];
  input: NonNullable<SettingsSectionFocus>;
  search: string;
  origin: Element | null;
};

/** Keep visited editors and command identities alive, while excluding inactive jobs from focus and reading. */
function RetainedSettingsPanel({
  id,
  selected,
  selection,
  children,
}: {
  id: SettingsSection['id'];
  selected: boolean;
  selection: SectionSelection | null;
  children: ReactNode;
}) {
  // Notification forms must exist in the first HTML for no-JavaScript save; other jobs stay lazy.
  const [visited, setVisited] = useState(selected || id === 'notifications');
  const hydrated = useSettingsHydrated();
  const panel = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  if (selected && !visited) setVisited(true);
  useLayoutEffect(() => {
    const root = panel.current;
    if (!root || !selected || selection?.input !== 'keyboard') return;
    const active = root.ownerDocument.activeElement;
    if (active !== selection.origin && active !== root.ownerDocument.body && !root.contains(active)) return;
    const returned = root.querySelector<HTMLElement>('[data-settings-return-focus]');
    const remembered = returned ?? lastFocus.current;
    returned?.removeAttribute('data-settings-return-focus');
    if (
      remembered &&
      root.contains(remembered) &&
      !remembered.closest('[hidden], [inert], [aria-disabled="true"]') &&
      !remembered.matches(':disabled')
    ) {
      remembered.focus();
      if (root.ownerDocument.activeElement === remembered) return;
    }
    const heading = root.querySelector<HTMLElement>('h2') ?? root;
    heading.tabIndex = -1;
    heading.focus();
  }, [selected, selection]);
  if (!selected && !visited) return null;
  const inactive = hydrated && !selected;
  return (
    <div
      ref={panel}
      data-settings-panel={id}
      hidden={inactive}
      inert={inactive}
      onFocusCapture={(event) => {
        if (!(event.target instanceof HTMLElement)) return;
        event.currentTarget
          .querySelector('[data-settings-return-focus]')
          ?.removeAttribute('data-settings-return-focus');
        lastFocus.current = event.target;
      }}
    >
      {children}
    </div>
  );
}

/** The Settings route owns the one-shot browser-history locator for a disclosed watch visit. */
export function SettingsWatchesOwner({
  active = true,
  io,
  mutedDiscussionsIO,
  initialReturn,
}: {
  active?: boolean;
  io?: WatchManagementIO | undefined;
  mutedDiscussionsIO?: MutedDiscussionsIO | undefined;
  initialReturn?: WatchReturnReceipt | null;
}) {
  const location = useLocation();
  const navigation = useSettingsNavigationOwner();
  const profileReturn = useSettingsProfileReturn();
  const [localReturn] = useState(() =>
    initialReturn !== undefined
      ? { receipt: initialReturn, present: false }
      : typeof globalThis.window === 'undefined'
        ? { receipt: null, present: false }
        : readSettingsWatchReturn(window.history.state),
  );
  useLayoutEffect(() => {
    if (localReturn.present && typeof globalThis.window !== 'undefined') {
      window.history.replaceState(withoutSettingsWatchReturn(window.history.state), '', window.location.href);
    }
  }, [localReturn]);
  const visitWatchTarget = useCallback(
    (receipt: WatchReturnReceipt, href: string) => {
      if (typeof globalThis.window === 'undefined') return true;
      const current = globalThis.window.location;
      let target: URL;
      try {
        if (!href.startsWith('/') || href.startsWith('//')) return false;
        target = new URL(href, current.origin);
      } catch {
        return false;
      }
      if (target.origin !== current.origin || !isWatchReturnReceipt(receipt)) return false;
      const carrier = settingsWatchReturnCarrier(receipt, profileReturn?.capture() ?? null);
      if (!carrier) return false;
      const commit = () => {
        const state = withoutSettingsWatchReturn(window.history.state);
        state[settingsWatchReturnKey] = carrier;
        window.history.replaceState(state, '', window.location.href);
      };
      return navigation?.prepareDeparture(location.pathname, target.pathname, commit) ?? (commit(), true);
    },
    [location.pathname, navigation, profileReturn],
  );
  // Keep both inventories mounted when the reader explicitly switches between the two anchors.
  const mutedFirst = location.hash === 'muted-discussions';
  const watches = (
    <WatchesSection
      key="watches"
      active={active}
      io={io}
      initialReturn={localReturn.receipt}
      onVisitTarget={visitWatchTarget}
    />
  );
  const muted = <MutedDiscussionsSection key="muted" io={mutedDiscussionsIO} requested={mutedFirst} />;
  return (
    <div className="space-y-6 has-[[data-slot=selection-bar]]:pb-36">
      {mutedFirst ? [muted, watches] : [watches, muted]}
    </div>
  );
}

function SettingsSections({
  header,
  page,
  csrfToken,
  Workspace,
  watchesIO,
  mutedDiscussionsIO,
  preferenceIO,
  content,
  watchReturn = null,
  profileReturn = null,
  ShelfCard = BoundShelfPreferencesCard,
  PrivacySection = BoundCollectionPrivacySection,
}: {
  header: RefObject<HTMLElement | null>;
  page: Extract<SettingsPage, { signedIn: true }> & { accountId: string };
  csrfToken: string | null;
  Workspace?: ComponentType<SettingsWorkspaceProps> | undefined;
  watchesIO?: WatchManagementIO | undefined;
  mutedDiscussionsIO?: MutedDiscussionsIO | undefined;
  preferenceIO: PreferenceIO;
  content: SettingsContentPort;
  watchReturn?: WatchReturnReceipt | null;
  profileReturn?: import('./settings-return').ProfileReturnSnapshot | null;
  ShelfCard?: typeof BoundShelfPreferencesCard;
  PrivacySection?: typeof BoundCollectionPrivacySection;
}) {
  const { PageHeading } = useSettingsShell();
  const { PublishingSettings, PresenceSettings } = useAccounts();
  const drafts = useSettingsNavigationOwner();
  const hydrated = useSettingsHydrated();
  const collectionsAdmission = useSettingsOperationAdmission('account.collections');
  const collectionsAdmitted = collectionsAdmission === 'available';
  const verificationAdmitted = useSettingsOperation('agent_verification.request');
  const gameSavesPanel = useRef<HTMLDetailsElement>(null);
  const [trashVisit, setTrashVisit] = useState(1);
  function openGameSaves() {
    const panel = gameSavesPanel.current;
    if (!panel) return;
    panel.open = true;
    panel.querySelector('summary')?.focus();
    panel.scrollIntoView({ block: 'center' });
  }
  const gameSavesAdmitted = useSettingsOperation('game_save.read');
  const { subject: verificationAccountId } = useSettingsSession();
  const queryClient = useQueryClient();
  // The shared operation hook observes the enrolled viewer exposure used by these sections.
  const observeVerification = useCallback(
    (changed: () => void) => observeVerificationRead(queryClient, verificationAccountId, changed),
    [queryClient, verificationAccountId],
  );
  const verification = useSyncExternalStore(
    observeVerification,
    () => (verificationAccountId ? queryClient.getQueryState(verificationQueryKey(verificationAccountId)) : undefined),
    serverSessionRead,
  );
  const acceptRequests = verificationAdmitted && verification?.error?.message !== 'rezics-platform-closed';
  const location = useLocation();
  const router = useRouter();
  const [selection, setSelection] = useState<SectionSelection | null>(null);
  const [version, setVersion] = useState('preferences' in page ? page.preferences.version : 0);
  const [observed, setObserved] = useState<PreferenceProjection>();
  const latest =
    observed?.preferences.version === version && 'preferences' in page && version > page.preferences.version
      ? observed
      : undefined;
  const owner = useSettingsSessionOwner(csrfToken, page.accountId)!;
  const hostedLabel = useHostedDisplayAccess(page.accountId, hydrated && owner.isCurrent())
    ? m.settings_display_ai_hosted({ option: m.ai_hosted_title() })
    : undefined;
  const [io] = useState(() => {
    return accountPreferenceIO(
      page.accountId,
      owner.credential,
      (next) => {
        confirmAccountPreferenceVersion(queryClient, page.accountId, next);
        setVersion((current) => Math.max(current, next));
      },
      preferenceIO,
      owner.readCurrent,
      (next) =>
        setObserved((previous) =>
          previous &&
          (previous.preferences === next.preferences || previous.preferences.version > next.preferences.version)
            ? previous
            : next,
        ),
    );
  });
  const notificationError = new URL(location.publicHref, 'https://rezics.local').searchParams.has('notificationError');
  const requestedManagedTarget = managedAccountTarget(location.publicHref);
  // Native management GET independently authorizes direct selections; URL identity grants no access.
  const managedTarget = requestedManagedTarget ?? undefined;
  const managedSelectionUnavailable = requestedManagedTarget !== undefined && managedTarget === undefined;
  const managedBackHref = accountsDirectoryHref(location.publicHref);
  const returnToManagedDirectory: MouseEventHandler<HTMLAnchorElement> = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    void router.navigate({ href: managedBackHref, hashScrollIntoView: false });
  };
  useEffect(() => {
    if (owner.readCurrent() && 'preferences' in page)
      setVersion((current) => Math.max(current, page.preferences.version));
  }, [page, owner]);
  const sections = settingsSections({
    notifications: 'preferences' in page,
    verification: !!verificationAccountId,
    readingState: 'preferences' in page ? undefined : page.state,
  });
  // A fragment is never sent to the server. Wait for hydration before applying it to the shared HTML.
  const hash = hydrated ? new URL(location.publicHref, 'https://rezics.local').hash.slice(1) : '';
  const notificationTarget = hydrated ? notificationPreferenceTarget(location.publicHref) : undefined;
  const current = selectedSettingsSection(
    sections,
    hash.startsWith(pairingPrefix) ? 'publishing' : hash,
    hydrated && requestedManagedTarget !== undefined,
  );
  const selected = current.id;
  useLayoutEffect(() => {
    if (hash !== 'shelf' || selected !== 'shelf') return;
    const heading = document.getElementById('settings-shelf-heading');
    if (!heading) return;
    const frame = requestAnimationFrame(() => {
      if (!heading.isConnected || heading.closest('[hidden], [inert]')) return;
      if (document.activeElement !== document.body && document.activeElement !== heading) return;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, selected, location.state.__TSR_key]);
  // Only a deliberate selection can claim focus. History and access changes never replay an old activation.
  const activeSelection = selection?.id === selected && selection.search === location.searchStr ? selection : null;
  useLayoutEffect(() => {
    setSelection((request) => (request?.id === selected && request.search === location.searchStr ? request : null));
  }, [selected, location.searchStr, location.state.__TSR_key]);
  function selectSection(id: SettingsSection['id'], event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (!owner.readCurrent()) return;
    setSelection({
      id,
      input: event.detail === 0 ? 'keyboard' : 'pointer',
      search: location.searchStr,
      origin: event.currentTarget.ownerDocument.activeElement,
    });
    if (id === selected && hash === id) return;
    void router.navigate({
      unsafeRelative: 'path',
      hash: id,
      search: true,
      resetScroll: id !== selected && event.detail !== 0,
      hashScrollIntoView: false,
    });
  }
  const ambient = useSettingsAmbient();
  const failure = 'failure' in page ? page.failure : undefined;
  const [retrying, setRetrying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The router can reuse an identical failure after another read. Each response owns one delay across panels.
  const retryAt = useMemo(
    () => preferenceRetryDeadline(failure?.retryAfter, ambient.now()),
    [ambient, failure, attempt],
  );
  const retryPanel = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const panel = retryPanel.current;
    if (!panel) return;
    if (panel.hidden || !panel.isConnected) {
      retryPanel.current = null;
      return;
    }
    if (retrying) return;
    retryPanel.current = null;
    if (panel.ownerDocument.activeElement !== panel.ownerDocument.body) return;
    const target =
      panel.querySelector<HTMLElement>('[role="alert"]') ??
      panel.querySelector<HTMLElement>(
        '#settings-editor-heading, #settings-reading-heading, #settings-shelf-heading, #settings-notifications-heading',
      );
    if (target) {
      target.tabIndex = -1;
      target.focus();
    }
  }, [selected, retrying]);
  const retrySettings: MouseEventHandler<HTMLButtonElement> = async (event) => {
    if (!owner.readCurrent() || retrying || retryAt > ambient.now()) return;
    retryPanel.current = event.currentTarget.closest<HTMLElement>('[data-settings-panel]');
    setRetrying(true);
    try {
      await router.invalidate();
      setAttempt((value) => value + 1);
    } finally {
      setRetrying(false);
    }
  };
  const recovery = { retryAt, pending: retrying, onRetry: retrySettings };
  // Only a matched website read can name the person managing a different account.
  const viewer =
    owner.readCurrent() && owner.subject === page.accountId && page.renameAccount?.accountId === page.accountId
      ? page.renameAccount
      : undefined;
  const panels: Record<SettingsSection['id'], ReactNode> = {
    reading: (
      <section id="reading" aria-labelledby="settings-reading-heading" className="scroll-mt-20">
        {'preferences' in page ? (
          <ReadingNavigation csrfToken={csrfToken}>
            <ReadingCard
              active={selected === 'reading'}
              initial={latest?.preferences ?? page.preferences}
              version={version}
              csrfToken={csrfToken}
              io={io.reading}
              onVersionChange={io.notifications.confirmed}
            />
          </ReadingNavigation>
        ) : (
          <ContentSection>
            <ContentSectionHeader>
              <ContentSectionTitle>
                <h2 id="settings-reading-heading">{m.settings_reading_heading()}</h2>
              </ContentSectionTitle>
            </ContentSectionHeader>
            <ContentSectionBody>
              <SettingsRecovery state={page.state} failure={page.failure} {...recovery}>
                <a
                  href="#display"
                  onClick={(event) => selectSection('display', event)}
                  className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 md:hidden"
                >
                  {m.settings_display_heading()}
                </a>
              </SettingsRecovery>
            </ContentSectionBody>
          </ContentSection>
        )}
      </section>
    ),
    display: (
      <div id="display" className="scroll-mt-6 space-y-6">
        <DisplayPreferences hostedLabel={hostedLabel} />
        {'preferences' in page ? (
          <EditorPreferencesCard
            initial={latest?.preferences ?? page.preferences}
            version={version}
            io={io.editor}
            onVersionChange={io.notifications.confirmed}
          />
        ) : (
          <ContentSection>
            <ContentSectionHeader>
              <ContentSectionTitle>
                <h2>{m.editor_preferences_heading()}</h2>
              </ContentSectionTitle>
            </ContentSectionHeader>
            <ContentSectionBody>
              <SettingsRecovery state={page.state} failure={page.failure} {...recovery} />
            </ContentSectionBody>
          </ContentSection>
        )}
      </div>
    ),
    feeds: (
      <section id="feeds" aria-labelledby="settings-feeds-heading" className="scroll-mt-20">
        <ContentSection>
          <ContentSectionHeader>
            <ContentSectionTitle>
              <h2 id="settings-feeds-heading" tabIndex={-1}>
                {m.settings_feed_recommendations()}
              </h2>
            </ContentSectionTitle>
          </ContentSectionHeader>
          <ContentSectionBody>
            {selected === 'feeds' && owner.readCurrent() && (
              <RecommendationPreferences owner={page.accountId} isCurrent={owner.readCurrent} />
            )}
          </ContentSectionBody>
        </ContentSection>
      </section>
    ),
    shelf: (
      <section id="shelf" aria-labelledby="settings-shelf-heading" className="scroll-mt-20">
        {'preferences' in page ? (
          <ShelfCard
            active={selected === 'shelf'}
            initial={latest?.preferences ?? page.preferences}
            version={version}
            csrfToken={csrfToken}
            io={io.shelf}
            onVersionChange={io.notifications.confirmed}
          />
        ) : (
          <ContentSection>
            <ContentSectionHeader>
              <ContentSectionTitle>
                <h2 id="settings-shelf-heading" tabIndex={-1}>
                  {m.settings_shelf_heading()}
                </h2>
              </ContentSectionTitle>
            </ContentSectionHeader>
            <ContentSectionBody>
              <SettingsRecovery state={page.state} failure={page.failure} {...recovery} />
            </ContentSectionBody>
          </ContentSection>
        )}
      </section>
    ),
    search: <SearchPreferences />,
    notifications:
      'preferences' in page ? (
        <section id="notifications" aria-label={m.inbox_notification_preferences()} className="scroll-mt-20">
          {page.page && page.notifications ? (
            <NotificationsCard
              active={selected === 'notifications'}
              key={csrfToken}
              initial={latest?.page ?? page.page}
              version={version}
              csrfToken={csrfToken}
              io={io.notifications}
              action={location.publicHref.split(/[?#]/, 1)[0]!}
              initialFailed={notificationError}
              focusKind={selection ? undefined : notificationTarget}
              onOpenWatches={(event) => selectSection('watches', event)}
              onVersionChange={io.notifications.confirmed}
            />
          ) : (
            <ContentSection>
              <ContentSectionHeader>
                <ContentSectionTitle>
                  <h2 id="settings-notifications-heading">{m.settings_notifications_heading()}</h2>
                </ContentSectionTitle>
              </ContentSectionHeader>
              <ContentSectionBody>
                <SettingsRecovery {...recovery} />
              </ContentSectionBody>
            </ContentSection>
          )}
        </section>
      ) : null,
    watches: (
      <SettingsWatchesOwner
        active={selected === 'watches'}
        io={watchesIO}
        mutedDiscussionsIO={mutedDiscussionsIO}
        initialReturn={watchReturn}
      />
    ),
    privacy: (
      <div className="space-y-6">
        {PresenceSettings && owner.isCurrent() && <PresenceSettings key={page.accountId} accountId={page.accountId} />}
        {'preferences' in page && (
          <RecordDefaults
            version={version}
            active={selected === 'privacy'}
            initial={latest?.preferences ?? page.preferences}
            io={io.shelf}
            enabled={
              !!csrfToken &&
              owner.isCurrent() &&
              (latest?.preferences ?? page.preferences).advice?.allowedActions.update.allowed === true
            }
            onVersionChange={io.notifications.confirmed}
          />
        )}
        <BrowserWritingPrivacy />
        <PrivacySection />
      </div>
    ),
    publishing: PublishingSettings && <PublishingSettings owner={owner} fragment={hash} />,
    verification: (
      <section id="verification" aria-label={m.settings_verification_heading()} className="scroll-mt-20" tabIndex={-1}>
        <VerificationSection admitted={acceptRequests} />
      </section>
    ),
    profile: (
      <section id="profile" aria-label={m.settings_profile_heading()} className="scroll-mt-20">
        <Link
          to="/my/paths"
          className="inline-flex ui-control items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          <Link2 aria-hidden="true" className="size-4" />
          {m.paths_heading()}
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </Link>
        <ProfileSection content={content} />
      </section>
    ),
    'public-activity': (
      <section id="public-activity" aria-label={m.settings_public_activity_heading()} className="scroll-mt-20">
        <PublicViewsSection mediaFailure={content.mediaFailure} />
      </section>
    ),
    account: (
      <section id="account" aria-labelledby="settings-account-heading" className="scroll-mt-6 space-y-6">
        {managedTarget !== undefined ? (
          <ManagedAccountDetail
            accountId={managedTarget}
            viewer={viewer}
            backHref={managedBackHref}
            onBack={returnToManagedDirectory}
            initials={content.initials}
            mediaFailure={content.mediaFailure}
          />
        ) : managedSelectionUnavailable ? (
          <ManagedAccountSelectionUnavailable backHref={managedBackHref} onBack={returnToManagedDirectory} />
        ) : (
          <AccountSafetySection
            state="signed-in"
            accountId={page.accountId}
            securityHref={page.securityHref}
            renameAccount={page.renameAccount ?? null}
            csrfToken={csrfToken}
            onReload={() => window.location.reload()}
          >
            {selected === 'account' && (
              <>
                <PaymentMethodsLink />
                <ContributionProgressSettings
                  accountId={page.accountId}
                  csrfToken={csrfToken}
                  requested={hash === 'contribution-progress'}
                />
                {gameSavesAdmitted && owner.isCurrent() && (
                  <GameSaveSettings
                    owner={owner}
                    disclosure={gameSavesPanel}
                    trashLink={
                      <Link
                        to="/settings"
                        hash="trash"
                        preload={false}
                        className="ui-control inline-flex items-center text-sm font-medium underline underline-offset-4"
                        onClick={(event) => {
                          if (!owner.isCurrent()) event.preventDefault();
                          else if (
                            hash === 'trash' &&
                            !event.altKey &&
                            !event.ctrlKey &&
                            !event.metaKey &&
                            !event.shiftKey &&
                            event.button === 0
                          ) {
                            event.preventDefault();
                            setTrashVisit((visit) => visit + 1);
                          }
                        }}
                      >
                        {m.trash_title()}
                      </Link>
                    }
                  />
                )}
              </>
            )}
            {selected === 'account' && owner.isCurrent() && (
              <Link
                to="/my/withdrawn-proposals"
                preload={false}
                onClick={(event) => {
                  if (!owner.isCurrent()) event.preventDefault();
                }}
                className="flex ui-control w-full items-center gap-2 border-t pt-3 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                <FileClock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                {m.proposal_recovery_find()}
                <ChevronRightIcon aria-hidden className="ms-auto size-4 shrink-0 rtl:rotate-180" />
              </Link>
            )}
            {selected === 'account' && owner.isCurrent() && (
              <Fragment key={page.accountId}>
                <SyncSelection owner={page.accountId} openGameSaves={gameSavesAdmitted ? openGameSaves : undefined} />
                <TrashPanel owner={owner} requested={hash === 'trash' ? trashVisit : 0} />
              </Fragment>
            )}
            {selected === 'account' && <AccountDataExport owner={owner} securityHref={page.securityHref} />}
          </AccountSafetySection>
        )}
      </section>
    ),
  };
  // A managed selection has its own in-page return which retains the directory query.
  const back = (requestedManagedTarget === undefined || (hydrated && selected !== 'account')) && (
    <Link
      to="/accounts"
      preload={false}
      className="inline-flex ui-control items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
      {m.managed_back()}
    </Link>
  );
  const navigation = (
    <>
      {back && <div className="mb-3 border-b border-border pb-2">{back}</div>}
      <SectionsNavigation
        sections={sections}
        selected={selected}
        onSelect={selectSection}
        admission={collectionsAdmission}
      />
    </>
  );
  return (
    <SettingsReturnProvider initialProfile={profileReturn} sectionFocus={activeSelection?.input ?? null}>
      <header ref={header} tabIndex={-1} className="min-w-0 scroll-mt-20 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <PageHeading>{m.settings_heading()}</PageHeading>
          {hydrated && Workspace && (
            <Workspace
              current={current.label}
              sections={sections}
              onSelect={selectSection}
              isCurrent={owner.readCurrent}
              scope={{
                personal: managedTarget === undefined && !managedSelectionUnavailable,
                assistantSetup: !!accountSafetyLinks(page.securityHref),
                hostedLabel,
                shelf: 'preferences' in page,
                presence: !!PresenceSettings,
                notificationKinds: 'preferences' in page ? (page.page?.kinds.map(({ kind }) => kind) ?? []) : [],
                inventory: collectionsAdmitted,
                gameSaves: gameSavesAdmitted && owner.isCurrent(),
              }}
            >
              {navigation}
            </Workspace>
          )}
        </div>
        {(selected !== 'account' || managedSelectionUnavailable) && (
          <SettingsViewer accountId={page.accountId} handle={viewer?.handle?.trim()} />
        )}
        {hydrated && Workspace && (
          <VisibilityNavigation sections={sections} selected={selected} onSelect={selectSection} />
        )}
        {hydrated && drafts ? (
          <SettingsReviewLinks drafts={drafts} sections={sections} selected={selected} onSelect={selectSection} />
        ) : null}
      </header>
      {!hydrated ? (
        <nav aria-label={m.settings_sections_label()} className="flex flex-wrap items-center gap-x-4">
          {back}
          {sections
            .filter(({ id }) => id === selected || id === 'notifications' || id === 'account')
            .map(({ id, label }) => (
              <a
                className="inline-flex ui-control items-center text-sm underline underline-offset-4"
                key={id}
                href={`#${id}`}
              >
                {label}
              </a>
            ))}
        </nav>
      ) : !Workspace ? (
        <nav aria-label={m.settings_sections_label()}>{navigation}</nav>
      ) : null}
      <div
        className={cn(
          'min-w-0 space-y-6 [&_h2]:scroll-mt-20 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:wrap-anywhere',
          // With scripts off, native fragment navigation reveals one panel. Older browsers can read them all.
          !hydrated &&
            '[&:not(:has(:target))>:not(:first-child)]:hidden [&:has(:target)>:not(:target):not(:has(:target))]:hidden',
        )}
      >
        {sections.map(({ id }) => (
          <RetainedSettingsPanel
            key={id}
            id={id}
            selected={id === selected}
            selection={id === selected ? activeSelection : null}
          >
            {panels[id]}
          </RetainedSettingsPanel>
        ))}
        {!hydrated ? (
          <section id="account" aria-labelledby="settings-account-heading" className="scroll-mt-20">
            {requestedManagedTarget !== undefined ? (
              <ManagedAccountSelectionUnavailable backHref={managedBackHref} />
            ) : (
              <AccountSafetyCard
                state="signed-in"
                accountId={page.accountId}
                securityHref={page.securityHref}
                csrfToken={csrfToken}
                onReload={() => window.location.reload()}
              />
            )}
          </section>
        ) : null}
      </div>
    </SettingsReturnProvider>
  );
}

const subscribeHydration = () => () => {};
function useSettingsHydrated() {
  return useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
}
const serverSessionRead = () => undefined;
const sessionRetries = new WeakMap<QueryClient, Promise<void>>();

/** Coalesce the deliberate native session read and the subsequent guarded page reload. */
export function retrySettingsSession(client: QueryClient, invalidate: () => Promise<unknown>): Promise<void> {
  const pending = sessionRetries.get(client);
  if (pending) return pending;
  const retry = productionSettingsShellPort
    .refreshSession(client)
    .then((session) => {
      // Unavailable or identity-less responses cannot authorize another private page read.
      if (session.state === 'unavailable' || (session.state === 'signed-in' && !session.subject)) return;
      return invalidate();
    })
    .then(() => {})
    .finally(() => sessionRetries.delete(client));
  sessionRetries.set(client, retry);
  return retry;
}

/** The same fallback is used by the page and illustrative isolated recovery stories. */
export function SettingsSessionRecovery({
  state,
  sessionRead,
  retrying = false,
  retryFailed = false,
  managedBackHref,
  onRetry,
  editorPreferences,
}: {
  state: SettingsSessionObservation['state'];
  sessionRead?: Pick<QueryState, 'status' | 'fetchStatus'> | undefined;
  retrying?: boolean;
  retryFailed?: boolean;
  managedBackHref?: string | undefined;
  onRetry: () => void;
  editorPreferences?: ReactNode;
}) {
  const failed = retryFailed || state === 'unavailable' || sessionRead?.status === 'error';
  const retryable = failed || retrying || state !== 'unknown';
  const pending = retrying || sessionRead?.fetchStatus === 'fetching' || !retryable;
  return (
    <div className="space-y-3">
      <p role="status" aria-busy={pending} className="text-sm text-muted-foreground">
        {retrying ? m.status_retrying() : failed ? m.settings_session_unavailable() : m.settings_sections_loading()}
      </p>
      {retryable ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="ui-control text-start"
            disabled={pending}
            onClick={onRetry}
          >
            {m.settings_retry()}
          </Button>
          {failed && !pending && (
            <a
              className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}
              href={sessionRecoveryLinks(`/${getLocale()}/settings`).signInHref}
            >
              {m.account_sign_in()}
            </a>
          )}
        </div>
      ) : null}
      {managedBackHref ? (
        <section id="account" aria-labelledby="settings-account-heading" className="scroll-mt-6">
          <ManagedAccountSelectionUnavailable backHref={managedBackHref} />
        </section>
      ) : null}
      <div id="display" className="scroll-mt-20">
        <DisplayPreferences />
        {editorPreferences}
      </div>
      <SearchPreferences />
    </div>
  );
}

/** Local browser choices remain available after the account session ends. */
export function SignedOutSettings({
  returnTo,
  SignInPrompt,
  editorPreferences,
}: {
  returnTo: string;
  SignInPrompt: SettingsContentPort['SignInPrompt'];
  editorPreferences?: ReactNode;
}) {
  return (
    <div className="space-y-8">
      <AccountSafetyCard state="signed-out" returnTo={returnTo} SignInPrompt={SignInPrompt} />
      <div id="display" className="scroll-mt-20">
        <DisplayPreferences />
        {editorPreferences}
      </div>
      <SearchPreferences />
    </div>
  );
}

function OwnedSettingsPage({
  page,
  csrfToken,
  preferenceIO,
  Workspace,
  watchesIO,
  mutedDiscussionsIO,
  content,
  recovery,
  ShelfCard = BoundShelfPreferencesCard,
  PrivacySection = BoundCollectionPrivacySection,
}: {
  page: Extract<SettingsPage, { signedIn: true }> & { accountId: string };
  csrfToken: string | null;
  preferenceIO: PreferenceIO;
  Workspace?: ComponentType<SettingsWorkspaceProps> | undefined;
  watchesIO?: WatchManagementIO | undefined;
  mutedDiscussionsIO?: MutedDiscussionsIO | undefined;
  content: SettingsContentPort;
  recovery: ReactNode;
  ShelfCard?: typeof BoundShelfPreferencesCard;
  PrivacySection?: typeof BoundCollectionPrivacySection;
}) {
  const { PageHeading } = useSettingsShell();
  const [observed, setObserved] = useState<PreferenceProjection>();
  const latest =
    observed?.preferences.version === version && 'preferences' in page && version > page.preferences.version
      ? observed
      : undefined;
  const owner = useSettingsSessionOwner(csrfToken, page.accountId)!;
  const header = useRef<HTMLElement>(null);
  const [returnEntry] = useState(() =>
    typeof globalThis.window === 'undefined'
      ? { receipt: null, profile: null, present: false }
      : readSettingsWatchReturn(window.history.state),
  );
  useLayoutEffect(() => {
    if (returnEntry.present && typeof globalThis.window !== 'undefined') {
      window.history.replaceState(withoutSettingsWatchReturn(window.history.state), '', window.location.href);
    }
  }, [returnEntry]);
  if (!owner.readCurrent())
    return (
      <>
        <PageHeading>{m.settings_heading()}</PageHeading>
        {recovery}
      </>
    );
  return (
    <SettingsSessionContext.Provider value={owner}>
      <SettingsNavigationProvider
        fallbackFocus={() =>
          header.current?.querySelector<HTMLAnchorElement>('[data-settings-review] a') ?? header.current
        }
      >
        <SettingsSections
          header={header}
          page={page}
          csrfToken={csrfToken}
          preferenceIO={preferenceIO}
          Workspace={Workspace}
          watchesIO={watchesIO}
          mutedDiscussionsIO={mutedDiscussionsIO}
          content={content}
          watchReturn={returnEntry.receipt}
          profileReturn={returnEntry.profile}
          ShelfCard={ShelfCard}
          PrivacySection={PrivacySection}
        />
      </SettingsNavigationProvider>
    </SettingsSessionContext.Provider>
  );
}

export function SettingsPageView({
  page,
  requestSession,
  Workspace,
  watchesIO,
  mutedDiscussionsIO,
  preferenceIO = nativePreferences,
  content,
  ShelfCard = BoundShelfPreferencesCard,
  PrivacySection = BoundCollectionPrivacySection,
}: {
  page: SettingsPage;
  csrfToken: string | null;
  /** Supplied only by the guarded route, from its request's established session query. */
  requestSession?: SettingsSessionObservation | null;
  Workspace?: ComponentType<SettingsWorkspaceProps> | undefined;
  watchesIO?: WatchManagementIO | undefined;
  mutedDiscussionsIO?: MutedDiscussionsIO | undefined;
  preferenceIO?: PreferenceIO;
  content: SettingsContentPort;
  ShelfCard?: typeof BoundShelfPreferencesCard;
  PrivacySection?: typeof BoundCollectionPrivacySection;
}) {
  const location = useLocation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const hydrated = useSettingsHydrated();
  const { PageHeading, subscribeSessionQuery, sessionQueryState } = useSettingsShell();
  const browserSession = useSettingsSession();
  // Observe the installed query, as Inbox does; useSession owns the initial request.
  const observeSession = useCallback(
    (changed: () => void) => subscribeSessionQuery(queryClient, changed),
    [queryClient, subscribeSessionQuery],
  );
  const sessionRead = useSyncExternalStore(observeSession, () => sessionQueryState(queryClient), serverSessionRead);
  const [generation, setGeneration] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  // Match the server snapshot on first hydration; later renders require the live browser identity.
  // A loader page or a seeded cache alone never establishes this route-bound session.
  const session = hydrated ? browserSession : (requestSession ?? browserSession);
  const requestedManagedTarget = managedAccountTarget(location.publicHref);
  const signedOut =
    !retrying && (session.state === 'signed-out' || (!hydrated && !page.signedIn && session.state === 'unknown'));
  const ready =
    !retrying &&
    !retryFailed &&
    sessionRead?.status !== 'error' &&
    page.signedIn &&
    session.state === 'signed-in' &&
    !!session.subject &&
    page.accountId === session.subject;
  const retry = () => {
    setRetrying(true);
    setRetryFailed(false);
    void retrySettingsSession(queryClient, () => router.invalidate())
      .then(() => setGeneration((current) => current + 1))
      .catch(() => setRetryFailed(true))
      .finally(() => setRetrying(false));
  };
  // A synchronous viewer change can retire the mounted owner while the query already shows the
  // original subject again. Keep the same local controls and directory return in both recovery paths.
  const recovery = (
    <SettingsSessionRecovery
      state={ready ? 'unavailable' : session.state}
      sessionRead={sessionRead}
      retrying={retrying}
      retryFailed={retryFailed}
      managedBackHref={
        page.signedIn && requestedManagedTarget !== undefined ? accountsDirectoryHref(location.publicHref) : undefined
      }
      onRetry={retry}
      editorPreferences={<EditorPreferencesCard />}
    />
  );
  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-5 px-1 text-foreground sm:px-4">
      {!ready && <PageHeading>{m.settings_heading()}</PageHeading>}
      {ready ? (
        <OwnedSettingsPage
          key={JSON.stringify([session.subject, session.csrfToken, generation])}
          page={{ ...page, accountId: page.accountId! }}
          csrfToken={session.csrfToken}
          preferenceIO={preferenceIO}
          Workspace={Workspace}
          watchesIO={watchesIO}
          mutedDiscussionsIO={mutedDiscussionsIO}
          content={content}
          recovery={recovery}
          ShelfCard={ShelfCard}
          PrivacySection={PrivacySection}
        />
      ) : signedOut ? (
        <SignedOutSettings
          returnTo={location.publicHref}
          SignInPrompt={content.SignInPrompt}
          editorPreferences={<EditorPreferencesCard />}
        />
      ) : (
        recovery
      )}
    </article>
  );
}
