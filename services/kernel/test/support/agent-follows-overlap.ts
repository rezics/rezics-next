import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { agentFollowsRelease } from '../../../../packages/definitions/test/fixtures/agent-follows-release.ts';
import { accessCommandAuthorization } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';
import { GLOBAL_CONTEXT_RESOURCE } from '../../src/semantic/contract/global-context.ts';
import { activateRelease, activeRelease, publishRelease } from '../../src/semantic/definitions.ts';
import { admitMergeSubjects } from '../../src/semantic/merges.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { admittedAccess, authenticateAccount } from './admitted-access.ts';

/** Use ordinary authoring and admission with independent Subject homes and an exact original Account target. */
export async function activateAgentFollowsFixture(pool: Pool, owner: string, reviewer: string) {
  const reviewActions = ['definitions:publish', 'definitions:activate', 'subject:merge'];
  const createAction = 'subject:create';
  const resource = GLOBAL_CONTEXT_RESOURCE;
  await pool.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     SELECT $1::integer,$2::uuid,$3::uuid,action,'(,)'::tstzrange,$3::uuid FROM unnest($4::text[]) action
     UNION ALL SELECT $1::integer,$2::uuid,$5::uuid,$6::text,'(,)'::tstzrange,$5::uuid`,
    [resource.route, resource.id, reviewer, reviewActions, owner, createAction],
  );
  const access = admittedAccess({
    actions: new Map([...reviewActions, createAction].map((action) => [action, { anonymous: false }])),
  });
  const authorize = async (accountId: string, action: string) => {
    const deadline = Date.now() + 30_000;
    const context = { pool, deadline };
    const actor = await authenticateAccount(access, context, {
      accountId,
      clientId: 'account-follows-overlap',
      scopes: [action],
    });
    const authorization = await accessCommandAuthorization(
      access,
      actor,
      action,
      resource,
      context,
      () => new Error(`Denied ${action}`),
    );
    const idempotencyKey = randomUUID();
    return {
      actor,
      deadline,
      authorization,
      authorize: authorization.check,
      idempotencyKey,
      digest: createHash('sha256').update(idempotencyKey).digest(),
    };
  };

  const prior = await activeRelease(pool);
  if (!prior) throw new Error('Account Follows fixture requires an active base release');
  const release = agentFollowsRelease(prior.release);
  const published = await publishRelease(pool, { ...(await authorize(reviewer, 'definitions:publish')), release });
  const activated = await activateRelease(pool, {
    ...(await authorize(reviewer, 'definitions:activate')),
    releaseDigest: published.digest,
    expectedHead: prior.head,
  });
  const pins = { digest: published.digest, release };

  return {
    pins,
    async createPair(holderRoute: number, otherRoute: number) {
      const holder = newId(holderRoute);
      const other = newId(otherRoute);
      const original = accountAgentId(owner);
      await createSubject(pool, {
        ...(await authorize(owner, createAction)),
        target: { route: holderRoute, id: holder },
        release: pins,
        item: {
          type: 'schema:Person',
          labels: { en: 'Fixture Follows holder' },
          statements: {
            'wdt:P155': [
              {
                property: { id: 'wdt:P155' },
                value: { type: 'value', content: original },
                references: [
                  {
                    parts: [
                      {
                        property: { id: 'schema:url' },
                        value: { type: 'value', content: 'https://example.test/account-follows-overlap' },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      });
      await createSubject(pool, {
        ...(await authorize(owner, createAction)),
        target: { route: otherRoute, id: other },
        release: pins,
        item: { type: 'schema:Person', labels: { en: 'Fixture merge partner' } },
      });
      return { holder, other, original };
    },
    async admitOverlap(holder: string, other: string) {
      const options = await authorize(reviewer, 'subject:merge');
      if (routeOf(holder) === routeOf(other)) throw new Error('Expected distinct fixture routes');
      return admitMergeSubjects(pool, {
        ...options,
        subjects: [holder, other],
        survivor: holder,
        authorizationFor: () => Promise.resolve(options.authorization),
        release: pins,
      });
    },
    async restoreRelease() {
      await activateRelease(pool, {
        ...(await authorize(reviewer, 'definitions:activate')),
        releaseDigest: prior.digest,
        expectedHead: activated.head,
      });
    },
  };
}
