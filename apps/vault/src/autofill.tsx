import { Reference } from './references';
/// <reference types="chrome" />
import { type ReactNode, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { State, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { access } from './messages';
import { NewItem, destinations } from './new-item';
import { Account, SiteLoginPicker } from './site-login-picker';
import { SiteConflicts, type LoginSelection } from './site-login-conflict';
import { PasswordChange } from './login-password';
import { origin } from './site-origin';
import { SiteTrash } from './site-trash';
import { matchesLogin, logins, siteConflicts, trashedLogins, type Login } from './site-logins';
import { blocked, exceptionsUnavailable, revoked, SiteControl } from './site-exceptions';
import { Editor, type Draft } from './editor';
import { group, itemAudience, writable } from './model';
import { ProfileIdentity } from './vault-profile';
import { CancelPrompt, Prompt, useClient } from './ui';

type Target = { tabId: number; documentId: string; entry: string; origin: string; expires: number };
type Request = Target | string | undefined;
export const expiredSiteRequest =
  'The page changed or the request expired. To try again, open Extensions on the login page and choose REZICS Vault.';
const unsupported =
  'Vault cannot access this page. Check that the HTTPS page has loaded and that extensions are allowed on this site, then open Vault again.';
const noForm =
  'Vault could not find a single supported login form. Check that the fields are empty or enter your login manually.';
const noSignup =
  'Your login is saved. Vault needs an empty username or email field and one or two empty new-password fields on a supported sign-up form. Clear the fields and open Vault again. If the site rejected the password, choose Update password and generate a replacement.';
type Purpose = 'login' | 'signup';

type ReturnTab = { tabId: number; origin: string; until: number };
let snapshot: { request: Request; back?: ReturnTab } = { request: undefined };
const lostTab =
  'The original page is no longer available in this window. Open Extensions on the login page and choose REZICS Vault.';
let generation = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
// Only tab identity survives a failed request. Never keep its document grant.
function publish(next?: Request, offerReturn = true) {
  const { request } = snapshot;
  const back =
    offerReturn && typeof request === 'object' && (next === expiredSiteRequest || next === noForm || next === noSignup)
      ? { tabId: request.tabId, origin: request.origin, until: Date.now() + 120_000 }
      : undefined;
  generation++;
  clearTimeout(expiry);
  snapshot = { request: next, ...(back && { back }) };
  if (back) expiry = setTimeout(() => publish(next, false), 120_000);
  if (typeof next === 'object')
    expiry = setTimeout(() => publish(expiredSiteRequest), Math.max(0, next.expires - Date.now()));
  for (const notify of listeners) notify();
}

// Claim once when the extension page opens, even while locked. Keep target metadata in memory only.
if (import.meta.env.MODE === 'extension' && location.protocol === 'chrome-extension:') {
  async function claim() {
    if (document.hidden) return;
    const started = generation;
    try {
      const target = await chrome.runtime.sendMessage<unknown, Target | { unavailable: true } | null>(
        'claim-vault-target',
      );
      if (target && started === generation) publish('unavailable' in target ? unsupported : target);
    } catch {
      if (started === generation) publish(expiredSiteRequest);
    }
  }
  function remove(tabId: number) {
    const { request } = snapshot;
    if ((typeof request === 'object' && request.tabId === tabId) || snapshot.back?.tabId === tabId)
      publish(lostTab, false);
  }
  chrome.tabs.onUpdated.addListener((id, change) => {
    const { request } = snapshot;
    const previous = typeof request === 'object' ? request : snapshot.back;
    if (previous?.tabId !== id) return;
    if (change.discarded || (change.url !== undefined && origin(change.url) !== previous.origin)) {
      publish(expiredSiteRequest, false);
    } else if (request === previous && (change.status === 'loading' || change.url !== undefined))
      publish(expiredSiteRequest);
  });
  chrome.tabs.onRemoved.addListener(remove);
  chrome.tabs.onReplaced.addListener((_, removed) => remove(removed));
  const refresh = () => {
    const { request } = snapshot;
    // A background page may resume before its expiry timer runs.
    if (typeof request === 'object' && Date.now() >= request.expires) publish(expiredSiteRequest);
    if (snapshot.back && Date.now() >= snapshot.back.until) publish(request, false);
    void claim();
  };
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message === 'vault-target-ready' && sender.id === chrome.runtime.id && !sender.tab) refresh();
  });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', () => publish());
  refresh();
}

