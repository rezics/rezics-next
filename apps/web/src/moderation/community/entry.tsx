import { QueryClientContext } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { preparePrivateReaderRead, privateReaderSessionSource } from '../private-reader-lifetime';
import type { CommunityReportTarget } from '../reports-read';
import { loadCommunityQueueTargets, type CommunityModerationAdvice } from './admission';

type Props = {
  spaceId: string | undefined;
  realmId: string | undefined;
  active: boolean;
  visit: string;
};

const subscribeIdle = () => () => {};
const zero = () => 0;
const noAdvice: CommunityModerationAdvice = { targets: [], banRealmId: null };

export function useCommunityModerationAdvice({ spaceId, realmId, active, visit }: Props) {
  const client = useContext(QueryClientContext);
  const source = client ? privateReaderSessionSource(client) : undefined;
  const revision = useSyncExternalStore(source?.subscribe ?? subscribeIdle, source?.snapshot ?? zero, zero);
  const session = source?.read();
  const eligible =
    active && source?.query()?.state.status === 'success' && session?.state === 'signed-in' && !!session.subject;
  const visitIdentity = useMemo(
    () => ({ key: JSON.stringify([visit, spaceId, realmId, revision]) }),
    [client, eligible, visit, spaceId, realmId, revision],
  );
  const [admitted, setAdmitted] = useState<{ visit: typeof visitIdentity; advice: CommunityModerationAdvice }>();
  useEffect(() => {
    if (!eligible || !client || (!spaceId && !realmId)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const targets: CommunityReportTarget[] = [];
    if (spaceId) targets.push({ kind: 'space', id: spaceId });
    if (realmId) targets.push({ kind: 'realm', id: realmId });
    void preparePrivateReaderRead(
      client,
      visitIdentity.key,
      () => loadCommunityQueueTargets({ data: targets, signal }),
      signal,
    )
      .then((page) => {
        if (!signal.aborted && !page.readerBinding.retired && page.readerOrigin)
          setAdmitted({ visit: visitIdentity, advice: { targets: page.targets, banRealmId: page.banRealmId } });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [client, visitIdentity, eligible, spaceId, realmId]);
  return eligible && admitted?.visit === visitIdentity ? admitted.advice : noAdvice;
}

export function CommunityQueueLinks({ targets }: { targets: readonly CommunityReportTarget[] }) {
  return targets.map((target) => (
    <Link
      key={target.kind}
      className={buttonVariants({ variant: 'outline', className: 'h-auto min-h-7 max-w-full whitespace-normal' })}
      to="/moderation/workbench"
      search={{ scope: target.kind, container: target.id }}
    >
      {target.kind === 'space' ? m.moderation_scope_space_reports() : m.moderation_scope_realm_reports()}
    </Link>
  ));
}
