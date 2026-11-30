import { expect, test } from 'bun:test';
import { CHECKIN_GLOBAL_XP_GATE, CHECKIN_SPACE_XP_GATE, GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { routeOf } from '../../src/route/route.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const globalPath = '/v1/checkIn/global';
const spacePath = (spaceId: string) => `/v1/checkIn/spaces/${spaceId}`;
const xpPath = (path: string) => `${path}/xp`;
const globalGrant = `gate:${CHECKIN_GLOBAL_XP_GATE}`;
const spaceGrant = `gate:${CHECKIN_SPACE_XP_GATE}`;
const globalScopeId = '00000000-0000-0000-0000-000000000000';

function xp(taskId: 'catalogue_adoption' | 'space_publication', totalXp: 0 | 25) {
  return {
    progress: { version: 1, totalXp, level: 1, nextLevelXp: 100 },
    task: { id: taskId, completed: totalXp > 0 },
  };
}

test('mounted Check-in grants make both tracks independently usable and isolate exact Space awards', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const contributor = author.actor.accountId;
    const editor = system.actors.other.actor.accountId;
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, contributor, ['gate:any', 'statement:propose']);
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, editor, [
      'subject:create',
      'context:accept',
      'context:adopt',
      'space:create',
      'realm:create',
    ]);

    async function call(
      path: string,
      status: number,
      body?: object,
      options?: { other?: boolean; anonymous?: boolean; head?: string },
    ) {
      const response = await fixture.call(body ? 'POST' : 'GET', path, body, options);
      expect(response.status, JSON.stringify({ path, ...response.value })).toBe(status);
      return response.value;
    }

    const { space: first } = await call('/v1/spaces', 201, { title: 'Editor’s Space' }, { other: true });
    const spaceA = first.spaceId as string;
    const { realm } = await call(
      '/v1/realms',
      201,
      {
        spaceId: spaceA,
        title: 'Public Realm owned by the editor',
        visibility: 'public',
        contextId: GLOBAL_CONTEXT.id,
      },
      { other: true },
    );
    const { space: second } = await fixture.command('/v1/spaces', { title: 'Another Space' });
    const spaceB = second.spaceId as string;
    await fixture.command('/v1/realms', {
      spaceId: spaceB,
      title: 'Another public Realm in the same Context',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT.id,
    });

    async function setGrants(grants: readonly string[]) {
      await pool.query(
        `DELETE FROM access.resource_grant WHERE route = 0 AND resource_id = $1 AND subject_kind = 'identity'
           AND subject_id = $2 AND action = ANY($3::text[])`,
        [GLOBAL_CONTEXT.id, contributor, [globalGrant, spaceGrant]],
      );
      await installIdentityGrants(pool, GLOBAL_CONTEXT.id, contributor, grants);
    }

    const { subject } = await call(
      '/v1/subjects',
      201,
      { type: 'schema:Person', labels: { en: 'An independently reviewed Check-in contribution' } },
      { other: true },
    );
    const subjectId = subject.id as string;
    const subjectPath = `/v1/subjects/${subjectId}`;
    const citation = (content: string) => ({ property: { id: 'schema:url' }, value: { type: 'value', content } });
    const { candidate } = await call(`${subjectPath}/candidates`, 201, {
      statement: {
        ...citation('https://example.test/native-check-in'),
        references: [{ parts: [citation('https://example.test/source')] }],
      },
    });
    await call(
      `${subjectPath}/candidates/${candidate}:accept`,
      200,
      { context: GLOBAL_CONTEXT.id, expected_head: null },
      { other: true },
    );
    await call(
      `${subjectPath}:adopt`,
      200,
      {
        context: GLOBAL_CONTEXT.id,
        property: 'schema:url',
        mode: 'replace',
        selection: [{ candidate, rank: 'normal' }],
        expected_head: null,
      },
      { other: true },
    );
    const claim = { subjectId };
    const attend = { kind: 'check-in' };

    await call(globalPath, 401, undefined, { anonymous: true });
    await call(xpPath(globalPath), 403, undefined, { anonymous: true });
    for (const path of [globalPath, spacePath(spaceA), spacePath(spaceB)]) {
      expect(await call(path, 200)).toMatchObject({ checkedIn: false });
      await call(xpPath(path), 403);
      await call(xpPath(path), 403, claim);
    }

    // Global alone can issue its real award. Neither a missing check-in nor a wildcard admits a claim.
    await setGrants([globalGrant]);
    expect(await call(xpPath(globalPath), 200)).toEqual(xp('catalogue_adoption', 0));
    await call(xpPath(globalPath), 422, claim);
    expect(await call(globalPath, 200, attend)).toMatchObject({
      day: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      checkedIn: true,
    });
    expect(await call(xpPath(globalPath), 200, claim)).toEqual(xp('catalogue_adoption', 25));
    await call(xpPath(spacePath(spaceA)), 403);
    await call(xpPath(spacePath(spaceA)), 403, claim);

    // Space alone can issue, after a different editor actually publishes the adopted Subject in that Space.
    await setGrants([spaceGrant]);
    await call(xpPath(globalPath), 403);
    await call(xpPath(globalPath), 403, claim);
    for (const scope of [spaceA, spaceB])
      expect(await call(spacePath(scope), 200, attend)).toMatchObject({ checkedIn: true });
    expect(await call(xpPath(spacePath(spaceA)), 200)).toEqual(xp('space_publication', 0));
    await call(xpPath(spacePath(spaceA)), 422, claim);
    const publicationPath = `/v1/realms/${realm.realmId}/publications`;
    const { publication } = await call(publicationPath, 201, { subjectId }, { other: true });

    // A concurrent native withdrawal owns the Realm update lane. A claim leaves that lane retryable.
    const locker = await pool.connect();
    const withdrawal = await (async () => {
      try {
        await locker.query('BEGIN');
        const backend = (await locker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
        await locker.query('SELECT 1 FROM community.realm WHERE route = $1 AND realm_id = $2 FOR UPDATE', [
          routeOf(realm.realmId),
          realm.realmId,
        ]);
        const pending = fixture.call('POST', `${publicationPath}/${subjectId}:withdraw`, undefined, {
          other: true,
          head: publication.publicationId,
        });
        try {
          let waiting = false;
          for (let attempt = 0; attempt < 80 && !waiting; attempt += 1) {
            const probe = await pool.query('SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [
              backend,
            ]);
            waiting = probe.rowCount === 1;
            if (!waiting) await Bun.sleep(25);
          }
          expect(waiting).toBe(true);
          await call(xpPath(spacePath(spaceA)), 503, claim);
        } finally {
          await locker.query('ROLLBACK');
        }
        return await pending;
      } finally {
        locker.release();
      }
    })();
    expect(withdrawal.status, JSON.stringify(withdrawal.value)).toBe(200);
    await call(xpPath(spacePath(spaceA)), 422, claim);
    await call(publicationPath, 201, { subjectId }, { other: true, head: withdrawal.value.publication.publicationId });
    expect(await call(xpPath(spacePath(spaceA)), 200, claim)).toEqual(xp('space_publication', 25));
    expect(await call(xpPath(spacePath(spaceB)), 422, claim)).toMatchObject({ code: 'check_in_ineligible' });
    expect(await call(xpPath(spacePath(spaceB)), 200)).toEqual(xp('space_publication', 0));

    // With both grants, the same source keeps its exact independent total through repeated requests.
    await setGrants([globalGrant, spaceGrant]);
    const replay = await Promise.all([
      call(xpPath(globalPath), 200, claim),
      call(xpPath(globalPath), 200, claim),
      call(xpPath(spacePath(spaceA)), 200, claim),
      call(xpPath(spacePath(spaceA)), 200, claim),
    ]);
    expect(replay).toEqual([
      xp('catalogue_adoption', 25),
      xp('catalogue_adoption', 25),
      xp('space_publication', 25),
      xp('space_publication', 25),
    ]);
    await call(xpPath(spacePath(spaceB)), 422, claim);
    const { rows } = await pool.query(
      `SELECT e.scope_id, e.candidate_id, t.total_xp::int AS total
         FROM progression.check_in_xp_entry e JOIN progression.check_in_xp_total t USING (account_id, scope_id)
         WHERE e.account_id = $1 ORDER BY e.scope_id`,
      [contributor],
    );
    expect(rows).toEqual([
      { scope_id: globalScopeId, candidate_id: candidate, total: 25 },
      { scope_id: spaceA, candidate_id: candidate, total: 25 },
    ]);
    await pool.query('UPDATE progression.check_in_xp_entry SET day = day - 1 WHERE account_id = $1', [contributor]);
    await call(xpPath(globalPath), 422, claim);
    await call(xpPath(spacePath(spaceA)), 422, claim);
  } finally {
    await fixture.close();
  }
}, 180_000);