// Chrome serializes this function into the isolated world of the original document.
// Inspect form structure only. Return a status, never page data.
function fill(target: Target, username: string, password: string, purpose: Purpose) {
  const navigation = (window as Window & { navigation?: { currentEntry?: { id: string } } }).navigation;
  if (
    window.top !== window ||
    !window.isSecureContext ||
    location.protocol !== 'https:' ||
    location.origin !== target.origin ||
    navigation?.currentEntry?.id !== target.entry ||
    Date.now() >= target.expires
  )
    return false;
  const inputs = Array.from(document.querySelectorAll('input'));
  const passwords = inputs.filter((input) => input.type === 'password');
  const secret = passwords[0];
  const form = secret?.form;
  const signup = purpose === 'signup';
  if (!secret || !form || passwords.length > (signup ? 2 : 1) || passwords.some((input) => input.form !== form))
    return false;
  // Named controls can shadow HTMLFormElement properties, including action and target.
  const attribute = (name: string) => Element.prototype.getAttribute.call(form, name);
  if (attribute('method')?.toLowerCase() !== 'post') return false;
  const action = new URL(attribute('action') || location.href, document.baseURI);
  const destination = attribute('target');
  if (
    action.protocol !== 'https:' ||
    action.origin !== target.origin ||
    action.username ||
    action.password ||
    (destination && destination !== '_self') ||
    document.querySelector('base[target]')
  )
    return false;
  if (
    Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('[formaction],[formtarget],[formmethod]'),
    ).some((button) => button.form === form)
  )
    return false;
  const incompatible = signup ? 'current-password' : 'new-password';
  if (
    inputs.some(
      (input) =>
        input.form === form && input.getAttribute('autocomplete')?.toLowerCase().split(/\s+/).includes(incompatible),
    )
  )
    return false;
  const accounts = inputs.filter((input) => input.form === form && (input.type === 'text' || input.type === 'email'));
  const account = accounts[0];
  if (!account || accounts.length !== 1) return false;
  const inert = document.implementation.createHTMLDocument();
  function usable(input: HTMLInputElement, fields: string[], length: number) {
    if (length < input.minLength || (input.maxLength >= 0 && length > input.maxLength)) return false;
    const rect = input.getBoundingClientRect();
    const tokens = (input.getAttribute('autocomplete') ?? '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((v) => signup || v !== 'webauthn');
    const hint = tokens.at(-1);
    if (signup) {
      // Unspecified and mixed purposes are ambiguous on a registration page.
      if (tokens.length !== 1 || !hint || !fields.includes(hint)) return false;
    } else if (hint && hint !== 'on' && hint !== 'off' && !fields.includes(hint)) return false;
    if (
      !Node.prototype.contains.call(form, input) ||
      input.matches(':disabled, [readonly]') ||
      input.closest('[hidden], [inert], [aria-hidden="true"]') ||
      !rect.width ||
      !rect.height ||
      document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) !== input
    )
      return false;
    for (let node: HTMLElement | null = input; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.visibility !== 'visible' || style.opacity === '0' || style.display === 'none') return false;
    }
    // Chromium clones the live input state. Check emptiness without reading the value
    // or changing attributes in the source form. The probe never joins a live document.
    const probe = inert.importNode(input, false);
    probe.required = true;
    return probe.validity.valueMissing;
  }
  if (
    /[\r\n]/.test(username) ||
    /[\r\n]/.test(password) ||
    !usable(account, ['username', 'email'], username.length) ||
    !passwords.every((input) => usable(input, [signup ? 'new-password' : 'current-password'], password.length))
  )
    return false;
  // Check the entire form before the first write. Only explicit sign-up consent allows a second field.
  account.value = username;
  for (const input of passwords) input.value = password;
  for (const input of [account, ...passwords]) input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

