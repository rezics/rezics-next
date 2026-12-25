import { useEffect, useRef, useState } from 'react';
import type { State } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { exceptionOrigin } from './site-origin';
import { useItemList } from './item-list';
import { CancelPrompt, Failure, Field, Prompt, useClient, useTask } from './ui';

export const exceptionsUnavailable =
  'Cannot read blocked sites. Lock and unlock Vault to try again. You can still manage your items.';

export function blocked(state: State, site: string) {
  return state.siteExceptions === null || !!state.siteExceptions?.includes(site);
}

function BlockReview({
  site,
  close,
  confirm,
  pending,
  error,
}: {
  site: string;
  close: () => void;
  confirm: () => void;
  pending: boolean;
  error: string;
}) {
  return (
    <Prompt
      title="Block logins for this site?"
      description="In this browser profile, Vault will stop offering to add or fill logins for this site. Your saved logins will stay in Vault."
      close={close}
    >
      <div className="grid gap-4">
        <bdi className="break-all font-semibold">{site}</bdi>
        <p className="text-sm">
          This applies to every page at this address. Other subdomains and ports stay unchanged.
        </p>
        <Failure message={error} />
        <div className="flex justify-end gap-2">
          <CancelPrompt />
          <Button disabled={pending} onClick={confirm}>
            Block logins
          </Button>
        </div>
      </div>
    </Prompt>
  );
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
        <BlockReview site={site} close={() => setReview(false)} confirm={change} pending={pending} error={error} />
      )}
    </>
  );
}

function AddException({ sites, added }: { sites: readonly string[]; added: (site: string) => void }) {
  const client = useClient();
  const [input, setInput] = useState('');
  const [review, setReview] = useState('');
  const { pending, run, error, clearError } = useTask();
  const address = exceptionOrigin(input);
  const duplicate = !!address && sites.includes(address);
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!address || duplicate || pending || review) return;
        clearError();
        setInput(address);
        setReview(address);
      }}
    >
      <Field
        label="Site to block"
        placeholder="example.com or https://example.com"
        value={input}
        inputMode="url"
        disabled={pending}
        onChange={(e) => setInput(e.target.value)}
        problem={
          duplicate
            ? 'This site is already blocked.'
            : input.trim() && !address
              ? 'Enter a host or HTTPS address without credentials or wildcards.'
              : undefined
        }
      />
      <Button
        type="submit"
        variant="outline"
        className="justify-self-start"
        disabled={!address || duplicate || pending}
      >
        Review site
      </Button>
      {review && (
        <BlockReview
          site={review}
          close={() => setReview('')}
          error={error}
          pending={pending}
          confirm={() =>
            run(async () => {
              await client.setSiteException(review, true);
              added(review);
              setInput('');
              setReview('');
            })
          }
        />
      )}
    </form>
  );
}

export function SiteExceptions({ state }: { state: State }) {
  const client = useClient();
  const { run, error, pending } = useTask();
  const sites = state.siteExceptions;
  const details = useRef<HTMLDetailsElement>(null);
  const [reset, setReset] = useState(false);
  const [allowed, setAllowed] = useState('');
  const [added, setAdded] = useState('');
  const list = useItemList(6);
  const searchable = (sites?.length ?? 0) > 6 || !!list.query;
  const query = /[^\x00-\x7f]/.test(list.query) ? exceptionOrigin(list.query)?.slice(8) : undefined;
  const matches = (sites ?? []).filter((site) => site.includes(list.query) || (query && site.includes(query)));
  return (
    <NativeDisclosure
      ref={details}
      label={sites === null ? 'Blocked sites unavailable' : `Blocked sites (${sites?.length ?? 0})`}
    >
      <div className="grid gap-3 text-sm">
        <p>Skip login suggestions and filling on these sites in this browser profile. Saved logins stay in Vault.</p>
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
        {sites !== null && (
          <AddException
            sites={sites ?? []}
            added={(site) => {
              setAllowed('');
              setAdded(site);
              const index = [...(sites ?? []), site].sort().indexOf(site);
              list.update('', index);
              details.current?.querySelector('summary')?.focus();
            }}
          />
        )}
        {added && sites?.includes(added) && (
          <p role="status">
            Blocked logins for <bdi className="break-all">{added}</bdi>
          </p>
        )}
        {searchable && list.input('Search blocked sites', 'Search by host or port')}
        {list.query && !matches.length && <p role="status">No matching blocked sites.</p>}
        {list.slice(matches).map((site) => (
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
                  setAdded('');
                  details.current?.querySelector('summary')?.focus();
                })
              }
            >
              Allow logins
            </Button>
          </div>
        ))}
        {list.controls(matches.length)}
      </div>
    </NativeDisclosure>
  );
}
