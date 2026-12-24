/// <reference types="chrome" />
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Entry, State, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { access } from './messages';
import { AddSiteLogin, destinations } from './site-login-destination';
import { SiteLoginPicker } from './site-login-picker';
import { folderPath } from './folders';
import { blocked, exceptionsUnavailable, SiteControl } from './site-exceptions';
import { Editor, type Draft } from './editor';
import { group, itemAudience, writable } from './model';
import { Prompt, useClient } from './ui';

type Target = { tabId: number; documentId: string; entry: string; origin: string; expires: number };
type Request = Target | string | undefined;
export const expiredSiteRequest =
  'The page changed or the request expired. Return to the login page and choose Vault in the toolbar to try again.';
const unsupported =
  'Vault cannot access this page. Check that the HTTPS page has loaded and that extensions are allowed on this site, then open Vault again.';
const noForm = 'Vault could not find a single supported login form. Check the page and enter your login manually.';

let request: Request;
let generation = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function publish(next?: Request) {
  generation++;
  clearTimeout(expiry);
  request = next;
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
  function revoke(tabId: number) {
    if (typeof request === 'object' && request.tabId === tabId) publish(expiredSiteRequest);
  }
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (change.status === 'loading' || change.url !== undefined || change.discarded) revoke(id);
  });
  chrome.tabs.onRemoved.addListener(revoke);
  chrome.tabs.onReplaced.addListener((_, removed) => revoke(removed));
  const refresh = () => void claim();
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message === 'vault-target-ready' && sender.id === chrome.runtime.id && !sender.tab) refresh();
  });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', () => publish());
  refresh();
}

function origin(value?: string) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || value.includes('\\')) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.origin;
  } catch {
    // A free-form host or path is not a verified HTTPS origin.
  }
}

function logins(state: State, site: string) {
  const profile = state.profileId;
  if (state.locked || !profile || blocked(state, site)) return [];
  const counts = new Map<string, number>();
  const prefixes = new Map<string, number>();
  const items = new Map<string, number>();
  const matches = state.vaults.flatMap((view) => {
    const groups = group(view.heads);
    return Array.from(groups.values()).flatMap((versions) => {
      const current = versions[0];
      if (
        !current ||
        versions.length !== 1 ||
        current.deleted ||
        current.destroyed ||
        current.redacted ||
        current.invalid
      )
        return [];
      const { kind, title, username, url, folder } = current.value;
      if (kind !== 'login' || typeof username !== 'string' || !username || !current.hasSecret || origin(url) !== site)
        return [];
      const path = folderPath(groups, folder)
        .map((row) => row.value.title)
        .join(' / ');
      const audience = itemAudience(view, profile, current.item);
      const readOnly = !!state.delegation || !writable(view, profile, current.item);
      const label = JSON.stringify([title, username, view.name, path, audience.readers, readOnly]);
      counts.set(label, (counts.get(label) ?? 0) + 1);
      const prefix = current.item.slice(0, 8);
      prefixes.set(prefix, (prefixes.get(prefix) ?? 0) + 1);
      items.set(current.item, (items.get(current.item) ?? 0) + 1);
      return [
        {
          // A change to the reviewed location or audience also invalidates the choice.
          id: JSON.stringify([current.id, current.item, view.directory.epoch, audience.key, label]),
          item: current.item,
          epoch: view.directory.epoch,
          title,
          username,
          path,
          audience,
          readOnly,
          label,
          prefix,
          revision: current.id,
          vaultId: view.directory.id,
          vault: view.name,
        },
      ];
    });
  });
  return matches.map(({ label, prefix, ...login }) => ({
    ...login,
    duplicate: counts.get(label)! > 1,
    shortId: prefixes.get(prefix) === 1 ? prefix : login.item,
    repeatedItem: items.get(login.item)! > 1,
  }));
}

