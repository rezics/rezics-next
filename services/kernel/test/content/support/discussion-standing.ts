import { readPublicationPolicy } from '../../../src/content/publication-policy.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import type { standingFixture } from '../../access/standing-fixture.ts';

type Fixture = Awaited<ReturnType<typeof standingFixture>>;

export async function standingBearers(fixture: Fixture) {
  const credentials = new Map<string, string>();
  for (const id of [fixture.actor, fixture.principal, fixture.recipient]) {
    credentials.set(id, (await fixture.context(id)).bearer);
  }
  return credentials;
}

export async function grantGlobalDiscussion(fixture: Fixture) {
  const policyId = await readPublicationPolicy(
    fixture.pool,
    { placeId: GLOBAL_CONTEXT, kind: 'discussion' },
    Date.now() + 10_000,
  );
  if (!policyId) throw new Error('Missing Global discussion policy');
  await fixture.grant(fixture.actor, 'thread:create', { route: 0, id: GLOBAL_CONTEXT });
  await fixture.grant(fixture.actor, 'board:read', { route: 0, id: policyId });
  return policyId;
}
