import { readPublicationPolicy } from '../../../src/content/publication-policy.ts';
import { routeOf } from '../../../src/route/route.ts';
import { seedGovernanceAuthority } from './disclosure-fixtures.ts';
import { installRealmMember } from './native-board-host.ts';
import { postPublicationFixture } from './post-publication-fixture.ts';

export async function slowModeFixture() {
  const f = await postPublicationFixture();
  try {
    const placeId: string = f.realm.realmId;
    const policyId = await readPublicationPolicy(f.pool, { placeId, kind: 'discussion' }, Date.now() + 10_000);
    if (!policyId) throw new Error('Missing Realm discussion policy');
    const path = `/v1/publication-places/${placeId}/slow-mode?kind=discussion`;
    const { moderator, other } = f.system.actors;
    for (const member of [moderator, other]) await installRealmMember(f.pool, placeId, member.actor.accountId);
    // Realm ownership alone does not exempt the author. Only the moderator has the explicit place grant.
    await seedGovernanceAuthority(f.pool, routeOf(placeId)!, placeId, moderator.actor.accountId, [
      'moderation:takedown',
    ]);

    async function asModerator(method: string, url: string, body?: unknown, key: string = crypto.randomUUID()) {
      const response = await f.system.kernel.handle(
        new Request(`https://content.test${url}`, {
          method,
          headers: {
            authorization: `Bearer ${moderator.bearer}`,
            ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(key) }),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
      return { status: response.status, value: (await response.json()) as Record<string, any> };
    }
    const set = (intervalSeconds: number, key?: string) => asModerator('PUT', path, { intervalSeconds }, key);
    return { ...f, placeId, policyId, path, asModerator, set };
  } catch (error) {
    await f.close();
    throw error;
  }
}
