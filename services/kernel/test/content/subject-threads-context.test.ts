import { expect, test } from 'bun:test';
import { ACCESS_EVIDENCE_TTL_MS } from '../../src/access/evidence-deadline.ts';
import pageSubjectThreads from '../../src/content/page-subject-threads.sql';
import { prepareSubjectThreadContext } from '../../src/content/subject-threads-context.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { subjectPagePublicationFor } from '../../src/semantic/subject-page-publication.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

test('a Global discussion rejects position-only churn and a fresh request observes the new source', async () => {
  const world = await createReactionRelayBase();
  const observer = observeSql(world.system.database.pool);
  let pending: ReturnType<typeof world.call> | undefined;
  try {
    const path = `/v1/subjects/${world.conceptId}/threads?place=${GLOBAL_CONTEXT}&kind=discussion`;
    const prior = await world.call('GET', path);
    expect(prior.response.status, prior.text).toBe(200);
    expect(prior.value?.threads).toEqual([]);
    const before = prior.value!.context;
    const mark = observer.records.length;
    const gate = observer.hold({ statement: pageSubjectThreads.sql }, 'after');
    pending = world.call('GET', path);
    expect(await Promise.race([gate.entered.then(() => true), pending.then(() => false)])).toBeTrue();
    // Commit a real same-home repair request while the candidate page is in flight.
    await subjectPagePublicationFor(world.system.kernel).requestRebuild({
      route: routeOf(world.conceptId)!,
      id: world.conceptId,
    });
    gate.release();
    const stale = await pending;
    expect(stale.response.status, stale.text).toBe(503);
    expect(stale.value).toMatchObject({ code: 'dependency_unavailable' });
    for (const key of ['context', 'threads', 'next']) expect(stale.value).not.toHaveProperty(key);
    expect(observer.records.slice(mark).filter(({ statement }) => statement === pageSubjectThreads.sql)).toHaveLength(1);

    const fresh = await world.call('GET', path);
    expect(fresh.response.status, fresh.text).toBe(200);
    const position = fresh.value!.context.subject.source.position;
    expect(BigInt(position)).toBeGreaterThan(BigInt(before.subject.source.position));
    expect(fresh.value!.context).toEqual({
      ...before,
      subject: { ...before.subject, source: { ...before.subject.source, position } },
    });
  } finally {
    await observer.close();
    await pending?.catch(() => {});
    await world.system.close();
  }
}, 240_000);

test('native Subject lists preserve readable Realm identity and withhold changed required observations', async () => {
  const world = await createReactionRelayBase();
  try {
    const pool = world.system.database.pool;
    const deps = { clock: () => new Date(), pool, access: world.system.access, tokens: world.system.tokenKeys };
    const context = { actor: { kind: 'anonymous' as const }, deadline: Date.now() + 60_000 };
    const realmId = world.mainTarget.realmId;
    const path = `/v1/subjects/${world.conceptId}/threads?place=${realmId}&kind=discussion`;
    const listed = await world.call('GET', path);
    expect(listed.response.status, listed.text).toBe(200);
    expect(listed.value?.context).toMatchObject({
      subject: { id: world.conceptId, label: { language: 'en', value: expect.stringContaining('concept') } },
      place: { kind: 'realm', id: realmId, title: expect.stringContaining('public') },
      kind: 'discussion',
    });
    const slow = await prepareSubjectThreadContext(deps, world.conceptId, realmId, 'discussion', context);
    await Bun.sleep(ACCESS_EVIDENCE_TTL_MS + 25);
    expect(await slow.finish()).toEqual(slow.initial);

    const selected = await prepareSubjectThreadContext(deps, world.conceptId, realmId, 'discussion', context);
    const current = await world.call('GET', `/v1/realms/${realmId}`);
    await world.command(
      'PATCH',
      `/v1/realms/${realmId}`,
      { title: 'Changed current place' },
      { headers: { 'if-match': JSON.stringify(current.value?.realm.headRevisionId) }, expectedStatus: 200 },
    );
    await expect(selected.finish()).rejects.toMatchObject({ code: 'dependency_unavailable' });
    const retry = await world.call('GET', path);
    expect(retry.response.status, retry.text).toBe(200);
    expect(retry.value?.context.place.title).toBe('Changed current place');

    const protectedTarget = await world.createRealmTarget('Protected selected place', 'protected');
    const protectedPath = path.replace(realmId, protectedTarget.realmId);
    const denied = await world.call('GET', protectedPath);
    expect(denied.response.status, denied.text).toBe(404);
    expect(denied.value).not.toHaveProperty('threads');
    const owner = await world.call('GET', protectedPath, { bearer: world.author.bearer });
    expect(owner.response.status, owner.text).toBe(200);
    expect(owner.value?.context.place).toMatchObject({ kind: 'realm', id: protectedTarget.realmId });

    const beforeHide = await prepareSubjectThreadContext(deps, world.conceptId, realmId, 'review', context);
    await pool.query(
      "UPDATE semantic.subject SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(world.conceptId), world.conceptId],
    );
    await expect(beforeHide.finish()).rejects.toMatchObject({ name: 'ContentNotFoundError' });
    const hidden = await world.call('GET', path);
    expect(hidden.response.status, hidden.text).toBe(404);
    expect(hidden.value).not.toHaveProperty('context');
  } finally {
    await world.system.close();
  }
});