// Chrome serializes this function into the isolated world of the original document.
// Inspect form structure only. Return a status, never page data.
function fill(target: Target, username: string, password: string) {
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
  if (!secret || passwords.length !== 1 || !form) return false;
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
  const accounts = inputs.filter((input) => input.form === form && (input.type === 'text' || input.type === 'email'));
  const account = accounts[0];
  if (!account || accounts.length !== 1) return false;
  function usable(input: HTMLInputElement, fields: string[]) {
    const rect = input.getBoundingClientRect();
    const tokens = (input.getAttribute('autocomplete') ?? '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((v) => v !== 'webauthn');
    const hint = tokens.at(-1);
    if (hint && hint !== 'on' && hint !== 'off' && !fields.includes(hint)) return false;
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
    return true;
  }
  if (!usable(account, ['username', 'email']) || !usable(secret, ['current-password'])) return false;
  account.value = username;
  secret.value = password;
  for (const input of [account, secret]) input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export type Login = ReturnType<typeof logins>[number];

function matchesLogin(
  entry: Entry | undefined,
  login: Login,
  site: string,
): entry is Entry & { value: { secret: string } } {
  return (
    !!entry &&
    entry.id === login.revision &&
    entry.item === login.item &&
    !entry.deleted &&
    !entry.redacted &&
    !entry.destroyed &&
    !entry.invalid &&
    entry.value.kind === 'login' &&
    !!entry.value.secret &&
    entry.value.username === login.username &&
    origin(entry.value.url) === site
  );
}

type SiteActions = {
  active: () => boolean;
  state: State;
  site: string;
  confirm: (login: Login) => Promise<void>;
  dismiss: () => void;
};

function Choose({
  site,
  active,
  state,
  current,
  createVault,
  confirm,
  dismiss,
  edit,
  restore,
}: SiteActions & {
  restore: boolean;
  current?: View;
  createVault?: () => void;
  edit: (draft: Draft) => void;
}) {
  const client = useClient();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!restore) return;
    // Wait until the closing dialog has restored its own focus.
    const frame = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [restore]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const denied = blocked(state, site);
  const views = destinations(state);
  const create = views.length > 0;
  const matches = useMemo(() => logins(state, site), [state, site]);
  useEffect(() => {
    if (!matches.length) setOpen(false);
  }, [matches.length]);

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

  async function update(login: Login) {
    const [entry] = await client.entries(login.vaultId, [login.revision]);
    const latest = client.snapshot();
    if (
      document.hidden ||
      document.documentElement.hasAttribute('data-vault-covered') ||
      latest.profileId !== state.profileId ||
      !editable(latest, login) ||
      !logins(latest, site).some((candidate) => candidate.id === login.id) ||
      !active() ||
      !matchesLogin(entry, login, site)
    ) {
      setFailed(login.id);
      return;
    }
    edit({
      item: login.item,
      parents: [login.revision],
      value: entry.value,
      site: { vault: login.vaultId, epoch: login.epoch, origin: site },
    });
  }

  return (
    <div ref={panel} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
      <div className="min-w-0 flex-auto [overflow-wrap:anywhere]">
        <p className="font-medium">
          {denied ? 'Logins blocked for' : 'Logins for'} <bdi>{site}</bdi>
        </p>
        {state.siteExceptions === null && <p role="alert">{exceptionsUnavailable}</p>}
        {!denied && !matches.length && (!create || state.vaults.some((vault) => vault.heads.length > 0)) && (
          <p className="text-muted-foreground">
            {state.vaults.length === 0
              ? state.signedIn && !state.lastSync
                ? 'Sync Vault to check for saved logins.'
                : 'Create a vault to save a login for this site.'
              : create
                ? 'No matching login. Add one or check for conflicting versions.'
                : state.delegation
                  ? 'No matching login. Open your own profile to add one.'
                  : 'No writable vaults. Create one to save a login.'}
          </p>
        )}
      </div>
      {!!matches.length && (
        <Button
          disabled={busy}
          onClick={() => {
            if (active()) {
              setFailed(undefined);
              setOpen(true);
            }
          }}
        >
          {matches.length === 1 ? 'Review login' : 'Choose a login (' + matches.length + ')'}
        </Button>
      )}
      {!denied && !state.delegation && (
        <AddSiteLogin
          views={views}
          site={site}
          state={state}
          current={current}
          edit={edit}
          active={active}
          createVault={createVault}
          disabled={busy}
        />
      )}
      {!state.delegation && state.siteExceptions !== null && (
        <SiteControl site={site} denied={denied} active={active} />
      )}
      <Button variant="ghost" disabled={busy} onClick={dismiss}>
        Dismiss
      </Button>
      {open && !!matches.length && (
        <SiteLoginPicker
          site={site}
          matches={matches}
          busy={busy}
          failed={failed}
          close={() => setOpen(false)}
          edit={(login) => void run(login, () => update(login))}
          fill={(login) => void run(login, () => confirm(login))}
        />
      )}
    </div>
  );
}

function editable(state: State, login: Login) {
  const view = state.vaults.find((v) => v.directory.id === login.vaultId);
  return (
    !state.locked &&
    !state.delegation &&
    state.profileId &&
    view &&
    view.directory.epoch === login.epoch &&
    writable(view, state.profileId, login.item)
  );
}

export type SiteRequest = Omit<SiteActions, 'state' | 'site'> & {
  site?: string;
  requestKey?: string;
  message?: string;
};

export function useSiteRequest(): SiteRequest {
  const client = useClient();
  const target = useSyncExternalStore(subscribe, () => request);
  async function confirm(selected: Login) {
    if (typeof target !== 'object' || request !== target || document.hidden) return;
    try {
      const [entry] = await client.entries(selected.vaultId, [selected.revision]);
      const tab = await chrome.tabs.get(target.tabId);
      const allowed = await client.siteAllowed(target.origin);
      if (request !== target) return;
      const current = logins(client.snapshot(), target.origin).find((login) => login.id === selected.id);
      if (
        !allowed ||
        !current ||
        current.username !== selected.username ||
        !matchesLogin(entry, current, target.origin) ||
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
        args: [target, current.username, entry.value.secret],
      });
      if (request !== target) return;
      if (frame?.frameId !== 0 || frame.documentId !== target.documentId || !frame.result) {
        publish(noForm);
        return;
      }
      publish();
      await chrome.tabs.update(target.tabId, { active: true }).catch(() => {});
    } catch {
      if (request === target) publish(expiredSiteRequest);
    }
  }

  return {
    site: typeof target === 'object' ? target.origin : undefined,
    active() {
      if (typeof target !== 'object' || request !== target) return false;
      if (Date.now() < target.expires) return true;
      publish(expiredSiteRequest);
      return false;
    },
    requestKey: typeof target === 'object' ? target.documentId + target.expires : undefined,
    message: typeof target === 'string' ? target : undefined,
    dismiss: () => publish(),
    confirm,
  };
}

