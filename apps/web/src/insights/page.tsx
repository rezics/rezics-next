import { startInsightWindow } from './windows';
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
  const reader = JSON.stringify([session.id, session.snapshot(), revision, getLocale()]);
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
  const [state, setState] = useState<{ request: typeof request; result: Result }>();
  const busy = state?.request !== request;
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
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setRequest({ ...request });
    };
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    void observeInsights(
      client,
      request.scope,
      () => loadInsights({ data: { scope: request.scope, locale }, signal }),
      signal,
    )
      .then((result) => {
        if (signal.aborted || getLocale() !== locale) return;
        setState({ request, result });
      })
      .catch(() => {
        if (!signal.aborted && getLocale() === locale) setState({ request, result: { kind: 'unavailable' } });
      });
    return () => {
      controller.abort();
      stop();
      release();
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
      result={state?.result ?? null}
      busy={busy}
      onRead={setRequest}
    />
  );
}