type SiteActions = {
  openConflict?: (selection: LoginSelection) => void;
  active: () => boolean;
  state: State;
  site: string;
  confirm: (login: Login, purpose?: Purpose, replaced?: string) => Promise<void>;
  dismiss: () => void;
};

function Choose({
  openConflict,
  site,
  active,
  state,
  current,
  createVault,
  confirm,
  dismiss,
  edit,
  password,
  update,
  restore,
  created,
  retry,
  updated,
  saved,
}: SiteActions & {
  password: (login: Login) => void;
  update: (login: Login, signal: AbortSignal) => Promise<void>;
  restore: boolean;
  created?: string;
  retry?: string;
  updated?: { id: string; open?: boolean };
  saved?: ReactNode;
  current?: View;
  createVault?: () => void;
  edit: (draft: Draft) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const siteDetailsId = useId();
  const [selected, select] = useState(updated?.open ? updated.id : undefined);
  const [open, setOpen] = useState<Purpose | 'trash' | 'conflicts' | undefined>(
    retry ? 'signup' : updated?.open ? 'login' : undefined,
  );
  useEffect(() => {
    if ((!restore && !selected) || open) return;
    // Wait until the closing dialog has restored its own focus.
    const frame = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [restore, selected, open]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const denied = blocked(state, site);
  const views = destinations(state);
  const create = views.length > 0;
  const matches = useMemo(() => logins(state, site), [state, site]);
  const conflicts = useMemo(() => siteConflicts(state, site), [state, site]);
  const trash = useMemo(() => trashedLogins(state, site), [state, site]);
  const changed = updated && matches.find((login) => login.id === updated.id && !login.readOnly && login.prior);
  const signup = matches.find(
    (login) => !login.readOnly && ((login.id === created && login.initial) || (login.id === retry && !!login.prior)),
  );
  useEffect(() => {
    if (denied) select(undefined);
    if (
      (open === 'login' && !matches.length) ||
      (open === 'conflicts' && (!conflicts.length || !openConflict)) ||
      (open === 'signup' && !signup) ||
      denied ||
      (open === 'trash' && state.delegation)
    )
      setOpen(undefined);
  }, [matches.length, conflicts.length, openConflict, signup, open, denied, state.delegation]);

  async function run(login: Login, action: () => Promise<void>) {
    if (busy || document.hidden || !active()) return;
    setBusy(true);
    setFailed(undefined);
    try {
      await action();
    } catch {
      setFailed(login.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={panel} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
      <div id={siteDetailsId} className={cn('min-w-0 wrap-anywhere', signup ? 'basis-full' : 'flex-auto')}>
        <p className="font-medium">
          {denied ? 'Logins blocked for' : 'Logins for'} <bdi>{site}</bdi>
        </p>
        {!denied && saved && (
          <p role="status" className="mt-1 text-sm">
            {((created || retry) && !signup) || (updated && !changed)
              ? 'The saved login or its access changed. Review it in Vault.'
              : saved}
            {signup && (
              <>
                <bdi className="block font-semibold">{signup.username}</bdi>
                <span className="mt-2 block max-w-prose">
                  Saving didn’t send this login to the website. Check the site and username before filling the sign-up
                  form. You submit it yourself.
                </span>
              </>
            )}
            {changed && matches.length > 1 && <Account login={changed} />}
          </p>
        )}
        {state.siteExceptions === null && <p role="alert">{exceptionsUnavailable}</p>}
        {!!conflicts.length && (
          <p role="status" className="text-sm">
            {conflicts.length === 1
              ? 'One login has conflicting versions.'
              : conflicts.length + ' logins have conflicting versions.'}{' '}
            Vault can only fill resolved logins.
          </p>
        )}
        {!denied &&
          !conflicts.length &&
          !matches.length &&
          (!create || state.vaults.some((vault) => vault.heads.length > 0)) && (
            <p className="text-muted-foreground">
              {trash.length
                ? 'Check Trash before adding another login.'
                : state.vaults.length === 0
                  ? state.signedIn && !state.lastSync
                    ? 'Sync Vault to check for saved logins.'
                    : 'Create a vault to save a login for this site.'
                  : create
                    ? 'No matching login. Check Logins for missing details or conflicts before adding another.'
                    : state.delegation
                      ? 'No matching login. Open your own profile to add one.'
                      : 'No writable vaults. Create one to save a login.'}
            </p>
          )}
      </div>
      {signup && (
        <Button
          className="ui-control w-full sm:w-auto"
          aria-describedby={siteDetailsId}
          disabled={busy}
          onClick={() => {
            if (!active()) return;
            setFailed(undefined);
            setOpen('signup');
          }}
        >
          Review sign-up
        </Button>
      )}
      {changed && matches.length > 1 && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (!active()) return;
            setFailed(undefined);
            select(changed.id);
            setOpen('login');
          }}
        >
          Review updated login
        </Button>
      )}
      {!!matches.length && (
        <Button
          className={signup ? 'ui-control' : undefined}
          variant={signup ? 'outline' : 'default'}
          disabled={busy}
          onClick={() => {
            if (active()) {
              setFailed(undefined);
              select(undefined);
              setOpen('login');
            }
          }}
        >
          {matches.length > 1 ? 'Choose a login (' + matches.length + ')' : signup ? 'Review sign-in' : 'Review login'}
        </Button>
      )}
      {!!conflicts.length && openConflict && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (active()) setOpen('conflicts');
          }}
        >
          Review conflicts ({conflicts.length})
        </Button>
      )}
      {!!trash.length && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (active()) setOpen('trash');
          }}
        >
          Review trash ({trash.length})
        </Button>
      )}
      {!denied && !state.delegation && (
        <NewItem
          views={views}
          site={site}
          anotherLogin={!!signup}
          state={state}
          current={current}
          edit={edit}
          active={active}
          createVault={createVault}
          disabled={busy}
        />
      )}
      {!state.delegation && state.siteExceptions !== null && (
        <SiteControl site={site} variant="ghost" denied={denied} active={active} />
      )}
      <Button variant="ghost" disabled={busy} onClick={dismiss}>
        Dismiss
      </Button>
      {open === 'signup' && signup && (
        <Prompt
          title="Review sign-up"
          description={<bdi className="wrap-anywhere font-semibold text-foreground">{site}</bdi>}
          close={() => setOpen(undefined)}
        >
          <div className="grid gap-4">
            <ProfileIdentity state={state} />
            <div className="rounded-lg bg-muted p-3">
              <Account login={signup} review />
            </div>
            <p>
              Vault will fill the username and new password, including the confirmation field if present. All fields
              must be empty.
            </p>
            <p>The site can read these details immediately. Review and submit the form yourself.</p>
            {failed === signup.id && <p role="alert">Could not fill this form. Your login is saved in Vault.</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {!busy && <CancelPrompt />}
              <Button
                disabled={busy}
                onClick={() => void run(signup, () => confirm(signup, 'signup', retry ? signup.prior : undefined))}
              >
                Fill sign-up form
              </Button>
            </div>
          </div>
        </Prompt>
      )}
      {open === 'conflicts' && !!conflicts.length && openConflict && (
        <SiteConflicts
          site={site}
          conflicts={conflicts}
          active={active}
          open={openConflict}
          close={() => setOpen(undefined)}
        />
      )}
      {open === 'trash' && !denied && !state.delegation && (
        <SiteTrash
          trash={trash}
          site={site}
          active={active}
          matches={matches}
          close={() => setOpen(undefined)}
          review={(id) => {
            setFailed(undefined);
            select(id);
            setOpen('login');
          }}
        />
      )}
      {open === 'login' && !!matches.length && (
        <SiteLoginPicker
          site={site}
          matches={matches}
          initialChoice={selected}
          busy={busy}
          failed={failed}
          close={() => setOpen(undefined)}
          edit={(login, signal) => void run(login, () => update(login, signal))}
          password={(login) => {
            if (active() && !document.hidden && !document.documentElement.hasAttribute('data-vault-covered'))
              password(login);
          }}
          fill={(login) => void run(login, () => confirm(login))}
        />
      )}
    </div>
  );
}

