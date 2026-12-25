import { useLayoutEffect, useRef, useState } from 'react';
import type { Entry, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { PasswordHistory, passwordVersions, versionName, type LoginVersion } from './password-history';
import { PasswordGenerator } from './password-generator';
import { Account } from './site-login-picker';
import { origin } from './site-origin';
import { logins, savedLogins, matchesLogin, type Login } from './site-logins';
import { useProfileDestination } from './vault-profile';
import { IdleWarning, useEditorActivity } from './editor-activity';
import { CancelPrompt, date, Failure, Field, Prompt, useClient, useReveal, useTask } from './ui';

export type PasswordAction = { login: Login; history?: boolean };
export function ManagePassword({
  view,
  row,
  manage,
}: {
  view: View;
  row: Entry;
  manage: (action: PasswordAction) => void;
}) {
  const client = useClient();
  const site = origin(row.value.url);
  const login =
    site &&
    savedLogins(client.snapshot(), site).find(
      (match) => match.vaultId === view.directory.id && match.revision === row.id && !match.readOnly,
    );
  if (!login) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => manage({ login })}>
        Update password
      </Button>
      {login.prior &&
        !login.audience.readers &&
        !login.audience.standby &&
        view.directory.owner === client.snapshot().profileId && (
          <Button variant="outline" onClick={() => manage({ login, history: true })}>
            Recover password
          </Button>
        )}
    </div>
  );
}

const stale = 'This login or its access changed. Open the login again to review it.';

