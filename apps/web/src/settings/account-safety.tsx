import { withManagedReadDeadline } from './managed-read-deadline';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useSyncExternalStore,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { personalAgentStarts, type PersonalAgentStartId } from '@rezics/client/agent-starts';
import { ChoiceField } from '@rezics/ui/choice-field';
import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Copy, LogOut, ShieldCheck } from 'lucide-react';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { cn } from '@rezics/ui/utils';
import { developmentSites } from '../../../../scripts/development-sites';
import { m } from '../paraglide/messages.js';
import type { SettingsPrompt } from './ports/content';
import { accountSafetyLinks, accountRenameHref } from './account-safety-links';
import { SettingsViewer, viewerLabel } from './settings-viewer';
import { AccountRenameLink } from './account-rename-link';
import type { AccountRenameNavigation, AccountRenameResult } from './account-rename-actions';
import { accountRenamePresentedFailure, type AccountRenameFailure } from './account-rename-data';
import {
  managedNavigationGuard,
  useManagedReaderLifetime,
  useManagedSessionReader,
  type ManagedReaderCurrent,
} from './managed-session-reader';
import { useSettingsNavigationOwner } from './reading-navigation';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { preferenceRetryDeadline, usePreferenceRetry } from './preference-failure-retry';
import { useAccounts } from './managed-account-capabilities';
import type { AccountsCapability } from './ports/accounts';
import type { SettingsAmbient } from './ports/ambient';

export type AccountSafetyProps =
  | {
      state: 'signed-in';
      accountId?: string | null;
      children?: ReactNode;
      securityHref: string | null;
      csrfToken: string | null;
      onReload: () => void | Promise<unknown>;
      isCurrent?: ManagedReaderCurrent;
      renameAccount?: AccountRenameNavigation | null;
      renameRead?: {
        loading: boolean;
        reload: () => void;
        failures?: AccountRenameFailure[];
        retryAt?: number;
        isCurrent?: ManagedReaderCurrent;
      };
    }
  | { state: 'signed-out'; returnTo: string; SignInPrompt: SettingsPrompt };

/** This mounted region never seeds capability from a historical settings response. */
export function AccountSafetySection(props: AccountSafetyProps) {
  return props.state === 'signed-in' ? (
    <CurrentAccountSafety key={JSON.stringify([props.accountId, props.csrfToken])} {...props} />
  ) : (
    <AccountSafetyCard {...props} />
  );
}

type RenameSnapshot = AccountRenameResult & { loading: boolean; retryAt: number };