export type SiteRequest = Omit<SiteActions, 'state' | 'site'> & {
  site?: string;
  requestKey?: string;
  message?: string;
  back?: { origin: string; open: () => void };
};

async function returnToTab(back: ReturnTab) {
  if (snapshot.back !== back || document.hidden) return;
  try {
    const [manager, tab] = await Promise.all([chrome.tabs.getCurrent(), chrome.tabs.get(back.tabId)]);
    if (snapshot.back !== back || document.hidden || document.documentElement.hasAttribute('data-vault-covered'))
      return;
    if (
      !manager?.active ||
      manager.windowId !== tab.windowId ||
      tab.discarded ||
      tab.pendingUrl ||
      tab.status !== 'complete' ||
      origin(tab.url) !== back.origin ||
      Date.now() >= back.until
    ) {
      publish(lostTab, false);
      return;
    }
    await chrome.tabs.update(back.tabId, { active: true });
    if (snapshot.back === back) publish();
  } catch {
    if (snapshot.back === back) publish(lostTab, false);
  }
}

export function useSiteRequest(): SiteRequest {
  const client = useClient();
  const { request: target, back } = useSyncExternalStore(subscribe, () => snapshot);
  async function confirm(selected: Login, purpose: Purpose = 'login', replaced?: string) {
    if (typeof target !== 'object' || snapshot.request !== target || document.hidden) return;
    const policy = client.snapshot();
    function permitted(page: Target, allowed: boolean) {
      if (snapshot.request !== page) return false;
      if (!allowed || revoked(policy, client.snapshot(), page.origin)) {
        publish('Vault or site access changed. Nothing was sent. Open Vault from the website again to review logins.');
        return false;
      }
      return true;
    }
    try {
      // Reconcile dormant managers before opening a secret, then recheck
      // after the entry and tab reads immediately before disclosure.
      if (!permitted(target, await client.siteAllowed(target.origin))) return;
      const [entry] = await client.entries(selected.vaultId, [selected.revision]);
      const tab = await chrome.tabs.get(target.tabId);
      if (!permitted(target, await client.siteAllowed(target.origin))) return;
      const current = logins(client.snapshot(), target.origin).find((login) => login.id === selected.id);
      if (
        !current ||
        current.username !== selected.username ||
        !matchesLogin(entry, current, target.origin) ||
        (purpose === 'signup' &&
          (current.readOnly ||
            (replaced ? entry.parents.length !== 1 || entry.parents[0] !== replaced : entry.parents.length !== 0))) ||
        document.hidden ||
        document.documentElement.hasAttribute('data-vault-covered') ||
        tab.pendingUrl ||
        tab.status !== 'complete' ||
        origin(tab.url) !== target.origin ||
        Date.now() >= target.expires
      ) {
        publish(expiredSiteRequest);
        return;
      }
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: target.tabId, documentIds: [target.documentId] },
        world: 'ISOLATED',
        func: fill,
        args: [target, current.username, entry.value.secret, purpose],
      });
      if (snapshot.request !== target) return;
      if (frame?.frameId !== 0 || frame.documentId !== target.documentId || !frame.result) {
        publish(purpose === 'signup' ? noSignup : noForm);
        return;
      }
      publish();
      await chrome.tabs.update(target.tabId, { active: true }).catch(() => {});
    } catch {
      if (snapshot.request === target) publish(expiredSiteRequest);
    }
  }

  return {
    site: typeof target === 'object' ? target.origin : undefined,
    active() {
      if (typeof target !== 'object' || snapshot.request !== target) return false;
      if (Date.now() < target.expires) return true;
      publish(expiredSiteRequest);
      return false;
    },
    requestKey: typeof target === 'object' ? target.documentId + target.expires : undefined,
    message: typeof target === 'string' ? target : undefined,
    ...(back && { back: { origin: back.origin, open: () => void returnToTab(back) } }),
    dismiss: () => publish(),
    confirm,
  };
}

