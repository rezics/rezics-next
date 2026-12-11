import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';

export type SelectedRealm = {
  realmId: string;
  title: string;
  summary: string;
  address: string | null;
};
export type RealmReading = { state: 'ready'; realm: SelectedRealm } | { state: 'denied' | 'unavailable' | 'retired' };
export type RealmReadInput = { realmId: string; subject: string; locale: string };
export type RealmRead = RealmReadInput & { result: RealmReading };

/** One explicit point read. Native resource admission remains the authority. */
export async function readSelectedRealm(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: RealmReadInput,
  admit: (authorization: string) => Promise<boolean> = async () => true,
): Promise<RealmRead> {
  const unavailable = (): RealmRead => ({ ...input, result: { state: 'unavailable' } });
  if (await prepareSession(request, env)) return unavailable();
  const subject = sessionSubject(request);
  const authorization = viewerCredential(request);
  if (!subject || subject !== input.subject || !authorization) return unavailable();
  const envelope = { ...input, subject };
  try {
    if (!(await admit(authorization))) return { ...envelope, result: { state: 'denied' } };
    const response = await client.realms({ realmId: input.realmId }).get({
      headers: { authorization, 'accept-language': input.locale },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (response.status === 401 || response.status === 403) return { ...envelope, result: { state: 'denied' } };
    if (response.status === 404 || response.status === 410) return { ...envelope, result: { state: 'retired' } };
    if (response.error || !response.data) return unavailable();
    const realm = response.data.realm;
    if (realm.realmId !== input.realmId) return unavailable();
    if (realm.state !== 'active') return { ...envelope, result: { state: 'retired' } };
    return {
      ...envelope,
      result: {
        state: 'ready',
        realm: {
          realmId: realm.realmId,
          title: realm.title,
          summary: realm.summary,
          address: realm.address,
        },
      },
    };
  } catch {
    return unavailable();
  }
}
