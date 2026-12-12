import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { privateReaderSessionSource } from '../moderation/private-reader-lifetime';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/session-source';
import type { Days } from './activity';
import type { Result, Scope } from './contract';
import { loadInsights } from './server';
import { InsightsView } from './view';
import { observeInsights } from './visit';

type Props = { scope: Scope; days: Days; onDays: (days: Days) => void };

/** Session revisions retire even equal-account replacements. No private rows enter the route or query cache. */
export function InsightsPage(props: Props) {
  const client = useQueryClient();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const admitted = source.read()?.state === 'signed-in';
  const identity = JSON.stringify([privateReaderSessionSource(client).id, revision, getLocale(), props.scope]);
  return admitted ? (
    <Visit key={identity} {...props} />
  ) : (
    <InsightsView {...props} busy={false} result={{ kind: 'denied' }} onRead={() => {}} />
  );
}

function Visit({ scope, days, onDays }: Props) {
  const client = useQueryClient();
  const router = useRouter();
  const locale = getLocale();
  const [request, setRequest] = useState({ scope });
  const [state, setState] = useState<{ request: typeof request; result: Result }>();
  const busy = state?.request !== request;
  useLoadingFeedback(busy, state ? 'activity' : 'cover');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const retire = () => {
      controller.abort();
      setState(undefined);
    };
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      // Both period choices are derived from the same server observation.
      const from = new URLSearchParams(fromLocation?.searchStr);
      const to = new URLSearchParams(toLocation.searchStr);
      if (
        fromLocation?.pathname !== toLocation.pathname ||
        from.get('catalogueId') !== to.get('catalogueId') ||
        from.get('revisionId') !== to.get('revisionId')
      )
        retire();
    });
    const release = readerSessionSource(client).subscribe(retire);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setRequest({ scope: request.scope });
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
      scope={request.scope}
      days={days}
      onDays={onDays}
      result={state?.result ?? null}
      busy={busy}
      onRead={(selection) => setRequest({ scope: selection })}
    />
  );
}
