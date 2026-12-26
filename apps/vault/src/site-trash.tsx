import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { logins, matchesLogin, trashedLogins, type Login } from './site-logins';
import { Account, useLoginChoice } from './site-login-picker';
import { useProfileDestination } from './vault-profile';
import { CancelPrompt, Failure, Prompt, useClient, useTask } from './ui';

function personal(login: Login) {
  return !login.readOnly && !login.audience.readers && !login.audience.standby;
}

export function SiteTrash({
  site,
  trash,
  matches,
  active,
  close,
  review,
}: {
  site: string;
  trash: Login[];
  matches: Login[];
  active: () => boolean;
  close: () => void;
  review: (id: string) => void;
}) {
  const client = useClient();
  const { selected, focusReview, back, choices } = useLoginChoice(trash);
  const identity = useProfileDestination(selected?.id ?? '');
  const [restored, setRestored] = useState<string>();
  const result = matches.find((login) => login.id === restored);
  const { pending, error, run, clearError } = useTask();
  useEffect(() => {
    if (!selected) clearError();
  }, [selected?.id]);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const outcome = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (restored !== undefined) outcome.current?.focus();
  }, [restored]);
  function ready() {
    return (
      mounted.current && active() && !document.hidden && !document.documentElement.hasAttribute('data-vault-covered')
    );
  }
  function recover(login: Login) {
    run(async () => {
      if (!ready() || !personal(login) || !(await client.siteAllowed(site)))
        throw Error('Check your site access and try again.');
      if (!ready()) return;
      identity.check();
      const preview = await client.previewRestore(login.vaultId, { mode: 'trash', source: login.revision });
      const [entry] = await client.entries(login.vaultId, [login.revision]);
      if (!matchesLogin(entry, login, site, true))
        throw Error('No available password for this login. Check Trash and History in its vault.');
      if (!(await client.siteAllowed(site)) || !ready()) throw Error('This request ended. Check your site access.');
      identity.check();
      if (!trashedLogins(client.snapshot(), site).some((current) => current.id === login.id && personal(current)))
        throw Error('The login or its access changed. Review Trash again.');
      await client.restore(login.vaultId, preview);
      const saved = logins(client.snapshot(), site).find(
        (current) =>
          current.vaultId === login.vaultId &&
          current.item === login.item &&
          current.prior === login.revision &&
          current.username === login.username &&
          current.epoch === login.epoch &&
          current.audience.key === login.audience.key &&
          personal(current),
      );
      setRestored(saved?.id ?? '');
    });
  }
  return (
    <Prompt
      title={restored !== undefined ? 'Login restored' : selected ? 'Review deleted login' : 'Logins in trash'}
      description={<bdi className="wrap-anywhere font-semibold text-foreground">{site}</bdi>}
      close={close}
    >
      {restored !== undefined ? (
        <div className="grid gap-4" tabIndex={-1} ref={outcome}>
          {result && <Account login={result} review showId />}
          <p role="status">
            Nothing was sent to the website.{!result && ' Check the login in Vault before continuing.'}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              Done
            </Button>
            {result && (
              <Button
                onClick={() => {
                  if (ready()) review(result.id);
                }}
              >
                Review restored login
              </Button>
            )}
          </div>
        </div>
      ) : pending ? (
        <p role="status">Restoring login…</p>
      ) : selected ? (
        <div className="grid gap-4">
          {identity.destination}
          <div tabIndex={-1} ref={focusReview} className="rounded-lg bg-muted p-3">
            <Account login={selected} review />
          </div>
          {personal(selected) ? (
            <>
              {matches.some((login) => login.username === selected.username) && (
                <p className="font-medium">
                  This username is already saved for this site. Existing logins will be kept.
                </p>
              )}
              <p>Restore the entire item to its original vault. Nothing will be filled on the website.</p>
              {identity.review}
            </>
          ) : (
            <p>
              {selected.readOnly
                ? 'Read-only. Ask an editor to restore this item.'
                : 'Restoring could give others access to older details. Review the readers and Trash in this vault.'}
            </p>
          )}
          <Failure message={error} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {back(pending)}
            <CancelPrompt />
            {personal(selected) && (
              <Button disabled={identity.blocked} onClick={() => recover(selected)}>
                Restore login
              </Button>
            )}
          </div>
        </div>
      ) : trash.length ? (
        choices
      ) : (
        <div className="grid gap-4">
          <p role="status">The item left Trash or your access changed. Check your logins again.</p>
          <Button onClick={close}>Done</Button>
        </div>
      )}
    </Prompt>
  );
}
