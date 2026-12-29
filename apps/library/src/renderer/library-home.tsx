import type { LibraryRef, LibraryWrite } from '@rezics/library-contract';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createLibraryDesktopApi, type ResourceBridge } from '../shared/resource-api';

export function useLibraryHome(api: ResourceBridge, offline: boolean, accountId: string | undefined) {
  const principal = offline ? null : (accountId ?? null);
  const identity = JSON.stringify([offline, accountId]);
  const [version, refresh] = useState(0);
  const resources = useMemo(() => {
    const bound = createLibraryDesktopApi(api, offline ? null : (accountId ?? null));
    return {
      ...bound,
      async apply(planId: string) {
        const result = await bound.apply(planId);
        if (result.some((item) => item.status === 'saved' || item.status === 'removed')) refresh((v) => v + 1);
        return result;
      },
      async save(write: LibraryWrite) {
        const result = await bound.save(write);
        refresh((version) => version + 1);
        return result;
      },
    };
  }, [api, offline, accountId]);
  const [selection, setSelection] = useState<{ session: typeof resources; ref: LibraryRef | null }>({
    session: resources,
    ref: null,
  });
  if (selection.session !== resources) setSelection({ session: resources, ref: null });
  // Replies from a previous session stay invalid even after reconnecting to the same account.
  const currentSession = useRef<typeof resources | null>(null);
  useLayoutEffect(() => {
    currentSession.current = resources;
    return () => {
      currentSession.current = null;
    };
  }, [resources]);
  const select = useCallback(
    (ref: LibraryRef | null) => {
      setSelection((previous) => (previous.session === resources ? { session: resources, ref } : previous));
    },
    [resources],
  );
  return {
    principal,
    identity,
    resources,
    version,
    selected: selection.ref,
    select,
    isCurrent: () => currentSession.current === resources,
  };
}
