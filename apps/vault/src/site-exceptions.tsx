import { useEffect, useRef, useState } from 'react';
import type { State } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ProfileIdentity } from './vault-profile';
import { exceptionOrigin } from './site-origin';
import { useItemList } from './item-list';
import { CancelPrompt, Failure, Field, Prompt, useClient, useTask } from './ui';

export const exceptionsUnavailable =
  'Cannot read blocked sites. Lock and unlock Vault to try again. You can still manage your items.';

export function blocked(state: State, site: string) {
  return state.siteExceptions === null || !!state.siteExceptions?.includes(site);
}

type SitePolicy = Pick<State, 'siteBlock' | 'siteExceptions'>;

// A dormant manager can observe block and allow together. Only a single
// identifiable new block on another origin can preserve an open review.
export function revoked(previous: SitePolicy, next: State, site: string) {
  if (blocked(next, site)) return true;
  if (previous.siteBlock?.id === next.siteBlock?.id) return false;
  return (
    !next.siteBlock ||
    next.siteBlock.previous !== previous.siteBlock?.id ||
    !next.siteExceptions?.some((origin) => !previous.siteExceptions?.includes(origin))
  );
}

function SiteReview({
  allow = false,
  site,
  close,
  confirm,
  pending,
  error,
}: {
  allow?: boolean;
  site: string;
  close: () => void;
  confirm: () => void;
  pending: boolean;
  error: string;
}) {
  const client = useClient();
  return (
    <Prompt
      title={allow ? 'Allow logins for this site?' : 'Block logins for this site?'}
      description={
        allow
          ? 'Vault can offer to add or fill logins when you request it from this site. Filling still requires confirmation.'
          : 'Vault will stop offering to add or fill logins for this site. Your saved logins will stay in Vault.'
      }
      close={close}
    >
      <div className="grid gap-4">
        <ProfileIdentity state={client.snapshot()} />
        <bdi className="break-all font-semibold">{site}</bdi>
        <p className="text-sm">
          This applies to every account at this address in this browser profile on this device. Other subdomains and
          ports stay unchanged.
        </p>
        <Failure message={error} />
        <div className="flex justify-end gap-2">
          <CancelPrompt />
          <Button disabled={pending} onClick={confirm}>
            {allow ? 'Allow logins' : 'Block logins'}
          </Button>
        </div>
      </div>
    </Prompt>
  );
}

export function SiteControl({
  site,
  denied,
  active,
  variant = 'outline',
  allowed,
}: {
  site: string;
  denied: boolean;
  active: () => boolean;
  variant?: 'outline' | 'ghost';
  allowed?: () => void;
}) {
  const client = useClient();
  const control = useRef<HTMLButtonElement>(null);
  const [review, setReview] = useState<boolean>();
  const { run, error, pending, clearError } = useTask();
  const restore = useRef(false);
  useEffect(() => {
    setReview(undefined);
  }, [denied, site]);
  useEffect(() => {
    if (!pending && restore.current) {
      restore.current = false;
      const frame = requestAnimationFrame(() => control.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [pending]);
  function change() {
    if (document.hidden || document.documentElement.hasAttribute('data-vault-covered') || !active()) return;
    run(async () => {
      const state = client.snapshot();
      if (state.locked || state.delegation || state.siteExceptions === null || denied !== blocked(state, site))
        throw Error('Site access changed. Review blocked sites in Settings.');
      await client.setSiteException(site, !denied);
      setReview(undefined);
      restore.current = true;
      if (denied) allowed?.();
    });
  }
  return (
    <>
      <Button
        ref={control}
        variant={denied ? 'outline' : variant}
        aria-label={allowed ? `Allow logins for ${site}` : undefined}
        disabled={pending}
        onClick={() => {
          clearError();
          setReview(denied);
        }}
      >
        {denied ? 'Allow logins' : 'Block site'}
      </Button>
      {review === denied ? (
        <SiteReview
          allow={denied}
          site={site}
          close={() => setReview(undefined)}
          confirm={change}
          pending={pending}
          error={error}
        />
      ) : (
        <Failure message={error} />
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
        <SiteReview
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
  // Full addresses narrow to one exact origin. Partial host and port searches
  // still find all matching sites, including internationalized host names.
  const address = exceptionOrigin(list.query);
  const exact = /[/?#]/.test(list.query);
  const host = /[^\x00-\x7f]/.test(list.query) ? address?.slice(8) : undefined;
  const matches = (sites ?? []).filter((site) =>
    exact ? site === address : site.includes(list.query) || (host && site.includes(host)),
  );
  return (
    <NativeDisclosure
      ref={details}
      label={sites === null ? 'Blocked sites unavailable' : `Blocked sites (${sites?.length ?? 0})`}
    >
      <div className="grid gap-3 text-sm">
        <ProfileIdentity state={state} />
        <p>
          Skip login suggestions and filling for every account on these sites. This list stays on this device. Saved
          logins stay in Vault.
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
                <ProfileIdentity state={state} />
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
        {searchable && list.input('Search blocked sites', 'Host, port or HTTPS address')}
        {list.query && !matches.length && <p role="status">No matching blocked sites.</p>}
        {list.slice(matches).map((site) => (
          <div key={site} className="flex flex-wrap items-center justify-between gap-2">
            <bdi className="break-all">{site}</bdi>
            <SiteControl
              site={site}
              denied
              active={() => client.snapshot().profileId === state.profileId}
              allowed={() => {
                setAllowed(site);
                setAdded('');
                details.current?.querySelector('summary')?.focus();
              }}
            />
          </div>
        ))}
        {list.controls(matches.length)}
      </div>
    </NativeDisclosure>
  );
}
