import { useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { m } from '../paraglide/messages.js';
import { personalRead } from '../kernel/query';
import { useSession } from '../session/query';
import { draftFetch } from '../threads/composer';
import { uploadRealmImage, resumeRealmImageUpload } from '../threads/upload';
import {
  readRealmAppearanceSettings,
  changeRealmAppearanceSettings,
  resolveRealmAppearanceChoice,
  readRealmRulesAuthoring,
  publishRulesOpening,
} from './realm-actions';
import { RealmAppearanceSettings } from './realm-presentation-settings';
import type { RealmAppearanceAdapter, RealmAppearanceRead } from './realm-presentation';
import { useRealmAppearanceCaller } from './realm-appearance-caller-lifetime';

const unavailable: RealmAppearanceRead = { kind: 'unavailable' };

export function RealmAppearancePanel({
  active = true,
  realmId,
  renderWorkspaceTitle,
}: {
  active?: boolean;
  realmId: string;
  renderWorkspaceTitle?: (title: string) => ReactNode;
}) {
  const { state, csrfToken, subject } = useSession();
  const viewer = state === 'signed-in' && subject ? subject : null;
  const queries = useQueryClient();
  const adapter = useMemo<RealmAppearanceAdapter>(
    () => ({
      read: (targetRealm) => readRealmAppearanceSettings({ data: { realmId: targetRealm } }),
      change: (data) =>
        csrfToken
          ? changeRealmAppearanceSettings({ data, headers: { 'X-CSRF-Token': csrfToken } })
          : Promise.resolve({ kind: 'denied' }),
      select: (data) => resolveRealmAppearanceChoice({ data }),
      prepareRules: (targetRealm, signal) => readRealmRulesAuthoring({ data: { realmId: targetRealm }, signal }),
      publishRules: (data, token) =>
        publishRulesOpening({ data, headers: { 'X-CSRF-Token': token }, fetch: draftFetch(data.body) }),
      upload: (targetRealm, slot, file, signal, key) =>
        uploadRealmImage(targetRealm, slot === 'avatar' ? 'realm-icon' : 'realm-banner', file, signal, key),
      resume: resumeRealmImageUpload,
    }),
    [csrfToken],
  );
  const caller = useRealmAppearanceCaller(realmId, adapter, { state, csrfToken, subject: subject ?? null });
  const queryKey = useMemo(
    () =>
      [
        'realm-appearance',
        realmId,
        viewer,
        caller.source?.id ?? null,
        caller.cacheRevision,
        caller.lifetime.id,
        caller.ready,
        caller.lifetime.locale,
      ] as const,
    [
      realmId,
      viewer,
      caller.source?.id,
      caller.cacheRevision,
      caller.lifetime.id,
      caller.ready,
      caller.lifetime.locale,
    ],
  );
  useEffect(() => () => queries.removeQueries({ queryKey, exact: true }), [queries, queryKey]);
  const { data, isError } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!caller.lifetime.current()) return unavailable;
      try {
        const result = await adapter.read(realmId);
        return caller.lifetime.current() ? result : unavailable;
      } catch {
        return unavailable;
      }
    },
    enabled: personalRead.enabled && viewer !== null && caller.ready,
    staleTime: 0,
    retry: false,
  });
  const initial = isError ? unavailable : data;
  if (viewer === null || !caller.ready || initial?.kind === 'hidden')
    return renderWorkspaceTitle ? <p role="status">{m.access_denied()}</p> : null;
  if (!initial) return renderWorkspaceTitle ? <p role="status">{m.rw_realm_checking()}</p> : null;
  return (
    <RealmAppearanceSettings
      active={active}
      key={`${realmId}:${viewer}:${caller.lifetime.id}`}
      renderWorkspaceTitle={renderWorkspaceTitle}
      realmId={realmId}
      initial={initial}
      adapter={adapter}
      lifetime={caller.lifetime}
    />
  );
}
