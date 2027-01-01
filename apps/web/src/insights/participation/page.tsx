import { insightHeaders } from '../reader-visit';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource, useReaderAddress } from '../../reader/lifetime';
import type { Filters } from './address';
import type { Result, Selection } from './contract';
import { usePeriodPages } from './period-pages';
import { loadParticipation } from './server';
import { ParticipationView } from './view';
import { observeParticipation } from './visit';

type Props = {
  realmId: string;
  cursor: string | null;
  filters: Filters;
  onFilter: (filters: Filters) => void;
};

export function ParticipationPage(props: Props) {
  const client = useQueryClient();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const locale = getLocale();
  const origin = privateReaderSessionSource(client);
  const generation = useSyncExternalStore(origin.subscribe, origin.snapshot, source.serverSnapshot);
  const owner = JSON.stringify(['participation', origin.id, generation, revision, locale, props.realmId]);
  const signedIn = source.read()?.state === 'signed-in';
  return signedIn ? (
    <Visit key={owner} {...props} owner={owner} revision={revision} />
  ) : (
    <ParticipationView {...props} owner={owner} result={{ kind: 'denied' }} busy={false} current={() => false} />
  );
}

function Visit(props: Props & { owner: string; revision: number }) {
  const { realmId, cursor, revision, filters } = props;
  const client = useQueryClient();
  const locale = getLocale();
  const source = readerSessionSource(client);
  const address = useReaderAddress('/insights/participation/' + realmId, cursor ?? undefined, locale, getLocale);
  const [refresh, setRefresh] = useState(0);
  const request = useMemo(
    () => ({ selection: { realmId, cursor, locale } satisfies Selection, visit: address.key, refresh }),
    [realmId, cursor, locale, address.key, refresh],
  );
  const [applied, setApplied] = useState<{ request: typeof request; result: Result }>();
  const current = () => source.snapshot() === revision && address.isCurrent();
  const busy = applied?.request !== request || address.cursor !== cursor;
  useLoadingFeedback(busy, applied ? 'activity' : 'cover');

  // History can change both the cursor and period. Keep the visible page's filters until its successor settles.
  const [displayed, setDisplayed] = useState(filters);
  const filtersChanged =
    filters.days !== displayed.days || filters.window !== displayed.window || filters.from !== displayed.from;
  if (!busy && filtersChanged) setDisplayed(filters);
  // A visit from a retained row would send Back to the incoming page.
  const replacing =
    busy && applied?.result.kind === 'ready' && (applied.result.selection.cursor !== address.cursor || filtersChanged);
  const paging = usePeriodPages(props.owner, applied?.result, replacing);

  useEffect(() => {
    if (address.cursor !== cursor || !current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    const retire = () => {
      controller.abort();
      setApplied(undefined);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setRefresh((version) => version + 1);
    };
    const stop = source.subscribe(retire);
    const stopOrigin = privateReaderSessionSource(client).subscribe(retire);
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    const accept = (result: Result) => {
      if (!signal.aborted && current()) setApplied({ request, result });
    };
    void observeParticipation(
      client,
      request.selection,
      async () =>
        loadParticipation({
          data: request.selection,
          signal,
          headers: await insightHeaders(client, request.selection, signal),
        }),
      signal,
    ).then(accept, () => accept({ kind: 'unavailable' }));
    return () => {
      controller.abort();
      stop();
      stopOrigin();
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
    };
  }, [client, request, source]);

  // Never carry a result into another Realm, locale, reader or page departure.
  if (!current()) return null;
  return (
    <ParticipationView
      {...props}
      filters={busy ? displayed : filters}
      busy={busy}
      replacing={replacing}
      paging={paging}
      result={applied?.result ?? null}
      current={current}
      onRead={() => {
        if (!busy && current()) setRefresh((version) => version + 1);
      }}
    />
  );
}
