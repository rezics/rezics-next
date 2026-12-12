import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import type { Selection } from '../erasure-progress/data';
import { routedId } from '../resource-access/data';
import type { AccountStaffRead } from './actions';

type Read = (selection: Selection, signal: AbortSignal) => Promise<AccountStaffRead>;

async function readNavigation(data: Selection, signal: AbortSignal) {
  const { readAccountStaffNavigation } = await import('./actions');
  signal.throwIfAborted();
  return readAccountStaffNavigation({ data, signal });
}

/** A client-only observation keeps private eligibility out of public profile render data. */
export function AccountStaffLinks({ accountId, read = readNavigation }: { accountId: string; read?: Read }) {
  const client = useContext(QueryClientContext);
  return client && routedId(accountId) ? <ExactAccountLinks client={client} accountId={accountId} read={read} /> : null;
}

function ExactAccountLinks({ client, accountId, read }: { client: QueryClient; accountId: string; read: Read }) {
  const source = privateReaderSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  const viewerId =
    session?.state === 'signed-in' && source.query()?.state.status === 'success' ? session.subject : null;
  const csrf = session?.csrfToken ?? null;
  const binding = useMemo(() => ({ accountId, revision, source, read }), [accountId, revision, source, read]);
  const active = useRef<typeof binding | null>(null);
  const [result, setResult] = useState<{ binding: typeof binding; read: NonNullable<AccountStaffRead> } | null>(null);
  useLayoutEffect(() => {
    active.current = binding;
    return () => {
      active.current = null;
    };
  }, [binding]);
  useEffect(() => {
    if (!routedId(viewerId) || source.snapshot() !== revision) return;
    const controller = new AbortController();
    const stillCurrent = () =>
      !controller.signal.aborted && active.current === binding && source.snapshot() === revision;
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!stillCurrent()) return;
        const observation = await read({ accountId, viewerId }, controller.signal);
        if (
          stillCurrent() &&
          observation?.accountId === accountId &&
          samePrivateReader({ subject: viewerId, csrfFingerprint }, observation.origin)
        )
          setResult({ binding, read: observation });
      } catch {
        // A failed or retired observation supplies no staff link.
      }
    })();
    return () => controller.abort();
  }, [accountId, binding, csrf, read, revision, source, viewerId]);

  const current = result?.binding === binding && result.read.validUntil > Date.now() ? result : null;
  useEffect(() => {
    if (!current) return;
    const expiry = setTimeout(
      () => setResult((value) => (value === current ? null : value)),
      current.read.validUntil - Date.now(),
    );
    return () => clearTimeout(expiry);
  }, [current]);
  if (!current || (!current.read.eligibility.lifecycle && !current.read.eligibility.erasure)) return null;

  const accountPath = `/platform/accounts/${encodeURIComponent(accountId)}`;
  const className = 'inline-flex ui-control items-center text-primary underline underline-offset-4';
  return (
    <nav
      aria-label={m.managed_detail_title()}
      className="flex min-w-0 flex-wrap gap-x-4 gap-y-2"
      onClickCapture={(event) => {
        if (active.current !== binding || source.snapshot() !== revision || current.read.validUntil <= Date.now())
          event.preventDefault();
      }}
    >
      {current.read.eligibility.lifecycle ? (
        <a className={className} href={localizeHref(accountPath)}>
          {m.lifecycle_title()}
        </a>
      ) : null}
      {current.read.eligibility.erasure ? (
        <a className={className} href={localizeHref(`${accountPath}/erasure`)}>
          {m.erasure_title()}
        </a>
      ) : null}
    </nav>
  );
}
