import { useLayoutEffect, useRef, useState } from 'react';
import type { Entry, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { PasswordGenerator } from './password-generator';
import { Account } from './site-login-picker';
import { origin } from './site-origin';
import { logins, savedLogins, matchesLogin, type Login } from './site-logins';
import { useProfileDestination } from './vault-profile';
import { IdleWarning, useEditorActivity } from './editor-activity';
import { CancelPrompt, date, Failure, Field, Prompt, useClient, useReveal, useTask } from './ui';

export function ManagePassword({ view, row }: { view: View; row: Entry }) {
  const client = useClient();
  const [editing, edit] = useState<Login>();
  const site = origin(row.value.url);
  const login =
    site &&
    savedLogins(client.snapshot(), site).find(
      (match) => match.vaultId === view.directory.id && match.revision === row.id && !match.readOnly,
    );
  if (!login) return null;
  return (
    <div>
      <Button variant="outline" onClick={() => edit(login)}>
        Update password
      </Button>
      {editing && <PasswordChange login={editing} close={() => edit(undefined)} />}
    </div>
  );
}

const stale = 'This login or its access changed. Open the login again to review it.';

export function PasswordChange({
  login: initial,
  fromSite = false,
  retry,
  close,
}: {
  login: Login;
  fromSite?: boolean;
  retry?: (login: Login) => void;
  close: () => void;
}) {
  const [login, select] = useState(initial);
  const client = useClient();
  const identity = useProfileDestination(login.id);
  const { pending, run, error, clearError } = useTask();
  const [shown, reveal] = useReveal();
  const [restore, setRestore] = useState(false);
  const [saved, setSaved] = useState(false);
  useEditorActivity(saved ? undefined : fromSite ? 'site' : 'login');
  const [draft, change] = useState('');
  const [generated, markGenerated] = useState(false);
  const [replacement, setReplacement] = useState<string>();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { site, prior, audience } = login;
  const ended = fromSite && !retry;
  // A reader added without history must not receive a historical secret through a shortcut.
  const personal = !audience.readers && !audience.standby;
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
      const ids = restore && prior && personal ? [login.revision, prior] : [login.revision];
      const entries = await client.entries(login.vaultId, ids);
      const entry = entries.find((e) => e.id === login.revision);
      if (!matchesLogin(entry, login, site)) throw Error(stale);
      if (restore) {
        const previous = entries.find((e) => e.id === prior);
        if (
          !personal ||
          !prior ||
          entry.parents.length !== 1 ||
          entry.parents[0] !== prior ||
          !matchesLogin(previous, { ...login, revision: prior }, site)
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
      setReplacement(
        generated && !restore && retry && savedLogin?.prior === login.revision ? savedLogin.id : undefined,
      );
      change('');
      markGenerated(false);
      reveal(false);
      setSaved(true);
    });
  }
  const title = restore ? 'Restore saved password' : 'Update password';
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
          {retry && result && replacement === result.id && (
            <div className="grid gap-2">
              <p>Retrying sign-up? Clear the website fields first.</p>
              <Button variant="outline" onClick={() => retry(result)}>
                Review sign-up
              </Button>
            </div>
          )}
          {undo && !restore && (
            <Button
              variant="outline"
              onClick={() => {
                select(undo);
                setSaved(false);
                setRestore(true);
              }}
            >
              Review undo
            </Button>
          )}
          <Button onClick={close}>Done</Button>
        </div>
      ) : latest?.id !== login.id && !pending ? (
        <div className="grid gap-4">
          <Failure message={stale} />
          <Button onClick={close}>Close</Button>
        </div>
      ) : (
        <form
          className="grid min-w-0 gap-4"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending || identity.blocked) return;
            save(restore ? '' : draft);
          }}
        >
          <IdleWarning />
          {identity.destination}
          <div className="rounded-lg bg-muted p-3">
            <Account login={login} review />
          </div>
          {restore ? (
            <div className="grid gap-2">
              <p>
                Use only the password from the previous version of this login
                {login.recorded && <> before {date(login.recorded)}</>}.
              </p>
              <p>
                It must match this username and website. Other fields stay as they are. The password may be unchanged.
              </p>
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
                    Use previous version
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
          {identity.review}
          <Failure message={error} />
          <div className="flex flex-wrap justify-end gap-2">
            {restore && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  clearError();
                  setRestore(false);
                }}
              >
                Back
              </Button>
            )}
            {!pending && <CancelPrompt />}
            <Button type="submit" disabled={pending || identity.blocked || (!draft && !restore)}>
              {restore ? 'Restore password' : 'Save password'}
            </Button>
          </div>
        </form>
      )}
    </Prompt>
  );
}
