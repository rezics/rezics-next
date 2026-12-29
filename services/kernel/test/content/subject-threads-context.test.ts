import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createSubjectThreadEffect } from '../../src/content/subject-thread-index.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import readLabelChoices from '../../src/semantic/read-label-choices.sql';
import { decodeSession } from '../../src/tokens/session.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { ACCESS_EVIDENCE_TTL_MS } from '../../src/access/evidence-deadline.ts';
import pageSubjectThreads from '../../src/content/page-subject-threads.sql';
import { prepareSubjectThreadContext } from '../../src/content/subject-threads-context.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT, GLOBAL_CONTEXT_RESOURCE } from '../../src/semantic/contract/global-context.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { nativeGrantor } from './support/native-system.ts';
import { subjectPagePublicationFor } from '../../src/semantic/subject-page-publication.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

const openingEvent = 'com.rezics.content.thread.created.v1';

async function projectOpening(pool: Pool, postId: string) {
  const result = await pool.query<{
    id: string;
    partition_no: number;
    epoch: number;
    position: string;
    recorded_at: Date;
    data: unknown;
  }>(
    `SELECT id, partition_no, epoch, position::text, recorded_at, data
     FROM core.outbox WHERE subject=$1 AND type=$2 ORDER BY position DESC LIMIT 1`,
    [postId, openingEvent],
  );
  const event = result.rows[0];
  if (!event) throw new Error('Missing native opening event');
  await createSubjectThreadEffect(pool).run({
    specversion: '1.0',
    id: event.id,
    source: `urn:rezics:log:${event.partition_no}.${event.epoch}`,
    sequence: event.position.padStart(19, '0'),
    type: openingEvent,
    subject: postId,
    time: event.recorded_at.toISOString(),
    datacontenttype: 'application/json',
    data: event.data,
  });
}

