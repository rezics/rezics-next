import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../../kernel/client';
import { requestLanguages } from '../../kernel/languages';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import type { ReadingScheduleEntry } from '../reading-schedule';
import { presentNativeRealmHome } from '../realm-home-native';
import { realmAppSelection } from './apps-command';

const id = v.pipe(v.string(), v.uuid());
const target = v.strictObject({ realmId: id, subject: id, field: v.picklist(['apps', 'schedule']) });
export type EditorRead =
  | { kind: 'apps'; head: string; appIds: string[] }
  | { kind: 'schedule'; head: string; schedule: ReadingScheduleEntry[] }
  | { kind: 'denied' | 'unavailable' };

// Both fields belong to Home. Project only what the current editor is authorized to compare.
export const readRealmEditor = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(target, input))
  .handler(async ({ data }): Promise<EditorRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (await prepareSession(request, env as Partial<SessionEnv>)) return { kind: 'denied' };
    const credential = viewerCredential(request);
    if (!credential || sessionSubject(request) !== data.subject) return { kind: 'denied' };
    const { realmId, field } = data;
    try {
      const response = await kernelClient(undefined, credential)
        .realms({ realmId })
        .home.get({
          query: { languages: requestLanguages(requestLocale(request) ?? 'en') },
          fetch: { cache: 'no-store', signal: request.signal },
        });
      if ([401, 403, 404].includes(response.status)) return { kind: 'denied' };
      if (response.status !== 200 || response.error || !response.data) return { kind: 'unavailable' };
      if (response.data.realm.realmId !== realmId || response.data.realm.state !== 'active') return { kind: 'denied' };
      const { realm } = presentNativeRealmHome(response.data, { realmId, credentialMode: 'session' });
      if (
        realm.nativeObservation?.viewer.state !== 'member' ||
        realm.nativeObservation.actions.manage !== 'admitted' ||
        realm.presentation?.state === 'hidden' ||
        !realm.continuity ||
        realm.continuity.governanceReadOnly ||
        realm.continuity.ownershipState === 'orphaned'
      )
        return { kind: 'denied' };
      const head = realm.nativeSource?.realm.headRevisionId;
      if (!v.is(id, head)) return { kind: 'unavailable' };
      if (field === 'schedule')
        return realm.readingSchedule
          ? { kind: 'schedule', head, schedule: realm.readingSchedule }
          : { kind: 'unavailable' };
      const appIds = realm.nativeSource?.realm.appIds ?? [];
      return v.is(realmAppSelection, appIds) ? { kind: 'apps', head, appIds } : { kind: 'unavailable' };
    } catch {
      return { kind: 'unavailable' };
    }
  });
