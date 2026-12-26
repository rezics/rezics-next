import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { toast } from '@rezics/ui/toaster';
import { m } from '../paraglide/messages.js';
import type { useReaderCurrentOrigin } from '../session/reader';
import { defaultSidebar, sidebarSettings } from './sidebar-model';
import type { SidebarSettings } from './sidebar-settings';
import { SHELL_PIN_LIMIT } from './community-navigation';

export function useSidebarSettings(origin: ReturnType<typeof useReaderCurrentOrigin>, enabled: boolean) {
  const { subject, client, session } = origin;
  const key = ['sidebar-preferences', subject, origin.lifetime(0)] as const;
  const [writing, setWriting] = useState<string>();
  const inFlight = useRef<string | undefined>(undefined);
  const lifetime = origin.lifetime(0);
  const feedSession = useMemo(() => (enabled && subject ? {} : undefined), [enabled, subject, lifetime]);
  const busy = writing === lifetime;
  const prefs = useQuery(
    {
      queryKey: key,
      enabled: enabled && !busy,
      gcTime: 0,
      staleTime: 60_000,
      retry: false,
      queryFn: async ({ signal }) => {
        const { readSidebarSettings, confirmSidebarPreferenceVersion } = await import('./sidebar-settings');
        signal.throwIfAborted();
        const snapshot = await readSidebarSettings({ signal });
        signal.throwIfAborted();
        if (!origin.current(0) || snapshot.subject !== subject) throw new Error('Sidebar viewer changed');
        confirmSidebarPreferenceVersion(client, snapshot);
        return snapshot;
      },
    },
    client,
  );
  // A hydrated render can precede the layout effect that mounts the reader. Dispatch still requires it.
  const current = enabled && origin.current(0, false);
  const snapshot = current && prefs.isSuccess && prefs.data.subject === subject ? prefs.data : undefined;
  const settings = sidebarSettings(snapshot?.settings ?? null);
  const csrfToken = session.csrfToken;
  const save =
    snapshot?.editable && csrfToken && subject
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
    settings,
    feedSession,
    enabled: current,
    busy,
    ...(save ? { save } : {}),
    pending: enabled && prefs.isPending,
    failed: enabled && prefs.isError,
    retry: () => void prefs.refetch(),
  };
}
