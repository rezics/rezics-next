import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
import { m } from '../../paraglide/messages.js';
import { browserObservation, cachedBrowserSession } from '../../reader/lifetime';
import { ActivityLinks } from './activity-links';
import { ProgressionEarnedSummary } from './progression-earned-summary';
import {
  contributionProgressGate,
  readContributionProgress,
  type ContributionProgressRead,
} from './progression-settings-server';

export function ContributionProgressSettings({
  accountId,
  csrfToken,
  requested = false,
}: {
  accountId: string;
  csrfToken: string | null;
  requested?: boolean;
}) {
  const client = useQueryClient();
  const [refresh, setRefresh] = useState(0);
  const lifetime = browserObservation(client);
  const snapshot = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const observation =
    snapshot.state === 'signed-in' &&
    snapshot.observation.subject === accountId &&
    cachedBrowserSession(client).csrfToken === csrfToken
      ? snapshot.observation
      : undefined;
  const gateOptions = viewerExposureQuery(observation);
  const gate = useQuery({
    ...gateOptions,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const gateState = client.getQueryState<ViewerExposure>(gateOptions.queryKey);
  const admitted = !!(
    observation &&
    gateState?.status === 'success' &&
    !gateState.isInvalidated &&
    gate.fetchStatus === 'idle' &&
    gate.data?.state === 'ready' &&
    gate.data.subject === accountId &&
    gate.data.admitted.includes(contributionProgressGate)
  );
  const current = () =>
    admitted && lifetime.getSnapshot() === snapshot && client.getQueryState(gateOptions.queryKey) === gateState;
  const summary = useQuery<ContributionProgressRead>({
    queryKey: [
      'contribution-progress',
      accountId,
      observation?.id,
      gateState?.dataUpdateCount,
      gate.dataUpdatedAt,
      refresh,
    ],
    async queryFn({ signal }) {
      if (!current()) return { admission: 'closed' };
      const read = await readContributionProgress({
        data: accountId,
        ...(csrfToken ? { headers: { 'X-CSRF-Token': csrfToken } } : {}),
        signal,
      });
      return current() ? read : { admission: 'closed' };
    },
    enabled: admitted,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const data = summary.data;
  const panel = useRef<HTMLDivElement>(null);
  const focusRequested = useRef(false);
  useLayoutEffect(() => {
    if (!requested) return;
    focusRequested.current = true;
    const cancel = () => {
      focusRequested.current = false;
    };
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const event of events) document.addEventListener(event, cancel, true);
    return () => {
      cancel();
      for (const event of events) document.removeEventListener(event, cancel, true);
    };
  }, [requested]);
  // The link can arrive before the private summary exists. Never override Tab or a restored row.
  useLayoutEffect(() => {
    if (!requested || !focusRequested.current || !panel.current || summary.isPending || summary.isFetching) return;
    const frame = requestAnimationFrame(() => {
      const parent = panel.current;
      const focus = document.activeElement;
      if (
        !focusRequested.current ||
        !parent ||
        !current() ||
        (focus && focus !== document.body && focus.id !== 'main-content')
      )
        return;
      focusRequested.current = false;
      (parent.querySelector('h2') ?? parent.querySelector('button'))?.focus({ preventScroll: true });
      parent.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  });
  if (!current() || data?.admission === 'closed') return null;
  const pending = summary.fetchStatus !== 'idle' || summary.isPending;
  const visible = !summary.isError && data?.admission === 'admitted' ? data : null;
  return (
    <div id="contribution-progress" ref={panel} className="scroll-mt-20 space-y-3 border-t pt-4">
      {pending ? (
        <p role="status" aria-busy="true" className="text-sm text-muted-foreground">
          {m.contribution_track_pending()}
        </p>
      ) : visible ? (
        <ProgressionEarnedSummary data={visible} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.settings_unavailable_title()}
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={pending}
          onClick={() => {
            if (current()) setRefresh((value) => value + 1);
          }}
        >
          {!visible && !pending ? m.settings_retry() : m.contribution_track_refresh()}
        </Button>
        {visible && gate.data && (
          <ActivityLinks
            owner={JSON.stringify([accountId, observation?.id])}
            from="settings"
            admitted={gate.data.admitted}
          />
        )}
      </div>
    </div>
  );
}