export function SiteLogins({
  openConflict,
  createVault,
  state,
  view,
  site,
  active,
  requestKey,
  message,
  back,
  dismiss,
  confirm,
}: SiteRequest & { state: State; view?: View; createVault?: () => void }) {
  const client = useClient();
  const key = requestKey ?? site;
  const [editor, setEditor] = useState<{
    key?: string;
    receipt?: Draft['site'];
    revoked?: boolean;
    password?: Login;
    draft?: Draft;
    saved?: ReactNode;
    created?: string;
    retry?: string;
    updated?: { id: string; open?: boolean };
  }>();
  const draft = editor?.draft;
  const source = draft?.site?.origin ?? editor?.password?.site ?? site;
  const { siteBlock, siteExceptions } = state;
  const [policy, remember] = useState({ siteBlock, siteExceptions });
  const [reset, restart] = useState(0);
  // Drop the chooser, including any in-flight selection, before rendering
  // another allowed snapshot. A draft can outlive its original page request.
  if (policy.siteBlock?.id !== siteBlock?.id || policy.siteExceptions !== siteExceptions) {
    remember({ siteBlock, siteExceptions });
    if (source && revoked(policy, state, source)) {
      restart(reset + 1);
      if (!editor?.revoked && !editor?.receipt)
        setEditor(editor?.draft || editor?.password ? { key: editor.key, revoked: true } : undefined);
    }
  }
  const edit = (draft: Draft) => setEditor({ key, draft });
  if (state.locked || !state.profileId) return null;
  async function update(login: Login, signal: AbortSignal) {
    if (!site || !active() || document.hidden || login.readOnly || !(await client.siteAllowed(site))) throw Error();
    if (signal.aborted || !active() || document.hidden || document.documentElement.hasAttribute('data-vault-covered'))
      return;
    const [entry] = await client.entries(login.vaultId, [login.revision]);
    if (signal.aborted) return;
    const latest = client.snapshot();
    if (
      document.hidden ||
      document.documentElement.hasAttribute('data-vault-covered') ||
      revoked(state, latest, site) ||
      latest.profileId !== state.profileId ||
      !logins(latest, site).some((candidate) => candidate.id === login.id && !candidate.readOnly) ||
      !active() ||
      !matchesLogin(entry, login, site)
    )
      throw Error();
    const next: Draft = {
      item: login.item,
      parents: [login.revision],
      value: entry.value,
      site: { vault: login.vaultId, epoch: login.epoch, origin: site },
    };
    setEditor((current) => (current === editor ? { key, draft: next } : current));
  }

  if (editor?.revoked) {
    const close = () => setEditor(undefined);
    return (
      <Prompt
        title="Site access changed"
        description="Vault closed the site review and discarded any unsaved changes. Check Logins for saved changes before trying again."
        close={close}
      >
        <Button onClick={close}>Back to Vault</Button>
      </Prompt>
    );
  }
  if (editor?.receipt) {
    const receipt = editor.receipt;
    const vault = state.vaults.find(
      ({ directory }) => directory.id === receipt.vault && directory.epoch === receipt.epoch,
    );
    const ambiguous = vault && state.vaults.some((other) => other !== vault && other.name === vault.name);
    const close = () => setEditor(undefined);
    return (
      <Prompt
        title="Login saved in Vault"
        description={<bdi className="wrap-anywhere">{receipt.origin}</bdi>}
        close={close}
      >
        <div className="grid gap-4 wrap-anywhere">
          {vault && (
            <p>
              Saved in <bdi className="font-semibold">{vault.name}</bdi>
              {ambiguous && (
                <>
                  {' '}
                  <Reference value={vault.directory.id} label="Vault" peers={state.vaults.map((v) => v.directory.id)} />
                </>
              )}
              .
            </p>
          )}
          <p>The original page request ended. Nothing was sent to the website.</p>
          <p>Find the saved login under Logins. To fill a sign-in form, open Vault from the sign-in page again.</p>
          <Button onClick={close}>Done</Button>
        </div>
      </Prompt>
    );
  }
  // A draft is a local edit. Keep it bound to its original vault and site even
  // if the user navigates away from the page or the separate fill grant expires.
  if (editor?.password) {
    return (
      <PasswordChange
        login={editor.password}
        fromSite
        afterSave={
          editor.key === key && site === editor.password.site
            ? (login, action) => {
                if (!active() || document.hidden || document.documentElement.hasAttribute('data-vault-covered')) {
                  if (action === 'done') setEditor(undefined);
                  return;
                }
                setEditor({
                  key,
                  saved: 'Password saved in Vault',
                  ...(action === 'signup'
                    ? { retry: login.id }
                    : { updated: { id: login.id, open: action === 'login' } }),
                });
              }
            : undefined
        }
        close={() => setEditor({ key: editor.key })}
      />
    );
  }
  if (editor && draft?.site) {
    const close = () => setEditor({ key: editor.key });
    const destination = state.vaults.find((candidate) => candidate.directory.id === draft.site?.vault);
    if (
      !destination ||
      blocked(state, draft.site.origin) ||
      state.delegation ||
      !writable(destination, state.profileId, draft.item) ||
      destination.directory.epoch !== draft.site.epoch
    )
      return (
        <Prompt
          title="Vault access changed"
          description="Check the destination before saving this login again."
          close={close}
        >
          <Button onClick={close}>Close</Button>
        </Prompt>
      );
    return (
      <Editor
        key={draft.item}
        editExisting={editor.key === key && draft.site.origin === site ? update : undefined}
        view={destination}
        groups={group(destination.heads)}
        draft={draft}
        close={close}
        done={() => {
          if (!site || editor.key !== key || draft.site?.origin !== site || !active()) {
            setEditor({ receipt: draft.site });
            return;
          }
          // Sign-up is limited to initial saves. An edit can return only to sign-in
          // review for the single child of the revision that opened this editor.
          const result = logins(client.snapshot(), site).find(
            (login) =>
              (login.item === draft.item || (!draft.parents.length && login.account === draft.item && login.initial)) &&
              login.vaultId === destination.directory.id &&
              login.epoch === destination.directory.epoch &&
              login.audience.key === itemAudience(destination, state.profileId!, draft.item).key &&
              !login.readOnly,
          );
          // A deliberately separate branch is still unresolved. The live
          // conflict notice owns the next step until the user merges it.
          if (
            !result &&
            siteConflicts(client.snapshot(), site).some(
              (row) => row.item === draft.item && row.vault === destination.directory.id,
            )
          ) {
            setEditor({ key: editor.key });
            return;
          }
          setEditor({
            created: !draft.parents.length && result?.initial ? result.id : undefined,
            updated:
              draft.parents.length === 1 && result?.prior && result.prior === draft.parents[0]
                ? { id: result.id }
                : undefined,
            key: editor.key,
            saved: draft.parents.length ? (
              'Login updated'
            ) : (
              <>
                Login saved locally in <bdi>{destination.name}</bdi> ·{' '}
                {access.readers(itemAudience(destination, state.profileId!, draft.item).readers)}
                {draft.showVaultId && (
                  <>
                    {' '}
                    <Reference
                      value={destination.directory.id}
                      label="Vault"
                      peers={state.vaults.map((v) => v.directory.id)}
                    />
                  </>
                )}
              </>
            ),
          });
        }}
      />
    );
  }
  if (message)
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
        <div role="status" className="min-w-0 flex-1 basis-64 text-sm [overflow-wrap:anywhere]">
          {back && <bdi className="block font-medium">{back.origin}</bdi>}
          {message}
        </div>
        {back && (
          <Button variant="outline" onClick={back.open}>
            Return to tab
          </Button>
        )}
        <Button variant="ghost" onClick={dismiss}>
          Dismiss
        </Button>
      </div>
    );
  if (!site) return null;
  return (
    <Choose
      openConflict={openConflict}
      saved={editor?.key === key ? editor?.saved : undefined}
      restore={editor?.key === key}
      retry={editor?.key === key ? editor?.retry : undefined}
      updated={editor?.key === key ? editor?.updated : undefined}
      created={editor?.key === key ? editor?.created : undefined}
      password={(password) => setEditor({ key, password })}
      update={update}
      active={active}
      key={JSON.stringify([key, reset])}
      site={site}
      dismiss={dismiss}
      confirm={confirm}
      edit={edit}
      state={state}
      current={view}
      createVault={createVault}
    />
  );
}
