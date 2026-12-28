import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAccountSync, useSyncEnabled } from '../../../../account-sync';
import { useSession } from '../../../../session';
import { readingAdapter, refreshShelf, shelfEvent, shelfOwner } from './reading-shelf';

export function useReadingShelf() {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? shelfOwner(session.subject) : null;
  const enabled = useSyncEnabled(viewer, 'reading-plans');
  const adapter = useMemo(() => (viewer ? readingAdapter(viewer) : null), [viewer]);
  return { adapter, owner: enabled && viewer ? viewer : null };
}

// Lists owns the control. Register the same area while visiting a guide or adapting it.
export function useGuideShelf(active: boolean) {
  const { adapter, owner } = useReadingShelf();
  useAccountSync(active ? adapter : null, refreshShelf);
  return owner;
}

export function useShelfRevision() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    const events = [shelfEvent, 'storage', 'pageshow'];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, []);
  return version;
}

export function useShelfVisit(owner: string | null) {
  const visit = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    visit.current = controller;
    return () => controller.abort();
  }, [owner]);
  return () => visit.current!.signal;
}
