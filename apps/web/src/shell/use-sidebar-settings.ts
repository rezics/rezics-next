import { useQuery, type Query, type QueryKey } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@rezics/ui/toaster';
import { m } from '../paraglide/messages.js';
import type { useReaderCurrentOrigin } from '../session/reader';
import { defaultSidebar, sidebarSettings } from './sidebar-model';
import type { InitialSidebar, SidebarSettings } from './sidebar-settings';
import { SHELL_PIN_LIMIT, type ShellCommunities } from './community-navigation';

type PendingFollows = {
  target: Query;
  transport: AbortController;
  current: () => boolean;
  follows: Promise<ShellCommunities | null>;
};

export function useSidebarSettings(
  origin: ReturnType<typeof useReaderCurrentOrigin>,
  enabled: boolean,
  defaultFollows?: QueryKey,
) {
  const { subject, client, session } = origin;
  const key = ['sidebar-preferences', subject, origin.lifetime(0)] as const;
  const [writing, setWriting] = useState<string>();
  const inFlight = useRef<string | undefined>(undefined);
  const lifetime = origin.lifetime(0);
  // Visiting another workspace can hide the sidebar without ending this reader's trial.
  const admitted = origin.current(0, false);
  const feedSession = useMemo(() => (admitted ? {} : undefined), [admitted, subject, lifetime]);
  const includeFollows = !!defaultFollows;
  const initial = useRef<{ pending?: PendingFollows }>({});
  const collections = origin.lifetime(2);
  useLayoutEffect(
    () => () => {
      initial.current.pending?.transport.abort();
      initial.current = {};
    },
    [client, feedSession, collections, includeFollows],
  );
  const busy = writing === lifetime;
  const prefs = useQuery(
    {
      queryKey: key,
      enabled: enabled && !busy,
      gcTime: 0,
      staleTime: 60_000,
      retry: false,
      queryFn: async ({ signal }) => {
        const visit = initial.current;
        const { readInitialSidebar, readSidebarSettings, confirmSidebarPreferenceVersion } =
          await import('./sidebar-settings');
        signal.throwIfAborted();
        if (!subject || !origin.current(0)) throw new Error('Sidebar viewer changed');
        const target = defaultFollows && client.getQueryCache().find({ queryKey: defaultFollows, exact: true });
        const before = target?.state;
        const settings = client.getQueryState(key);
        const cold =
          visit === initial.current &&
          settings?.status === 'pending' &&
          settings.errorUpdateCount === 0 &&
          before?.status === 'pending' &&
          before.fetchStatus === 'idle' &&
          !before.isInvalidated;
        const transport = new AbortController();
        const result: InitialSidebar = cold
          ? await readInitialSidebar({ data: subject, signal: AbortSignal.any([signal, transport.signal]) })
          : { snapshot: await readSidebarSettings({ signal }) };
        const { snapshot } = result;
        const follows = result.follows?.catch(() => null);
        signal.throwIfAborted();
        if (!origin.current(0) || snapshot.subject !== subject) {
          transport.abort();
          throw new Error('Sidebar viewer changed');
        }
        // The existing Follow observer takes the stream once. A write can invalidate even its disabled first read.
        if (target && follows && visit === initial.current && target.state === before) {
          visit.pending = { target, transport, current: () => origin.current(0), follows };
        } else if (follows) transport.abort();
        confirmSidebarPreferenceVersion(client, snapshot);
        return snapshot;
      },
    },
    client,
  );
  // A hydrated render can precede the layout effect that mounts the reader. Dispatch still requires it.
  const current = enabled && admitted;
  const snapshot = current && prefs.isSuccess && prefs.data.subject === subject ? prefs.data : undefined;
  const settings = sidebarSettings(snapshot?.settings ?? null);
  const csrfToken = session.csrfToken;
  const save =
    includeFollows && snapshot?.editable && csrfToken && subject
      ? async (next: SidebarSettings, feedback?: 'inline') => {
          if (inFlight.current === lifetime || !origin.current(0) || origin.credential(0) !== csrfToken) return false;
          // The shell fills in missing sections for display. Editing a feed must not save those defaults.
          if (snapshot.settings && next.sections === settings.sections)
            next = { ...next, sections: snapshot.settings.sections };
          const references = new Set(
            [...next.favorites, ...next.sections.flatMap((section) => section.items)].filter(
              (key) => !key.startsWith('link:'),
            ),
          );
          if (references.size > SHELL_PIN_LIMIT) {
            toast.add({ title: m.sidebar_limit({ count: String(SHELL_PIN_LIMIT) }) });
            return false;
          }
          inFlight.current = lifetime;
          setWriting(lifetime);
          try {
            await client.cancelQueries({ queryKey: key });
            const { saveSidebarSettings, confirmSidebarPreferenceVersion } = await import('./sidebar-settings');
            if (!origin.current(0) || origin.credential(0) !== csrfToken) return false;
            const result = await saveSidebarSettings({
              headers: { 'X-CSRF-Token': csrfToken },
              data: { subject, version: snapshot.version, settings: next === defaultSidebar ? null : next },
            });
            if (!origin.current(0) || result.subject !== subject) return false;
            client.setQueryData(key, result);
            confirmSidebarPreferenceVersion(client, result);
            return true;
          } catch {
            if (origin.current(0)) {
              if (feedback !== 'inline') toast.add({ title: m.sidebar_save_error() });
              await prefs.refetch();
            }
            return false;
          } finally {
            if (inFlight.current === lifetime) {
              inFlight.current = undefined;
              setWriting(undefined);
            }
          }
        }
      : undefined;
  return {
    takeInitialFollows: (queryKey: QueryKey, signal: AbortSignal) => {
      const pending = initial.current.pending;
      if (!pending) return;
      delete initial.current.pending;
      const { target, transport, current, follows } = pending;
      if (
        !current() ||
        target.state.isInvalidated ||
        client.getQueryCache().find({ queryKey, exact: true }) !== target
      ) {
        transport.abort();
        return;
      }
      const abort = () => transport.abort();
      signal.addEventListener('abort', abort, { once: true });
      return follows.finally(() => signal.removeEventListener('abort', abort));
    },
    settings,
    feedSession: current ? feedSession : undefined,
    enabled: current,
    busy,
    ...(save ? { save } : {}),
    pending: enabled && prefs.isPending,
    failed: enabled && prefs.isError,
    retry: () => void prefs.refetch(),
  };
}