export function PasswordChange({
  login: initial,
  history = false,
  fromSite = false,
  afterSave,
  close,
}: PasswordAction & {
  fromSite?: boolean;
  afterSave?: (login: Login, action: 'login' | 'signup' | 'done') => void;
  close: () => void;
}) {
  const [login, select] = useState(initial);
  const client = useClient();

  const { pending, run, error, clearError } = useTask();
  const [shown, reveal] = useReveal();
  const [restore, setRestore] = useState(history);
  const [version, choose] = useState<LoginVersion>();
  const identity = useProfileDestination(JSON.stringify([login.id, restore, version?.revision]));
  const [saved, setSaved] = useState<{ id?: string; signup: boolean }>();
  useEditorActivity(saved ? undefined : fromSite ? 'site' : 'login');
  const [draft, change] = useState('');
  const [generated, markGenerated] = useState(false);
  const review = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (version) review.current?.focus();
  }, [version]);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { site, prior, audience } = login;
  const ended = fromSite && !afterSave;
  // A reader added without history must not receive a historical secret through a shortcut.
  const state = client.snapshot();
  const personal =
    !audience.readers &&
    !audience.standby &&
    state.vaults.some((view) => view.directory.id === login.vaultId && view.directory.owner === state.profileId);
  function candidate() {
    const state = client.snapshot();
    if (state.delegation) return;
    return (fromSite ? logins : savedLogins)(state, site).find(
      (match) => match.item === login.item && match.vaultId === login.vaultId && !match.readOnly,
    );
  }
  const latest = candidate();
  const result =
    saved &&
    latest &&
    latest.id === saved.id &&
    latest.prior === login.revision &&
    latest.audience.key === audience.key &&
    latest.epoch === login.epoch &&
    latest.username === login.username
      ? latest
      : undefined;
  const undo = personal && result;

  function save(password: string) {
    run(async () => {
      if (candidate()?.id !== login.id) throw Error(stale);
      const source = version?.revision;
      if (restore) {
        if (!version || !personal) throw Error(stale);
        const choices = await passwordVersions(client, login);
        if (fromSite && !(await client.siteAllowed(site))) throw Error(stale);
        if (!mounted.current || document.hidden || document.documentElement.hasAttribute('data-vault-covered')) return;
        if (
          candidate()?.id !== login.id ||
          !choices.some(
            (choice) =>
              choice.revision === source &&
              choice.recorded === version.recorded &&
              choice.distance === version.distance,
          )
        )
          throw Error(stale);
      }
      const ids = restore && source && personal ? [login.revision, source] : [login.revision];
      const entries = await client.entries(login.vaultId, ids);
      const entry = entries.find((e) => e.id === login.revision);
      if (!matchesLogin(entry, login, site)) throw Error(stale);
      if (restore) {
        const previous = entries.find((e) => e.id === source);
        if (
          !personal ||
          !source ||
          entry.parents.length !== 1 ||
          entry.parents[0] !== prior ||
          !matchesLogin(previous, { ...login, revision: source }, site)
        )
          throw Error('No available previous password for this account and website. Review History in this vault.');
        password = previous.value.secret;
      }
      if (fromSite && !(await client.siteAllowed(site))) throw Error(stale);
      if (!mounted.current || document.hidden || document.documentElement.hasAttribute('data-vault-covered')) return;
      identity.check();
      if (!password || candidate()?.id !== login.id) throw Error(stale);
      await client.save(login.vaultId, [
        {
          item: login.item,
          parents: [login.revision],
          value: { ...entry.value, secret: password },
        },
      ]);
      // Bind any offer to this exact saved child. A later update or undo cannot inherit it.
      const savedLogin = candidate();
      setSaved({ id: savedLogin?.prior === login.revision ? savedLogin.id : undefined, signup: generated && !restore });
      change('');
      markGenerated(false);
      reveal(false);
    });
  }
  if (!latest || (!saved && latest.id !== login.id && !pending)) {
    return (
      <Prompt title="Login changed" description={stale} close={close}>
        <Button onClick={close}>Close</Button>
      </Prompt>
    );
  }
  const choosing = restore && !version;
  const title = choosing ? 'Recover password' : restore ? 'Restore saved password' : 'Update password';
  return (
    <Prompt
      title={saved ? 'Password saved in Vault' : title}
      description={<bdi className="wrap-anywhere font-semibold text-foreground">{site}</bdi>}
      close={close}
    >
      {saved ? (
        <div className="grid gap-4 wrap-anywhere">
          {result ? (
            <Account login={result} review />
          ) : (
            <p role="status">
              Saved in <bdi>{login.vault}</bdi>.
            </p>
          )}
          <p>Nothing was sent to the website.{!undo && ' Review earlier versions in History.'}</p>
          {ended && (
            <p role="status">The page request ended. Open Vault from the sign-in page again to fill a login.</p>
          )}
          {afterSave && result && saved.signup && (
            <div className="grid gap-2">
              <p>Retrying sign-up? Clear the website fields first.</p>
              <Button variant="outline" onClick={() => afterSave(result, 'signup')}>
                Review sign-up
              </Button>
            </div>
          )}
          {afterSave && result && !restore && (
            <Button variant="outline" onClick={() => afterSave(result, 'login')}>
              Review updated login
            </Button>
          )}
          {undo && !restore && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const [previous] = await passwordVersions(client, undo);
                  if (
                    !mounted.current ||
                    document.hidden ||
                    document.documentElement.hasAttribute('data-vault-covered')
                  )
                    return;
                  if (candidate()?.id !== undo.id) throw Error(stale);
                  if (!previous || previous.revision !== login.revision)
                    throw Error('This version cannot be restored here. Review History in the original vault.');
                  select(undo);
                  setSaved(undefined);
                  setRestore(true);
                  choose(previous);
                })
              }
            >
              Review undo
            </Button>
          )}
          <Failure message={error} />
          <Button onClick={() => (afterSave && result && !restore ? afterSave(result, 'done') : close())}>Done</Button>
        </div>
      ) : (
        <form
          className="grid min-w-0 gap-4"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (choosing || pending || identity.blocked) return;
            save(restore ? '' : draft);
          }}
        >
          <IdleWarning />
          {identity.destination}
          <div className="rounded-lg bg-muted p-3">
            <Account login={login} review />
          </div>
          {choosing ? (
            <PasswordHistory login={login} choose={choose} />
          ) : version ? (
            <div className="grid gap-2">
              <div tabIndex={-1} ref={review} className="outline-none" role="status">
                <p className="font-semibold">{versionName(version)}</p>
                <p>{date(version.recorded)}</p>
              </div>
              <p>Restore only the password from this version. Keep the current notes and all other fields.</p>
            </div>
          ) : (
            <>
              <div className="grid min-w-0 gap-2">
                <Field
                  label="New password"
                  type={shown ? 'text' : 'password'}
                  name="password"
                  value={draft}
                  required
                  disabled={pending}
                  onChange={(event) => {
                    change(event.target.value);
                    markGenerated(false);
                    clearError();
                  }}
                />
                <PasswordGenerator
                  generated={generated}
                  disabled={pending}
                  generate={(secret) => {
                    reveal(false);
                    change(secret);
                    markGenerated(true);
                    clearError();
                  }}
                >
                  <Button variant="ghost" type="button" aria-pressed={shown} onClick={() => reveal(!shown)}>
                    {shown ? 'Hide password' : 'Show password'}
                  </Button>
                </PasswordGenerator>
                {generated && (
                  <p role="status" className="text-sm">
                    Generated {draft.length} characters.
                  </p>
                )}
                {prior && personal && !draft && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      clearError();
                      reveal(false);
                      setRestore(true);
                    }}
                  >
                    Recover password
                  </Button>
                )}
              </div>
              {!personal && prior && (
                <p className="text-xs text-muted-foreground">For shared logins, review older versions in History.</p>
              )}
            </>
          )}
          <p role="status" className="text-sm text-muted-foreground">
            {ended && <strong className="text-foreground">The page request ended. </strong>}
            Saving replaces this password in Vault only. The website stays unchanged.
          </p>
          {!choosing && identity.review}
          <Failure message={error} />
          <div className="flex flex-wrap justify-end gap-2">
            {restore && (!choosing || !history) && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  clearError();
                  if (version) choose(undefined);
                  else setRestore(false);
                }}
              >
                Back
              </Button>
            )}
            {!pending && <CancelPrompt />}
            {!choosing && (
              <Button type="submit" disabled={pending || identity.blocked || (!draft && !restore)}>
                {restore ? 'Restore password' : 'Save password'}
              </Button>
            )}
          </div>
        </form>
      )}
    </Prompt>
  );
}
