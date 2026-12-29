import { identityPeers } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import { editionNames } from './library/model/library-model';
import { InstallationFilters, matchesInstallation, type InstallationFilter } from './installation-filter';
import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, ExternalLink, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RezicsShelfApi, ShelfFailure, ShelfKind, ShelfOffer, ShelfPage } from '../shared/rezics-shelf';
import { useDeviceAccount } from './launcher-mode';
import { Failure, Pending, useAction } from './actions';

const shelves = { 'video-games': 'Video games', 'visual-novels': 'Visual novels' } as const;
const messages: Record<ShelfFailure['status'], string> = {
  expired: 'The device code expired. Request a new code to try again.',
  denied: 'Access was declined or this account lacks permission for device access, your shelf or reading progress.',
  'authorization-required': 'This authorization expired or was rejected. Request a new code.',
  'issuer-unavailable': 'Could not verify with REZICS. Check your connection and request a new code.',
  configuration: 'The REZICS sign-in and Library addresses do not match. Check the desktop configuration.',
  limited: 'Too many device requests. Wait before requesting another code.',
  'stale-cursor': 'This shelf has changed. Request the first page again.',
  'installations-unavailable': 'Could not check local installations. Try again when your local library is available.',
  unavailable: 'Could not read the REZICS shelf. Check your connection and try again.',
  cancelled: 'The shelf request was cancelled.',
};
type View = { status: 'idle' | 'starting' | 'reading' } | ShelfFailure | (ShelfOffer & { request: string }) | ShelfPage;

function Verification({ api, request, offer }: { api: RezicsShelfApi; request: string; offer: ShelfOffer }) {
  const browser = useAction();
  const code = useRef<HTMLElement>(null);
  useEffect(() => code.current?.focus(), []);
  return (
    <section className="grid min-w-0 gap-3" aria-label="Verify shelf access">
      <p className="text-sm">Open the address below and enter this code. Only use a code you requested yourself.</p>
      <div className="flex min-w-0 flex-wrap items-center gap-4">
        <code
          ref={code}
          tabIndex={-1}
          role="status"
          dir="ltr"
          className="select-all text-2xl font-semibold tracking-wide wrap-anywhere"
        >
          {offer.userCode}
        </code>
        <Button
          variant="outline"
          disabled={browser.pending}
          onClick={() =>
            void browser.run(async () => {
              try {
                await api.openRezicsShelfVerification(request);
              } catch {
                throw new Error(
                  'Could not open verification. If your code is still active, open the displayed address manually.',
                );
              }
            })
          }
        >
          Open verification page <ExternalLink aria-hidden="true" data-icon="inline-end" />
        </Button>
      </div>
      <code dir="ltr" className="select-all text-sm wrap-anywhere">
        {offer.verificationUri}
      </code>
      <Failure error={browser.error} />
      <p className="muted">
        Check that your browser shows REZICS Library, the right account and the expected read permissions.
      </p>
      <div role="status" className="muted">
        Waiting for approval and the shelf page…
      </div>
    </section>
  );
}

