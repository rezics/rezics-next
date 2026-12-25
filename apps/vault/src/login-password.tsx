import { useLayoutEffect, useRef, useState } from 'react';
import type { Entry, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Account } from './site-login-picker';
import { origin } from './site-origin';
import { logins, savedLogins, matchesLogin, type Login } from './site-logins';
import { useProfileDestination } from './vault-profile';
import { useEditorActivity } from './editor-activity';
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
  close,
}: {
  login: Login;
  fromSite?: boolean;
  close: () => void;
}) {
  useEditorActivity();
  const [login, select] = useState(initial);
  const client = useClient();
  const identity = useProfileDestination(login.id);
  const { pending, run, error, clearError } = useTask();
  const [shown, reveal] = useReveal();
  const [restore, setRestore] = useState(false);
  const [saved, setSaved] = useState(false);
  const [entered, setEntered] = useState(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { site, prior, audience } = login;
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
  const undo =
    saved &&
    personal &&
    latest &&
    latest.prior === login.revision &&
    latest.audience.key === audience.key &&
    latest.epoch === login.epoch &&
    latest.username === login.username
      ? latest
      : undefined;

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
      setEntered(false);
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
          {undo ? (
            <Account login={undo} review />
          ) : (
            <p role="status">
              Saved in <bdi>{login.vault}</bdi>.
            </p>
          )}
          <p>Nothing was sent to the website.{!undo && ' Review earlier versions in History.'}</p>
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
            save(restore ? '' : String(new FormData(event.currentTarget).get('password') ?? ''));
          }}
        >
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
                  required
                  disabled={pending}
                  onChange={(event) => {
                    setEntered(!!event.target.value);
                    clearError();
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" type="button" aria-pressed={shown} onClick={() => reveal(!shown)}>
                    {shown ? 'Hide password' : 'Show password'}
                  </Button>
                  {prior && personal && !entered && (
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
              </div>
              {!personal && prior && (
                <p className="text-xs text-muted-foreground">For shared logins, review older versions in History.</p>
              )}
            </>
          )}
          <p className="text-sm text-muted-foreground">
            Only the saved password changes. Vault won’t change or fill anything on the website.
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
            <Button type="submit" disabled={pending || identity.blocked || (!entered && !restore)}>
              {restore ? 'Restore password' : 'Save password'}
            </Button>
          </div>
        </form>
      )}
    </Prompt>
  );
}
