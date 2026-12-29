import type { LibraryRef, LibraryWrite } from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Gamepad2, LibraryBig } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createLibraryDesktopApi, type ResourceBridge } from '../shared/resource-api';

export type LibraryHome = { type: 'resources'; fromShelf?: true } | { type: 'shelf' };

export function useLibraryHome(api: ResourceBridge, offline: boolean, accountId: string | undefined) {
  const principal = offline ? null : (accountId ?? null);
  const identity = JSON.stringify([offline, accountId]);
  const [shortcutsVersion, refreshShortcuts] = useState(0);
  const resources = useMemo(() => {
    const bound = createLibraryDesktopApi(api, offline ? null : (accountId ?? null));
    return {
      ...bound,
      async save(write: LibraryWrite) {
        const result = await bound.save(write);
        refreshShortcuts((version) => version + 1);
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
    shortcutsVersion,
    selected: selection.ref,
    select,
    isCurrent: () => currentSession.current === resources,
  };
}

export function LibraryViews({ current, open }: { current: LibraryHome['type']; open: (view: LibraryHome) => void }) {
  return (
    <nav className="library-views" aria-label="Library views">
      <Button
        variant="ghost"
        aria-current={current === 'resources' ? 'page' : undefined}
        onClick={() => open({ type: 'resources' })}
      >
        <LibraryBig /> Resources
      </Button>
      <Button
        variant="ghost"
        aria-current={current === 'shelf' ? 'page' : undefined}
        onClick={() => open({ type: 'shelf' })}
      >
        <Gamepad2 /> Games
      </Button>
    </nav>
  );
}