function Results({
  page,
  filter,
  setFilter,
  instances,
  openGame,
  next,
}: {
  page: ShelfPage;
  filter: InstallationFilter;
  setFilter(value: InstallationFilter): void;
  instances: readonly Instance[];
  openGame: (instance: Instance) => void;
  next: () => void;
}) {
  const activeFilter = page.installationsUnavailable ? 'all' : filter;
  const installedOnly = activeFilter !== 'all';
  const summary = useRef<HTMLParagraphElement>(null);
  useEffect(() => summary.current?.focus(), []);
  const byId = new Map(instances.map((instance) => [instance.id, instance]));
  const entries = page.entries.map(({ subjectId, title, installationIds }) => ({
    subjectId,
    title,
    matches: installationIds.flatMap((id) => {
      const instance = byId.get(id);
      return instance?.subjectId?.toLowerCase() === subjectId.toLowerCase() &&
        matchesInstallation(instance, activeFilter)
        ? [instance]
        : [];
    }),
  }));
  const visible = installedOnly ? entries.filter(({ matches }) => matches.length > 0) : entries;
  const editions = editionNames(instances);
  const peers = identityPeers(
    visible,
    (row) => row.subjectId,
    (row) => [row.title, ...row.matches.map((game) => [game.name, editions.get(game.id)].filter(Boolean).join(' · '))],
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="section-heading">
        <p ref={summary} tabIndex={-1} className="muted" role="status">
          {visible.length} of {entries.length} titles on this page
        </p>
        {!page.installationsUnavailable && (
          <InstallationFilters instances={instances} value={filter} change={setFilter} />
        )}
      </div>
      {page.metadataUnavailable && <p className="muted">Some catalogue titles are temporarily unavailable.</p>}
      {page.installationsUnavailable && (
        <p role="alert">Could not check local installations. Your online shelf is still available.</p>
      )}
      {visible.length === 0 && (
        <p>{installedOnly ? 'No linked installations on this page.' : 'No titles on this shelf page.'}</p>
      )}
      <ul className="rows" aria-label="Online titles">
        {visible.map(({ title, subjectId, matches }) => (
          <li className="row-item row-content" key={subjectId}>
            <div className="row-text">
              <strong className="wrap-anywhere">
                <bdi>{title || matches[0]?.name || 'Title unavailable'}</bdi>{' '}
                {((!title && !matches.length) || peers.has(subjectId)) && (
                  <Identifier value={subjectId} peers={peers.get(subjectId)} label="Catalogue game" />
                )}
              </strong>
              {!page.installationsUnavailable && !matches.length && (
                <span className="muted">No linked installation</span>
              )}
            </div>
            <div className="actions">
              {matches.map((instance) => (
                <Button
                  key={instance.id}
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere"
                  onClick={() => openGame(instance)}
                >
                  Open <bdi>{[instance.name, editions.get(instance.id)].filter(Boolean).join(' · ')}</bdi>{' '}
                  <ArrowRight aria-hidden="true" data-icon="inline-end" />
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {page.hasNext && (
        <div>
          <Button variant="outline" onClick={next}>
            Request next page <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Button>
        </div>
      )}
    </div>
  );
}

export function RezicsShelf({
  api,
  instances,
  openGame,
}: {
  api: RezicsShelfApi;
  instances: readonly Instance[];
  openGame: (instance: Instance) => void;
}) {
  const accountId = useDeviceAccount();
  const [kind, setKind] = useState<ShelfKind>('video-games');
  const [filter, setFilter] = useState<InstallationFilter>('all');
  const [view, setView] = useState<View>({ status: 'idle' });
  const [cancelError, setCancelError] = useState<string>();
  const request = useRef<{ id: string; pending: boolean } | undefined>(undefined);
  const pending = view.status === 'starting' || view.status === 'reading' || view.status === 'waiting';

  useEffect(
    () => () => {
      const previous = request.current;
      request.current = undefined;
      if (previous) void api.cancelRezicsShelf(previous.id).catch(() => {});
    },
    [api],
  );

  function clear() {
    const previous = request.current;
    request.current = undefined;
    setFilter('all');
    setView({ status: 'idle' });
    setCancelError(undefined);
    if (previous)
      void api.cancelRezicsShelf(previous.id).catch(() => {
        if (!request.current) setCancelError('Could not confirm cancellation. Do not approve the previous code.');
      });
  }

  async function read(next = false) {
    if (request.current?.pending) return;
    const previous = request.current;
    const operation = { id: crypto.randomUUID(), pending: true };
    request.current = operation;
    setView({ status: 'starting' });
    setCancelError(undefined);
    try {
      const offer =
        next && previous
          ? await api.beginRezicsShelf(operation.id, kind, previous.id)
          : await api.beginRezicsShelf(operation.id, kind);
      if (request.current !== operation) return;
      if (offer.status !== 'waiting' && offer.status !== 'reading') {
        setView(offer);
        return;
      }
      setView(offer.status === 'waiting' ? { ...offer, request: operation.id } : offer);
      const result = await api.finishRezicsShelf(operation.id);
      if (request.current === operation) setView(result);
    } catch {
      if (request.current === operation) {
        setView({ status: 'unavailable' });
        void api.cancelRezicsShelf(operation.id).catch(() => {});
      }
    } finally {
      operation.pending = false;
    }
  }

  return (
    <section className="grid min-w-0 gap-4 border-t border-border pt-5" aria-labelledby="rezics-shelf-heading">
      <div className="grid gap-1">
        <h2 id="rezics-shelf-heading" className="flex items-center gap-2">
          <ShieldCheck aria-hidden="true" size={18} /> Read a Library shelf
        </h2>
        <p className="muted">
          {accountId
            ? 'Use this device’s Library and progress permissions to read each page.'
            : 'Approve each page in your browser. REZICS Library requests shelf and reading progress access.'}{' '}
          Linked games are matched locally. Leaving this page clears the results.
        </p>
      </div>
      <div className="actions" role="group" aria-label="Choose a shelf">
        {(['video-games', 'visual-novels'] as const).map((value) => (
          <Button
            key={value}
            size="sm"
            disabled={pending}
            variant={kind === value ? 'secondary' : 'ghost'}
            aria-pressed={kind === value}
            onClick={() => {
              if (value !== kind) {
                clear();
                setKind(value);
              }
            }}
          >
            {shelves[value]}
          </Button>
        ))}
      </div>
      {view.status === 'starting' && <Pending>{accountId ? 'Opening shelf…' : 'Requesting a device code…'}</Pending>}
      {view.status === 'reading' && <Pending>Reading shelf…</Pending>}
      {view.status === 'waiting' && <Verification api={api} request={view.request} offer={view} />}
      {view.status === 'ready' && (
        <Results
          page={view}
          filter={filter}
          setFilter={setFilter}
          instances={instances}
          openGame={openGame}
          next={() => void read(true)}
        />
      )}
      {view.status !== 'idle' &&
        view.status !== 'starting' &&
        view.status !== 'reading' &&
        view.status !== 'waiting' &&
        view.status !== 'ready' && (
          <Failure
            error={
              accountId && view.status === 'authorization-required'
                ? 'Review your device access. Sign in again with Library and progress permissions.'
                : messages[view.status]
            }
          />
        )}
      <Failure error={cancelError} />
      <div className="actions">
        {pending ? (
          <Button variant="outline" onClick={clear}>
            Cancel request
          </Button>
        ) : (
          <>
            <Button variant={view.status === 'ready' ? 'outline' : 'default'} onClick={() => void read()}>
              {view.status === 'ready' ? 'Request first page' : accountId ? 'Read shelf' : 'Request access'}
            </Button>
            {view.status === 'ready' && (
              <Button variant="ghost" onClick={clear}>
                Clear shelf
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
