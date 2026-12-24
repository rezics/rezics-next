import { useEffect, useRef, useState } from 'react';
import type { State } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { CancelPrompt, Failure, Prompt, useClient, useTask } from './ui';

export const exceptionsUnavailable =
  'Cannot read blocked sites. Lock and unlock Vault to try again. You can still manage your items.';

export function blocked(state: State, site: string) {
  return state.siteExceptions === null || !!state.siteExceptions?.includes(site);
}

export function SiteControl({ site, denied, active }: { site: string; denied: boolean; active: () => boolean }) {
  const client = useClient();
  const control = useRef<HTMLButtonElement>(null);
  const [review, setReview] = useState(false);
  const { run, error, pending, clearError } = useTask();
  const restore = useRef(false);
  useEffect(() => {
    if (denied) setReview(false);
    if (!pending && restore.current) {
      restore.current = false;
      const frame = requestAnimationFrame(() => control.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [pending, denied]);
  function change() {
    if (document.hidden || document.documentElement.hasAttribute('data-vault-covered') || !active()) return;
    run(async () => {
      await client.setSiteException(site, !denied);
      setReview(false);
      restore.current = true;
    });
  }
  if (denied)
    return (
      <>
        <Button ref={control} variant="outline" disabled={pending} onClick={change}>
          Allow logins
        </Button>
        <Failure message={error} />
      </>
    );
  return (
    <>
      <Button
        ref={control}
        variant="ghost"
        onClick={() => {
          clearError();
          setReview(true);
        }}
      >
        Block site
      </Button>
      {review && (
        <Prompt
          title="Block logins for this site?"
          description="In this browser profile, Vault will stop offering to add or fill logins for this site. Your saved logins will stay in Vault."
          close={() => setReview(false)}
        >
          <div className="grid gap-4">
            <bdi className="break-all font-semibold">{site}</bdi>
            <p className="text-sm">You can allow logins again here or under Blocked sites in Vault settings.</p>
            <Failure message={error} />
            <div className="flex justify-end gap-2">
              <CancelPrompt />
              <Button disabled={pending} onClick={change}>
                Block logins
              </Button>
            </div>
          </div>
        </Prompt>
      )}
    </>
  );
}

export function SiteExceptions({ state }: { state: State }) {
  const client = useClient();
  const { run, error, pending } = useTask();
  const sites = state.siteExceptions;
  const details = useRef<HTMLDetailsElement>(null);
  const [reset, setReset] = useState(false);
  const [allowed, setAllowed] = useState('');
  return (
    <NativeDisclosure
      ref={details}
      label={sites === null ? 'Blocked sites unavailable' : `Blocked sites (${sites?.length ?? 0})`}
    >
      <div className="grid gap-3 text-sm">
        <p>
          These sites cannot use the Vault login panel in this browser profile. To block one, open Vault from its HTTPS
          page and choose Block site.
        </p>
        {sites === null && (
          <>
            <Failure message={exceptionsUnavailable} />
            <Button variant="outline" className="justify-self-start" onClick={() => setReset(true)}>
              Reset blocked sites
            </Button>
            {reset && (
              <Prompt
                title="Clear the unreadable list?"
                description="This removes every site exception in this browser profile. Opening Vault from any supported site will offer logins again. Filling still requires confirmation."
                close={() => setReset(false)}
              >
                <Failure message={error} />
                <div className="flex justify-end gap-2">
                  <CancelPrompt />
                  <Button
                    variant="destructive"
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        await client.resetUnreadableSites();
                        setReset(false);
                        details.current?.querySelector('summary')?.focus();
                      })
                    }
                  >
                    Reset blocked sites
                  </Button>
                </div>
              </Prompt>
            )}
          </>
        )}
        {!reset && <Failure message={error} />}
        {allowed && !sites?.includes(allowed) && (
          <p role="status">
            Logins allowed for <bdi className="break-all">{allowed}</bdi>
          </p>
        )}
        {sites?.map((site) => (
          <div key={site} className="flex flex-wrap items-center justify-between gap-2">
            <bdi className="break-all">{site}</bdi>
            <Button
              variant="outline"
              aria-label={`Allow logins for ${site}`}
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await client.setSiteException(site, false);
                  setAllowed(site);
                  details.current?.querySelector('summary')?.focus();
                })
              }
            >
              Allow logins
            </Button>
          </div>
        ))}
      </div>
    </NativeDisclosure>
  );
}