export function SiteLogins({
  createVault,
  state,
  view,
  site,
  active,
  requestKey,
  message,
  dismiss,
  confirm,
}: SiteRequest & { state: State; view?: View; createVault?: () => void }) {
  const key = requestKey ?? site;
  const [editor, setEditor] = useState<{ key?: string; draft?: Draft; saved?: ReactNode }>();
  const draft = editor?.draft;
  const edit = (draft: Draft) => setEditor({ key, draft });
  if (state.locked || !state.profileId) return null;
  // A draft is a local edit. Keep it bound to its original vault and site even
  // if the user navigates away from the page or the separate fill grant expires.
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
        view={destination}
        groups={group(destination.heads)}
        draft={draft}
        close={close}
        done={() => {
          setEditor({
            key: editor.key,
            saved: draft.parents.length ? (
              'Login updated'
            ) : (
              <>
                Login saved in <bdi>{destination.name}</bdi> ·{' '}
                {access.readers(itemAudience(destination, state.profileId!, draft.item).readers)}
                {draft.site?.showVaultId && (
                  <>
                    {' '}
                    · Vault ID <bdi>{destination.directory.id}</bdi>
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
      <div className="mt-2 flex items-center justify-between gap-2" role="status">
        <span>{message}</span>
        <Button variant="ghost" onClick={dismiss}>
          Dismiss
        </Button>
      </div>
    );
  if (!site) return null;
  return (
    <>
      {!blocked(state, site) && editor?.key === key && editor?.saved && (
        <p role="status" className="wrap-anywhere">
          {editor.saved}
        </p>
      )}
      <Choose
        restore={editor?.key === key}
        active={active}
        key={key}
        site={site}
        dismiss={dismiss}
        confirm={confirm}
        edit={edit}
        state={state}
        current={view}
        createVault={createVault}
      />
    </>
  );
}