test('an empty Global first page proves the same range on the later Subject cut or fails closed', async () => {
  const world = await createReactionRelayBase();
  const pool = world.system.database.pool;
  const observer = observeSql(pool);
  let pending: ReturnType<typeof world.call> | undefined;
  try {
    const boardId = await readPublicationPolicy(
      pool,
      { placeId: GLOBAL_CONTEXT, kind: 'discussion' },
      Date.now() + 5_000,
    );
    if (!boardId) throw new Error('Global policy missing');
    // A repair on the Board home can legitimately invalidate the independent entry.
    const subjectId = [world.conceptId, world.schemeId].find(
      (id) => partitionOf(routeOf(id)!) !== partitionOf(routeOf(boardId)!),
    );
    if (!subjectId) throw new Error('Need a separate Subject home');
    const route = routeOf(subjectId)!;
    const path = `/v1/subjects/${subjectId}/threads?place=${GLOBAL_CONTEXT}&kind=discussion&limit=1`;
    const rebuild = () => subjectPagePublicationFor(world.system.kernel).requestRebuild({ route, id: subjectId });
    const during = async (
      target: string,
      change: () => Promise<void>,
      bearer?: string,
      statement = pageSubjectThreads.sql,
    ) => {
      const mark = observer.records.length;
      const gate = observer.hold({ statement }, 'after');
      const response = world.call('GET', target, bearer ? { bearer } : {});
      pending = response;
      try {
        expect(await Promise.race([gate.entered.then(() => true), response.then(() => false)])).toBeTrue();
        await change();
      } finally {
        gate.release();
      }
      const result = await response;
      const records = observer.records.slice(mark);
      const ranges = records.filter((r) => r.statement === pageSubjectThreads.sql);
      return { result, ranges, records };
    };
    const rejected = (
      { result, ranges }: Awaited<ReturnType<typeof during>>,
      count: number,
      code = 'dependency_unavailable',
    ) => {
      expect(result.response.status, result.text).toBe(503);
      expect(result.value).toMatchObject({ code });
      for (const key of ['context', 'entry', 'threads', 'next']) expect(result.value).not.toHaveProperty(key);
      expect(ranges).toHaveLength(count);
    };

    const prior = await world.call('GET', path);
    expect(prior.response.status, prior.text).toBe(200);
    expect(prior.value).toMatchObject({ threads: [], next: null, entry: { state: 'current' } });
    expect(observer.records.filter((r) => r.statement === pageSubjectThreads.sql)).toHaveLength(1);
    const { result, ranges, records } = await during(path, rebuild);
    expect(result.response.status, result.text).toBe(200);
    expect(result.value).toMatchObject({ threads: [], next: null, reactionsAsOf: null });
    const current = result.value!.context.subject.source;
    expect(BigInt(current.position)).toBeGreaterThan(BigInt(prior.value!.context.subject.source.position));
    expect(result.value!.context).toEqual({
      ...prior.value!.context,
      subject: { ...prior.value!.context.subject, source: current },
    });
    expect(result.value!.entry).toEqual({
      ...prior.value!.entry,
      observations: { ...prior.value!.entry.observations, subject: current },
    });
    const session = decodeSession(world.system.tokenKeys, 'anonymous', result.response.headers.get(SESSION_HEADER)!);
    expect(session).toContainEqual({ ...current, position: BigInt(current.position) });
    expect(ranges).toHaveLength(2);
    expect(ranges[1]!.parameters).toEqual(ranges[0]!.parameters);
    const choices = records.filter((r) => r.statement === readLabelChoices.sql);
    expect(choices).toHaveLength(2);
    expect(choices[1]!.parameters).toEqual(choices[0]!.parameters);
    expect(records.indexOf(choices[0]!)).toBeLessThan(records.indexOf(ranges[0]!));
    const connection = records.filter((r) => r.connectionId === ranges[1]!.connectionId);
    const second = connection.indexOf(ranges[1]!);
    expect(connection[second - 1]).toBe(choices[1]!);
    expect(connection[second + 1]?.statement).toBe('COMMIT');

    const signed = await during(path, rebuild, world.author.bearer);
    expect(signed.result.response.status, signed.result.text).toBe(200);
    expect(signed.result.response.headers.get('cache-control')).toBe('private, no-store');
    expect(signed.ranges).toHaveLength(2);
    expect(signed.result.value!.entry.observations.subject).toEqual(signed.result.value!.context.subject.source);

    observer.armFault({
      match: { statement: pageSubjectThreads.sql, occurrence: 2 },
      boundary: 'after',
      error: new AccessUnavailableError('overloaded'),
    });
    rejected(await during(path, rebuild), 2, 'overloaded');
    rejected(await during(path.replace('kind=discussion', 'kind=review'), rebuild), 1);
    rejected(
      await during(path, async () => {
        await pool.query(
          'UPDATE semantic.subject SET security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2',
          [route, subjectId],
        );
        await rebuild();
      }),
      1,
    );
    rejected(
      await during(path, async () => {
        await pool.query(
          'UPDATE content.publication_policy SET security_revision=security_revision+1 WHERE route=$1 AND board_id=$2',
          [routeOf(boardId), boardId],
        );
        await rebuild();
      }),
      1,
    );

    // Governance can manage grants but must itself hold the action on the exact parent.
    // Give the ordinary author a native grant before creating the concealed Global openings.
    const grantor = nativeGrantor(world.system);
    await installIdentityGrants(pool, GLOBAL_CONTEXT, grantor.actor.accountId, ['thread:create']);
    await world.command(
      'POST',
      '/v1/grants',
      {
        resource: GLOBAL_CONTEXT_RESOURCE,
        subject: { kind: 'account', id: world.author.accountId },
        actions: ['thread:create'],
        valid: '(,)',
      },
      { bearer: grantor.bearer, expectedStatus: 201 },
    );

    const opening = async (visibility: 'draft' | 'published') => {
      const created = await world.command('POST', '/v1/threads', {
        title: 'Discussion on the Global board',
        subjectId,
        placeId: GLOBAL_CONTEXT,
        visibility,
        licence: 'MIT',
        body: fromPlainText('Opening contribution'),
      });
      expect(created.thread).toMatchObject({
        authorId: world.author.accountId,
        placeId: GLOBAL_CONTEXT,
        boardId,
        kind: 'discussion',
        visibility,
        subjectIds: [subjectId],
        firstPost: { visibility },
      });
      return { threadId: created.thread.id as string, postId: created.thread.firstPost.id as string };
    };
    const draft = await opening('draft');
    // Even a newly indexed key the viewer cannot see invalidates the empty cut.
    rejected(await during(path, () => projectOpening(pool, draft.postId)), 2);
    // The next request starts with a concealed key. It must never use the empty exception.
    rejected(await during(path, rebuild), 1);
    // Draft keys prevent the empty shortcut but never enter the published activity order.
    const concealed = await world.call('GET', path);
    expect(concealed.response.status, concealed.text).toBe(200);
    expect(concealed.value).toMatchObject({ threads: [], next: null });
    // Leave two published upper bounds behind after withdrawal. At limit one the
    // first concealed result still needs a sealed continuation to visit the other.
    for (let n = 0; n < 2; n++) {
      const { threadId, postId } = await opening('published');
      await projectOpening(pool, postId);
      await pool.query(
        "UPDATE content.thread SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2",
        [routeOf(threadId)!, threadId],
      );
    }
    const mark = observer.records.length;
    const full = await world.call('GET', path);
    expect(full.response.status, full.text).toBe(200);
    expect(full.value!.threads).toEqual([]);
    expect(full.value!.next).toBeString();
    const continued = `${path}&cursor=${encodeURIComponent(full.value!.next)}`;
    // The continuation seeks in the activity index. Only the first Global page
    // also examines the raw Subject range for the empty-discussion exception.
    const activity = observer.records
      .slice(mark)
      .find(({ statement }) => statement.includes('content.subject_thread') && statement.includes('upper_at'));
    if (!activity) throw new Error('Missing activity seek');
    rejected(await during(continued, rebuild, undefined, activity.statement), 0);
    const retry = await world.call('GET', continued);
    expect(retry.response.status, retry.text).toBe(200);
    expect(retry.value).toMatchObject({ threads: [], next: null });
  } finally {
    await observer.close();
    await pending?.catch(() => {});
    await world.system.close();
  }
}, 240_000);

