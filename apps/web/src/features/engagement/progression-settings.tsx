import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, useSyncExternalStore } from 'react';
import { viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
import { m } from '../../paraglide/messages.js';
import { browserObservation, cachedBrowserSession } from '../../reader/lifetime';
import { ProgressionEarnedSummary } from './progression-earned-summary';
import {
  contributionProgressGate,
  readContributionProgress,
  type ContributionProgressRead,
} from './progression-settings-server';

export function ContributionProgressSettings({
  accountId,
  csrfToken,
}: {
  accountId: string;
  csrfToken: string | null;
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
  if (!current() || data?.admission === 'closed') return null;
  const pending = summary.fetchStatus !== 'idle' || summary.isPending;
  const visible = !summary.isError && data?.admission === 'admitted' ? data : null;
  return (
    <div className="space-y-3">
      {pending ? (
        <p role="status" aria-busy="true" className="text-sm text-muted-foreground">
          Checking contribution progress…
        </p>
      ) : visible ? (
        <ProgressionEarnedSummary data={visible} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.settings_unavailable_title()}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-7 max-w-full whitespace-normal wrap-anywhere"
        disabled={pending}
        onClick={() => {
          if (current()) setRefresh((value) => value + 1);
        }}
      >
        {!visible && !pending ? m.settings_retry() : 'Refresh contribution progress'}
      </Button>
    </div>
  );
}