/** One mount/reload read, coalesced during effect replay; expiry only unlocks the explicit handler. */
export class AccountRenameRegion {
  private value: RenameSnapshot = { loading: true, context: null, retryAt: 0 };
  private pending: Promise<void> | null = null;
  private active = false;
  private retired = false;
  private readonly lifetime = new AbortController();
  private listeners = new Set<() => void>();
  constructor(
    private readonly read: (signal?: AbortSignal) => Promise<AccountRenameResult>,
    private readonly ambient: SettingsAmbient,
    private readonly accountId?: string | null,
    private readonly current: ManagedReaderCurrent = () => true,
    private readonly refreshSession?: () => Promise<unknown>,
  ) {}
  snapshot = () => {
    this.live();
    return this.value;
  };
  dispose = () => {
    if (this.retired) return;
    this.retired = true;
    this.lifetime.abort();
    this.active = false;
    this.publish({ loading: false, context: null, retryAt: 0 });
  };
  isCurrent = () => this.live() && this.active;
  private live() {
    if (!this.retired && !this.current()) this.dispose();
    return !this.retired;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(value: RenameSnapshot) {
    this.value = value;
    for (const listener of this.listeners) listener();
  }
  mount = () => {
    if (!this.live()) return () => {};
    this.active = true;
    if (this.value.loading) void this.request();
    return () => {
      this.active = false;
      queueMicrotask(() => {
        if (!this.active) this.dispose();
      });
    };
  };
  reload = (): Promise<void> => {
    if (!this.live() || !this.active || this.value.loading || this.ambient.now() < this.value.retryAt)
      return this.pending ?? Promise.resolve();
    return this.request(true);
  };
  private request(refresh = false): Promise<void> {
    if (!this.live() || !this.active) return Promise.resolve();
    if (this.pending) return this.pending;
    // Clear all old identity, links and failure metadata before awaiting a fresh read.
    this.publish({ loading: true, context: null, retryAt: 0 });
    this.pending = withManagedReadDeadline<AccountRenameResult>(
      async (signal) => {
        const ready =
          refresh && this.refreshSession
            ? Promise.resolve().then(() => (this.live() && this.active ? this.refreshSession!() : undefined))
            : Promise.resolve();
        await ready;
        signal.throwIfAborted();
        return this.live() && this.active ? this.read(signal) : { context: null };
      },
      this.lifetime.signal,
      this.ambient.timer,
    )
      .catch((): AccountRenameResult => ({ context: null, failures: [{ kind: 'failed', status: null }] }))
      .then((result) => {
        if (!this.live() || !this.active) return;
        if (this.accountId && result.context && result.context.accountId !== this.accountId) result = { context: null };
        const now = this.ambient.now();
        const retryAt = Math.max(
          0,
          ...(result.failures ?? []).map((failure) => preferenceRetryDeadline(failure.retryAfter, now)),
        );
        this.publish({ ...result, loading: false, retryAt });
      })
      .finally(() => {
        this.pending = null;
      });
    return this.pending;
  }
}

/** Check both sides of module loading; the original explicit token never comes from a newer session. */
export async function readCurrentAccountRename(
  csrfToken: string,
  current: ManagedReaderCurrent,
  load: AccountsCapability['loadRename'],
  signal?: AbortSignal,
): Promise<AccountRenameResult> {
  if (!csrfToken || !current()) return { context: null };
  const { readAccountRename } = await load();
  if (!current() || signal?.aborted) return { context: null };
  const result = await readAccountRename({ headers: { 'X-CSRF-Token': csrfToken }, ...(signal ? { signal } : {}) });
  return current() ? result : { context: null };
}

function CurrentAccountSafety(props: Extract<AccountSafetyProps, { state: 'signed-in' }>) {
  const accounts = useAccounts();
  const owner = useManagedSessionReader(props.accountId, props.accountId, props.csrfToken);
  const refreshSession = useMemo(
    () => async () => {
      if (owner.isCurrent()) await accounts.refreshSession();
    },
    [accounts.refreshSession, owner],
  );
  const ambient = useSettingsAmbient();
  const region = useMemo(
    () =>
      new AccountRenameRegion(
        (signal) =>
          props.csrfToken
            ? readCurrentAccountRename(props.csrfToken, owner.isCurrent, accounts.loadRename, signal)
            : Promise.resolve({ context: null }),
        ambient,
        props.accountId,
        owner.isCurrent,
        refreshSession,
      ),
    [ambient, props.accountId, props.csrfToken, owner, refreshSession, accounts.loadRename],
  );
  useManagedReaderLifetime(region.dispose, owner);
  const snapshot = useSyncExternalStore(region.subscribe, region.snapshot, region.snapshot);
  const result: RenameSnapshot = owner.isCurrent() ? snapshot : { context: null, loading: true, retryAt: 0 };
  useEffect(region.mount, [region]);
  return (
    <AccountSafetyCard
      {...props}
      onReload={refreshSession}
      isCurrent={owner.isCurrent}
      renameAccount={result.context}
      renameRead={{
        loading: result.loading,
        reload: region.reload,
        isCurrent: region.isCurrent,
        ...(result.failures ? { failures: result.failures } : {}),
        retryAt: result.retryAt,
      }}
    />
  );
}

const accountRow = 'grid min-w-0 grid-cols-1 items-center gap-2 @lg:grid-cols-[minmax(0,1fr)_15rem] @lg:gap-x-6';
const actionClass = 'ui-control w-full min-w-0 text-center';
const accountLinkClass = 'inline-flex ui-control items-center font-medium text-primary underline underline-offset-4';

const assistantTasks = {
  memos: { label: m.settings_account_assistant_memos, access: m.settings_account_assistant_memos_access },
  notes: { label: m.settings_account_assistant_notes, access: m.settings_account_assistant_notes_access },
  shelf: { label: m.settings_account_assistant_shelf, access: m.settings_account_assistant_shelf_access },
  year: { label: m.settings_account_assistant_year, access: m.settings_account_assistant_year_access },
  ratings: { label: m.settings_account_assistant_ratings, access: m.settings_account_assistant_ratings_access },
  lists: { label: m.settings_account_assistant_lists, access: m.settings_account_assistant_lists_access },
  studio: { label: m.settings_account_assistant_studio, access: m.settings_account_assistant_studio_access },
  feeds: { label: m.settings_account_assistant_feeds, access: m.settings_account_assistant_feeds_access },
} satisfies Record<PersonalAgentStartId, { label: () => string; access: () => string }>;

function AssistantCommands({ command, accessId }: { command: string; accessId: string }) {
  const code = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'manual'>('idle');
  async function copy(button: HTMLElement) {
    if (status === 'copying') return;
    setStatus('copying');
    try {
      await navigator.clipboard.writeText(command);
      setStatus('copied');
    } catch {
      setStatus('manual');
      if (code.current && button.ownerDocument.activeElement === button)
        button.ownerDocument.getSelection()?.selectAllChildren(code.current);
    }
  }
  return (
    <div className="mt-2 grid min-w-0 gap-2">
      <code
        ref={code}
        dir="ltr"
        translate="no"
        className="block rounded-md bg-muted px-4 py-2 text-start text-xs/5 whitespace-pre-wrap select-all @lg:text-sm"
      >
        {command}
      </code>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          aria-describedby={accessId}
          aria-busy={status === 'copying'}
          onClick={(event) => void copy(event.currentTarget)}
        >
          <Copy aria-hidden className="size-4" />
          {m.settings_account_assistant_copy()}
        </Button>
        <span role="status">
          {status === 'copied' && m.settings_account_assistant_copied()}
          {status === 'manual' && m.settings_account_assistant_manual()}
        </span>
      </div>
    </div>
  );
}

/** Only the installed host starts a connection. Auth identifies the owner and the exact session. */
function PersonalAssistantSetup({ devicesHref, identityId }: { devicesHref: string; identityId: string | null }) {
  const reviewId = useId();
  const accessId = useId();
  const [task, setTask] = useState<PersonalAgentStartId>('memos');
  const start = personalAgentStarts.find(({ id }) => id === task)!;
  return (
    <DisclosureSection
      label={m.settings_account_assistant_connect()}
      hint={m.settings_account_assistant_hint()}
      className="border-t border-border pt-2"
    >
      <div className="space-y-4 text-sm">
        <p>{m.settings_account_assistant_choice({ copy: m.feeds_ai_copy() })}</p>
        <div className="grid min-w-0 gap-2 @lg:grid-cols-[16rem_minmax(0,1fr)] @lg:items-center @lg:gap-x-5">
          <ChoiceField
            label={m.settings_account_assistant_task()}
            items={personalAgentStarts.map(({ id }) => ({ value: id, label: assistantTasks[id].label() }))}
            value={task}
            onValueChange={setTask}
            aria-describedby={accessId}
            wrap
          />
          <p id={accessId}>{assistantTasks[task].access()}</p>
        </div>
        <ol className="list-decimal space-y-3 ps-5 marker:font-semibold">
          <li>
            <a
              href={developmentSites.handbook + '/engineering/examples/agents/personal/'}
              referrerPolicy="no-referrer"
              className={accountLinkClass}
            >
              {m.settings_account_assistant_guide()}
            </a>
            <p>{m.settings_account_assistant_install({ client: 'rezics-agent', session: 'REZICS_AGENT_SESSION' })}</p>
            <AssistantCommands key={task} command={start.command} accessId={accessId} />
          </li>
          <li>
            <p className="mb-1 font-medium">{m.settings_account_assistant_check()}</p>
            <p>{m.settings_account_assistant_review()}</p>
          </li>
          <li>
            <a
              href={developmentSites.handbook + '/engineering/examples/agents/approval/'}
              referrerPolicy="no-referrer"
              className={accountLinkClass}
            >
              {m.settings_account_assistant_limits()}
            </a>
            <p>{m.settings_account_assistant_approve({ tool: start.tool, activity: 'rezics-agent activity' })}</p>
          </li>
        </ol>
        <div className={accountRow}>
          <p id={reviewId}>{m.settings_account_assistant_revoke({ status: 'rezics-agent status' })}</p>
          <a
            href={devicesHref}
            referrerPolicy="no-referrer"
            aria-describedby={identityId ? `${identityId} ${reviewId}` : reviewId}
            className={cn(buttonVariants({ variant: 'outline' }), actionClass)}
          >
            {m.settings_account_assistant_manage()}
          </a>
        </div>
      </div>
    </DisclosureSection>
  );
}

/** Native document submission has no in-page success receipt. Recovery never resubmits it. */
function AccountSignOut({ props, id }: { props: Extract<AccountSafetyProps, { state: 'signed-in' }>; id: string }) {
  const navigation = useSettingsNavigationOwner();
  const [phase, setPhase] = useState<'idle' | 'csrf' | 'failed' | 'uncertain'>('idle');
  const [recovering, setRecovering] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  const locked = useRef(false);
  const attempt = useRef(0);
  const reloadControl = useRef<HTMLButtonElement>(null);
  const submitControl = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const ambient = useSettingsAmbient();
  const isCurrent = props.isCurrent ?? alwaysCurrent;
  const unavailable = !props.csrfToken || phase === 'csrf';
  const recover = async () => {
    if (recovering || !isCurrent()) return;
    navigation?.cancelSignOut();
    const token = ++attempt.current;
    setRecovering(true);
    setReloadFailed(false);
    try {
      await withManagedReadDeadline(
        async () => {
          await props.onReload();
        },
        undefined,
        ambient.timer,
      );
      if (!isCurrent() || token !== attempt.current) return;
      locked.current = false;
      setPhase('idle');
    } catch {
      // Keep the original failure/uncertainty visible until a session read succeeds.
      if (isCurrent() && token === attempt.current) setReloadFailed(true);
    } finally {
      if (isCurrent() && token === attempt.current) setRecovering(false);
    }
  };
  useLayoutEffect(() => {
    if (recovering || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (!isCurrent()) return;
    const active = document.activeElement;
    const target = !unavailable && phase === 'idle' ? submitControl.current : reloadControl.current;
    if (active !== document.body && active !== reloadControl.current && active !== submitControl.current) return;
    target?.focus();
  }, [recovering, phase, isCurrent, unavailable]);
  return (
    <div className={cn(accountRow, 'border-t border-border pt-4')}>
      <p id={`${id}-sign-out`} className="text-sm text-muted-foreground">
        {m.settings_account_sign_out_text()}
      </p>
      <form
        method="post"
        action="/auth/sign-out"
        className="m-0 min-w-0"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isCurrent()) return;
          if (!props.csrfToken) {
            setPhase('csrf');
            return;
          }
          if (locked.current || recovering) return;
          restoreFocus.current = document.activeElement === submitControl.current;
          locked.current = true;
          setPhase('uncertain');
          try {
            // Keep the browser's ordinary POST/redirect, including the no-JavaScript fallback.
            navigation?.beginSignOut();
            HTMLFormElement.prototype.submit.call(event.currentTarget);
          } catch {
            navigation?.cancelSignOut();
            setPhase('failed');
          }
        }}
      >
        <input type="hidden" name="csrf_token" value={props.csrfToken ?? ''} />
        <Button
          ref={submitControl}
          type="submit"
          variant="outline"
          className={actionClass}
          disabled={unavailable || phase !== 'idle' || recovering}
          aria-describedby={`${id}-sign-out${unavailable || phase !== 'idle' ? ` ${id}-csrf` : ''}`}
        >
          <LogOut aria-hidden="true" />
          {m.account_sign_out()}
        </Button>
      </form>
      {unavailable || phase !== 'idle' ? (
        <div className={cn(accountRow, 'col-span-full')} aria-busy={recovering}>
          <p id={`${id}-csrf`} role="status" className="text-sm text-muted-foreground">
            {unavailable
              ? m.settings_account_csrf_unavailable()
              : phase === 'failed'
                ? m.settings_account_sign_out_failed()
                : m.settings_account_sign_out_uncertain()}
            {reloadFailed && <span className="mt-1 block">{m.session_check_unavailable()}</span>}
          </p>
          <Button
            ref={reloadControl}
            type="button"
            variant="outline"
            className={actionClass}
            disabled={recovering}
            aria-label={`${m.settings_reload()}: ${m.account_sign_out()}`}
            aria-describedby={`${id}-csrf`}
            onClick={(event) => {
              restoreFocus.current = event.detail === 0;
              if (isCurrent()) void recover();
            }}
          >
            {recovering ? m.status_retrying() : m.settings_reload()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function AccountSafetyCard(props: AccountSafetyProps) {
  const id = useId();
  const ambient = useSettingsAmbient();
  const read = props.state === 'signed-in' ? props.renameRead : undefined;
  const failure = accountRenamePresentedFailure(read?.failures);
  const retryAt = useMemo(
    () =>
      read?.retryAt ??
      Math.max(0, ...(read?.failures ?? []).map((entry) => preferenceRetryDeadline(entry.retryAfter, ambient.now()))),
    [ambient, read?.retryAt, read?.failures],
  );
  const waiting = usePreferenceRetry(undefined, retryAt);
  const links = props.state === 'signed-in' ? accountSafetyLinks(props.securityHref) : null;
  const isCurrent = props.state === 'signed-in' ? (props.isCurrent ?? alwaysCurrent) : alwaysCurrent;
  const navigationGuard = managedNavigationGuard(isCurrent);
  const live = props.state === 'signed-in' && isCurrent();
  const identity =
    live && !read?.loading && (!props.accountId || props.renameAccount?.accountId === props.accountId)
      ? props.renameAccount
      : null;
  const viewerId = live ? (props.accountId ?? identity?.accountId) : null;
  const identityId = `${id}-identity`;

  return (
    <ContentSection className="min-w-0 max-w-full">
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2 id="settings-account-heading">{m.settings_account_heading()}</h2>
        </ContentSectionTitle>
        {viewerId && <SettingsViewer accountId={viewerId} handle={identity?.handle} identityId={identityId} />}
      </ContentSectionHeader>
      <ContentSectionBody
        className="@container min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere] sm:space-y-5"
        onClickCapture={navigationGuard}
        onAuxClickCapture={navigationGuard}
      >
        {props.state === 'signed-out' ? (
          <div className="space-y-3">
            <p role="status" className="text-sm text-muted-foreground">
              {m.settings_account_sign_in_text()}
            </p>
            <props.SignInPrompt returnTo={props.returnTo} />
          </div>
        ) : (
          <>
            {links ? (
              <div className={accountRow}>
                <p id={`${id}-security`} className="text-sm text-muted-foreground">
                  {m.settings_account_safety_text()}
                </p>
                <a
                  href={links.security}
                  referrerPolicy="no-referrer"
                  aria-describedby={viewerId ? `${identityId} ${id}-security` : `${id}-security`}
                  className={cn(buttonVariants(), actionClass)}
                >
                  <ShieldCheck aria-hidden="true" />
                  {m.account_security_settings()}
                </a>
                <div className="col-span-full flex min-w-0 flex-wrap gap-x-5 text-sm">
                  <a href={new URL('/', links.security).href} referrerPolicy="no-referrer" className={accountLinkClass}>
                    {m.account_home_rezics()}
                  </a>
                  <a
                    href={new URL('/developers', links.security).href}
                    referrerPolicy="no-referrer"
                    className={accountLinkClass}
                  >
                    {m.account_developer_console()}
                  </a>
                </div>
              </div>
            ) : (
              <p role="status" className="text-sm text-muted-foreground">
                {m.settings_account_auth_unavailable()}
              </p>
            )}
            <AccountSignOut props={props} id={id} />
            {live && links && (
              <PersonalAssistantSetup
                devicesHref={new URL('#devices', links.security).href}
                identityId={viewerId ? identityId : null}
              />
            )}
            {links && (identity || (props.csrfToken && read)) && (
              <AccountRenameLink
                identityId={identityId}
                className={cn(accountRow, 'items-start border-t border-border pt-4')}
                context={
                  identity?.href && identity.href !== accountRenameHref(props.securityHref)
                    ? { ...identity, href: null }
                    : (identity ?? null)
                }
                loading={read?.loading ?? false}
                failure={isCurrent() ? failure : undefined}
                waiting={waiting}
                isCurrent={() => isCurrent() && (read?.isCurrent?.() ?? true)}
                reload={read?.reload}
              />
            )}
            {props.children}
            {links && (
              <div className={cn(accountRow, 'border-t border-destructive/40 pt-5')}>
                <div className="min-w-0 space-y-1">
                  <h3 className="font-semibold text-destructive">{m.settings_account_delete_heading()}</h3>
                  <p id={`${id}-deletion`} className="text-sm text-muted-foreground">
                    {viewerId && (
                      <span className="mb-1 block font-medium text-foreground">
                        {m.settings_account_current({ account: viewerLabel(viewerId, identity?.handle) })}
                      </span>
                    )}
                    {m.settings_account_delete_text()}
                  </p>
                </div>
                <a
                  href={links.deletion}
                  referrerPolicy="no-referrer"
                  aria-describedby={`${id}-deletion`}
                  className={cn(buttonVariants({ variant: 'destructive' }), actionClass)}
                >
                  {m.settings_account_delete_continue()}
                </a>
              </div>
            )}
          </>
        )}
      </ContentSectionBody>
    </ContentSection>
  );
}

const alwaysCurrent = () => true;
