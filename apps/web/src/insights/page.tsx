import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { insightHeaders } from './reader-visit';
import { insightCursor, readInsightWindow, selectInsightWindow, startInsightWindow } from './windows';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { privateReaderSessionSource } from '../moderation/private-reader-lifetime';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import type { Days } from './activity';
import type { Result, Scope } from './contract';
import { useRecordVisit } from './navigation';
import { loadInsights } from './server';
import { InsightsView } from './view';
import { observeInsights, sameInsightsSource } from './visit';

type Props = { scope: Scope; days: Days; onDays: (days: Days) => void };

/** Session revisions retire even equal-account replacements. No private rows enter the route or query cache. */
export function InsightsPage(props: Props) {
  const client = useQueryClient();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const admitted = source.read()?.state === 'signed-in';
  const session = privateReaderSessionSource(client);
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, source.serverSnapshot);
  const reader = JSON.stringify([session.id, generation, revision, getLocale()]);
  const identity = JSON.stringify([reader, props.scope]);
  return admitted ? (
    <Visit key={identity} {...props} reader={reader} />
  ) : (
    <InsightsView
      request={startInsightWindow(props.scope)}
      days={props.days}
      onDays={props.onDays}
      busy={false}
      result={{ kind: 'denied' }}
      onRead={() => {}}
    />
  );
}

function Visit({ scope, days, onDays, reader }: Props & { reader: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const locale = getLocale();
  const [request, setRequest] = useState(() => startInsightWindow(scope));
  const [state, setState] = useState<{ owner: typeof request; request: typeof request; result: Result }>();
  const expired =
    state?.owner === request &&
    state.result.kind === 'stale' &&
    !!insightCursor(state.request.scope) &&
    !request.restarted;
  useVisibleRead(request, expired ? 0 : null, () => {
    if (!expired) return;
    const first = selectInsightWindow(state.request, state.result, undefined, 'first');
    if (first) setRequest({ ...first, restarted: true });
  });
  const busy = state?.owner !== request || expired;
  const visit = useRecordVisit(reader, days, state?.result ?? null);
  useLoadingFeedback(busy, state ? 'activity' : 'cover');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const retire = () => {
      controller.abort();
      setState(undefined);
    };
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      if (!sameInsightsSource(fromLocation, toLocation)) retire();
    });
    const release = readerSessionSource(client).subscribe(retire);
    const stopOrigin = privateReaderSessionSource(client).subscribe(retire);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setRequest({ ...request });
    };
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    void readInsightWindow(
      request,
      signal,
      (scope) => {
        const data = { scope, locale };
        return observeInsights(
          client,
          scope,
          async () => loadInsights({ data, signal, headers: await insightHeaders(client, data, signal) }),
          signal,
        );
      },
      () => getLocale() === locale,
    )
      .then((result) => {
        if (signal.aborted || getLocale() !== locale) return;
        setState({ owner: request, ...result });
      })
      .catch(() => {
        if (!signal.aborted && getLocale() === locale)
          setState({ owner: request, request, result: { kind: 'unavailable' } });
      });
    return () => {
      controller.abort();
      stop();
      release();
      stopOrigin();
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
    };
  }, [client, router, request, locale]);

  return (
    <InsightsView
      visit={visit}
      request={state?.request ?? request}
      days={days}
      onDays={onDays}
      result={expired || (busy && state?.result.kind === 'stale') ? null : (state?.result ?? null)}
      busy={busy}
      onRead={setRequest}
    />
  );
}