test('native Subject lists preserve readable Realm identity and withhold changed required observations', async () => {
  const world = await createReactionRelayBase();
  try {
    const { subject } = await world.command<{ subject: { id: string } }>('POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Night train', de: 'Nachtzug', ja: '夜行列車' },
      aliases: { ko: ['야간 열차'] },
      statements: {
        'schema:inLanguage': [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } }],
      },
    });
    const pool = world.system.database.pool;
    const deps = { clock: () => new Date(), pool, access: world.system.access, tokens: world.system.tokenKeys };
    const context = { actor: { kind: 'anonymous' as const }, deadline: Date.now() + 60_000 };
    const realmId = world.mainTarget.realmId;
    const path = `/v1/subjects/${subject.id}/threads?place=${realmId}&kind=discussion`;
    const listed = await world.call('GET', path, { headers: { 'accept-language': 'en;q=0.2, de-AT' } });
    expect(listed.response.status, listed.text).toBe(200);
    expect(listed.value?.context).toMatchObject({
      subject: { id: subject.id, label: { language: 'de', value: 'Nachtzug' } },
      place: { kind: 'realm', id: realmId, title: expect.stringContaining('public'), visibility: 'public' },
      kind: 'discussion',
    });
    const vary = listed.response.headers.get('vary')?.toLowerCase().split(/,\s*/);
    expect(vary).toContain('accept-language');
    expect(vary).toContain('authorization');
    const languages = ['de-AT'];
    const slow = await prepareSubjectThreadContext(deps, subject.id, realmId, 'discussion', context, languages);
    expect(slow.initial.subject.label).toEqual(listed.value?.context.subject.label);
    languages[0] = 'ko';
    await Bun.sleep(ACCESS_EVIDENCE_TTL_MS + 25);
    expect(await slow.finish()).toEqual(slow.initial);

    const selected = await prepareSubjectThreadContext(deps, subject.id, realmId, 'discussion', context, languages);
    const current = await world.call('GET', `/v1/realms/${realmId}`);
    await world.command(
      'PATCH',
      `/v1/realms/${realmId}`,
      { title: 'Changed current place' },
      { headers: { 'if-match': JSON.stringify(current.value?.realm.headRevisionId) }, expectedStatus: 200 },
    );
    await expect(selected.finish()).rejects.toMatchObject({ code: 'dependency_unavailable' });
    const retry = await world.call('GET', path, { headers: { 'accept-language': 'ko' } });
    expect(retry.response.status, retry.text).toBe(200);
    expect(retry.value?.context.subject).toMatchObject({
      id: subject.id,
      label: { language: 'ja', value: '夜行列車' },
    });
    expect(retry.value?.context.place.title).toBe('Changed current place');

    const protectedTarget = await world.createRealmTarget('Protected selected place', 'protected');
    const protectedPath = path.replace(realmId, protectedTarget.realmId);
    const denied = await world.call('GET', protectedPath);
    expect(denied.response.status, denied.text).toBe(404);
    expect(denied.value).not.toHaveProperty('threads');
    const owner = await world.call('GET', protectedPath, { bearer: world.author.bearer });
    expect(owner.response.status, owner.text).toBe(200);
    expect(owner.response.headers.get('cache-control')).toBe('private, no-store');
    expect(owner.value?.context.subject.label).toEqual(retry.value?.context.subject.label);
    expect(owner.value?.context.place).toMatchObject({
      kind: 'realm',
      id: protectedTarget.realmId,
      visibility: 'protected',
    });

    const beforeHide = await prepareSubjectThreadContext(deps, subject.id, realmId, 'review', context, []);
    expect(beforeHide.initial.subject.label).toEqual(retry.value?.context.subject.label);
    await pool.query(
      "UPDATE semantic.subject SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(subject.id), subject.id],
    );
    await expect(beforeHide.finish()).rejects.toMatchObject({ name: 'ContentNotFoundError' });
    const hidden = await world.call('GET', path);
    expect(hidden.response.status, hidden.text).toBe(404);
    expect(hidden.value).not.toHaveProperty('context');
  } finally {
    await world.system.close();
  }
});
