import { useEffect, useMemo, useRef, useState } from 'react';
import type { State } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { SiteLoginPicker } from './site-login-picker';
import { logins, trashedLogins, type Login } from './site-logins';

function identity(matches: Login[]) {
  return JSON.stringify(matches.map((login) => login.id).sort());
}

export function useSiteDuplicates(
  state: State,
  site: string | undefined,
  username: string | undefined,
  edit?: (login: Login, signal: AbortSignal) => Promise<void>,
) {
  const loginsHere = useMemo(() => (site ? logins(state, site) : []), [state, site]);
  const trash = useMemo(() => (site ? trashedLogins(state, site) : []), [state, site]);
  const matches = loginsHere.filter((login) => login.username === username);
  const key = identity(matches);
  const [confirmed, setConfirmed] = useState('');
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const control = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setConfirmed('');
    if (!matches.length) setOpen(false);
  }, [key, matches.length]);
  const needsChoice = !!matches.length && confirmed !== key;
  function review() {
    control.current?.focus({ preventScroll: true });
    control.current?.scrollIntoView({ block: 'center' });
  }
  return {
    needsChoice,
    review,
    check(latest: State) {
      if (!site) return;
      const current = logins(latest, site).filter((login) => login.username === username);
      if (current.length && identity(current) !== confirmed) {
        requestAnimationFrame(review);
        throw Error('Saved logins changed. Review the matching logins again.');
      }
    },
    notice: !matches.length
      ? trash.some((login) => login.username === username) && (
          <p role="status" className="rounded-lg bg-muted p-3 text-sm">
            This username is in Trash for this site. Saving creates another login. To review the deleted one, cancel
            this draft and open Trash.
          </p>
        )
      : site && (
          <section className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
            <p role="status">
              {matches.length === 1
                ? 'A saved login already uses this username on this site.'
                : matches.length + ' saved logins use this username on this site.'}
            </p>
            <Button
              ref={control}
              type="button"
              variant="outline"
              className="justify-self-start"
              onClick={() => {
                setFailed(undefined);
                setOpen(true);
              }}
            >
              Review saved logins
            </Button>
            <Label className="ui-touch-target leading-snug">
              <Checkbox checked={!needsChoice} onCheckedChange={(checked) => setConfirmed(checked ? key : '')} />
              Save as a separate login
            </Label>
            {open && (
              <SiteLoginPicker
                site={site}
                matches={matches}
                busy={busy}
                failed={failed}
                close={() => setOpen(false)}
                edit={
                  edit &&
                  ((login, signal) => {
                    if (busy) return;
                    setBusy(true);
                    setFailed(undefined);
                    void edit(login, signal)
                      .catch(() => setFailed(login.id))
                      .finally(() => setBusy(false));
                  })
                }
              />
            )}
          </section>
        ),
  };
}
