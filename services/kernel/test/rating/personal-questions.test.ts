import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Account, Method } from '../../../../specs/community-driver.ts';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { resolveRatingQuestionSelection } from '../../src/content/review-context-eligibility.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
} from '../community/community-driver.ts';

test('a personal criterion keeps its meaning and independent, uncounted answers across books and exact retries', async () => {
  const driver = await createCommunityDriver();
  try {
    const { member, outsider, subject, subjectOwner } = await driver.provision();
    const { system } = communityFixtureRuntime();
    const pool = system.database.pool;
    const call = (method: Method, path: string, actor: Account | null, body?: unknown, key = randomUUID()) =>
      driver.request({ method, path, actor, body, key: JSON.stringify(key) });
    const json = async (response: Response, status = 200) => {
      if (response.status !== status) throw new Error(`${response.status}: ${await response.text()}`);
      return response.json();
    };
    const path = '/v1/me/rating-questions';
    const list = `${path}?targetId=${subject.id}`;
    const definition = { label: 'Characterization', meaning: 'Do the characters change for believable reasons?' };
    const createKey = randomUUID();
    expect((await call('GET', list, null)).status).toBe(401);
    const { id } = await json(await call('POST', path, member, definition, createKey), 201);
    expect(await json(await call('POST', path, member, definition, createKey), 201)).toEqual({ id });
    expect((await call('POST', path, member, { ...definition, meaning: 'Voice' }, createKey)).status).toBe(422);
    const point = `${list}&questionId=${id}`;
    const answer = `${path}/${id}/answers/${subject.id}`;
    const shared = `/v1/subjects/${subject.id}/ratings`;
    const overall = `${shared}/${STANDARD_QUESTION_ID}/vote`;
    const standard = await json(await call('PUT', overall, member, { units: 17 }));
    const read = async () => {
      const response = await call('GET', point, member);
      expect(response.headers.get('cache-control')).toContain('no-store');
      const page = await json(response);
      expect(page.questions).toMatchObject([
        { id, ...definition, grain: 'work', targetChanged: false, scale: { min: 0, max: 10, displayStep: 1 } },
      ]);
      return page.questions[0].answer;
    };
    expect(await read()).toBeNull();
    const zero = { units: 0, expectedLifecycleRevision: 1, expectedRevision: null };
    expect((await call('PUT', answer, outsider, zero)).status).toBe(404);
    expect((await call('PUT', `${path}/${STANDARD_QUESTION_ID}/answers/${subject.id}`, member, zero)).status).toBe(404);
    const key = randomUUID();
    expect(await json(await call('PUT', answer, member, zero, key))).toEqual({ revision: 1 });
    expect(await read()).toEqual({ units: 0, revision: 1 });
    expect((await call('PUT', answer, member, zero)).status).toBe(409);
    expect((await call('PUT', answer, member, { ...zero, units: 8 }, key)).status).toBe(422);
    expect((await call('GET', point, outsider)).status).toBe(404);
    expect((await json(await call('GET', list, outsider))).questions).toEqual([]);
    for (const viewer of [null, member, outsider]) {
      expect((await call('GET', `/v1/rating-questions/${id}`, viewer)).status).toBe(404);
      expect((await call('GET', `${shared}?question=${id}&population=${GLOBAL_CONTEXT.id}`, viewer)).status).toBe(404);
      expect(JSON.stringify(await json(await call('GET', '/v1/rating-questions', viewer)))).not.toContain(id);
    }
    expect((await call('PUT', `${shared}/${id}/vote`, member, { units: 10, audience: 'public' })).status).toBe(404);
    expect((await call('GET', `${shared}/${id}/vote`, member)).status).toBe(404);
    expect(JSON.stringify(await json(await call('GET', '/v1/me/rating-votes', member)))).not.toContain(id);
    const actor = await system.access.authenticate(member.bearer, { pool, deadline: Date.now() + 30_000 });
    await expect(
      resolveRatingQuestionSelection(
        { clock: () => new Date(), pool, access: system.access, tokens: system.tokenKeys },
        id,
        { actor, deadline: Date.now() + 30_000 },
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    const createSubject = async (type: string) =>
      (
        await json(
          await call('POST', '/v1/subjects', subjectOwner, { type, labels: { en: 'Another book or release' } }),
          201,
        )
      ).subject.id;
    const second = await createSubject('schema:Book');
    for (const type of ['bf:Instance', 'schema:BookSeries', 'schema:ComicSeries', 'schema:PublicationVolume']) {
      const target = await createSubject(type);
      const directory = `${path}?targetId=${target}`;
      expect((await call('GET', directory, member)).status).toBe(404);
      expect((await call('GET', `${directory}&questionId=${id}`, member)).status).toBe(404);
      expect((await call('PUT', `${path}/${id}/answers/${target}`, member, zero)).status).toBe(400);
    }
    expect(
      (await json(await call('GET', `${path}?targetId=${second}&questionId=${id}`, member))).questions,
    ).toMatchObject([{ ...definition, answer: null }]);
    expect(
      await json(await call('PUT', answer, member, { units: 8, expectedLifecycleRevision: 1, expectedRevision: 1 })),
    ).toEqual({ revision: 2 });
    expect(
      (await call('PUT', answer, member, { units: null, expectedLifecycleRevision: 1, expectedRevision: 1 })).status,
    ).toBe(409);
    const clearKey = randomUUID();
    const clear = () =>
      call('PUT', answer, member, { units: null, expectedLifecycleRevision: 1, expectedRevision: 2 }, clearKey);
    expect(await json(await clear())).toEqual({ revision: 3 });
    expect(await read()).toEqual({ units: null, revision: 3 });
    // A second command cannot consume the tombstone revision needed to answer again.
    expect(
      (await call('PUT', answer, member, { units: null, expectedLifecycleRevision: 1, expectedRevision: 3 })).status,
    ).toBe(409);
    expect(
      await json(await call('PUT', answer, member, { units: 5, expectedLifecycleRevision: 1, expectedRevision: 3 })),
    ).toEqual({ revision: 4 });
    expect(await json(await clear())).toEqual({ revision: 3 });
    expect(await json(await call('PUT', answer, member, zero, key))).toEqual({ revision: 1 });
    expect(await read()).toEqual({ units: 5, revision: 4 });
    expect(await json(await call('GET', overall, member))).toEqual(standard);
    await driver.settle();
    expect(
      (await pool.query('SELECT counted_target, audience FROM rating.vote WHERE question_id=$1', [id])).rows,
    ).toEqual([{ counted_target: null, audience: 'private' }]);
    expect((await pool.query('SELECT 1 FROM rating.population_vote WHERE question_id=$1', [id])).rows).toHaveLength(0);
    const events = (
      await pool.query(
        `SELECT data FROM core.outbox WHERE type='com.rezics.rating.personal.changed.v1' AND subject=$1`,
        [member.id],
      )
    ).rows;
    expect(events).toEqual(Array.from({ length: 5 }, () => ({ data: { voterId: member.id } })));
    // A sparse page must advance by definition even when none of the questions have scores on this book.
    await pool.query(
      `INSERT INTO rating.question(id,owner_id,personal,personal_state,personal_lifecycle_revision,revision,meaning,label,grain,minimum_units,maximum_units,step_units)
      SELECT id,$1,true,'active',1,1,'Distinct criterion','Characterization','work',0,10,1 FROM unnest($2::uuid[]) AS t(id)`,
      [member.id, Array.from({ length: 20 }, () => newId(routeOf(member.id)!))],
    );
    const prefix = `${path}?targetId=${second}`;
    const page = await json(await call('GET', prefix, member));
    expect(page.questions).toHaveLength(20);
    const suffix = `&cursor=${encodeURIComponent(page.next)}`;
    expect((await call('GET', prefix + suffix, outsider)).status).toBe(400);
    expect((await call('GET', prefix + '&state=retired' + suffix, member)).status).toBe(400);
    expect((await call('GET', list + suffix, member)).status).toBe(400);
    const last = await json(await call('GET', prefix + suffix, member));
    expect(last.next).toBeNull();
    expect(new Set([...page.questions, ...last.questions].map((q) => q.id)).size).toBe(21);

    // A fresh visit can recover a question by name without carrying any book identity.
    const directory = path + ':directory';
    const find = { state: 'active', prefix: 'ｃhar' };
    const search = await call('POST', directory, member, find);
    expect(search.headers.get('cache-control')).toContain('no-store');
    const names = await json(search);
    expect(names.questions).toHaveLength(20);
    expect(names.questions[0]).not.toHaveProperty('answer');
    expect(names.next).toBeString();
    const resume = { ...find, cursor: names.next };
    const tail = await json(await call('POST', directory, member, resume));
    expect(new Set([...names.questions, ...tail.questions].map((q) => q.id)).size).toBe(21);
    expect(tail.next).toBeNull();
    expect((await call('POST', directory, outsider, resume)).status).toBe(400);
    for (const change of [{ prefix: 'char' }, { state: 'retired' }, { ownerId: outsider.id }])
      expect((await call('POST', directory, member, { ...resume, ...change })).status).toBe(400);
    expect((await json(await call('POST', directory, member, { ...find, prefix: 'Ch%' }))).questions).toEqual([]);
    expect((await json(await call('POST', directory, outsider, find))).questions).toEqual([]);
    const compare = path + ':answers';
    expect((await call('POST', compare, outsider, { questionId: id })).status).toBe(404);
    expect((await call('POST', compare, member, { questionId: STANDARD_QUESTION_ID })).status).toBe(404);
    expect((await call('POST', compare, member, { questionId: id, cursor: names.next })).status).toBe(400);

    // A type correction between visits leaves only the exact saved slot available to its owner.
    const slot = `${path}/${id}/answers/${second}`;
    const exact = `${prefix}&questionId=${id}`;
    expect(await json(await call('PUT', slot, member, zero))).toEqual({ revision: 1 });
    await system.database.admin.query(
      `UPDATE semantic.subject SET type='schema:BookSeries', security_revision=security_revision+1
       WHERE route=$1 AND subject_id=$2`,
      [routeOf(second), second],
    );
    expect((await call('GET', prefix + suffix, member)).status).toBe(404);
    expect((await call('GET', prefix + '&state=retired', member)).status).toBe(404);
    expect((await call('GET', exact, outsider)).status).toBe(404);
    expect((await json(await call('GET', exact, member))).questions).toMatchObject([
      { id, targetChanged: true, answer: { units: 0, revision: 1 } },
    ]);
    const across = await json(await call('POST', compare, member, { questionId: id }));
    expect(across).toMatchObject({
      question: { id, ...definition },
      canClear: true,
      answers: [
        { targetId: subject.id, units: 5, targetState: 'current' },
        { targetId: second, units: 0, targetState: 'retyped', revision: 1 },
      ],
      next: null,
    });
    const current = { expectedLifecycleRevision: 1, expectedRevision: 1 };
    expect((await call('PUT', slot, member, { ...current, units: 6 })).status).toBe(400);
    expect((await call('PUT', slot, outsider, { ...current, units: null })).status).toBe(404);
    expect(await json(await call('PUT', slot, member, { ...current, units: null }))).toEqual({ revision: 2 });
    expect((await json(await call('GET', exact, member))).questions).toMatchObject([
      { id, targetChanged: true, answer: { units: null, revision: 2 } },
    ]);
    expect(await read()).toEqual({ units: 5, revision: 4 });
  } finally {
    await driver.close();
    await closeCommunityDrivers();
  }
}, 600_000);

test('retiring one of two similarly named personal questions preserves answers across books and fences stale editors', async () => {
  const driver = await createCommunityDriver();
  try {
    const { member, outsider, subject, subjectOwner } = await driver.provision();
    const { system } = communityFixtureRuntime();
    const pool = system.database.pool;
    const path = '/v1/me/rating-questions';
    const call = (method: Method, url: string, body?: unknown, key = randomUUID(), actor: Account = member) =>
      driver.request({ method, path: url, actor, body, key: JSON.stringify(key) });
    const json = async (response: Response, status = 200) => {
      if (response.status !== status) throw new Error(`${response.status}: ${await response.text()}`);
      return response.json();
    };
    const other = (
      await json(
        await call(
          'POST',
          '/v1/subjects',
          { type: 'schema:Book', labels: { en: 'A second book' } },
          randomUUID(),
          subjectOwner,
        ),
        201,
      )
    ).subject.id;
    const wording = { label: 'Characterization', meaning: 'Can I understand their choies?' };
    const { id } = await json(await call('POST', path, wording), 201);
    const corrected = await json(
      await call('POST', path, { ...wording, meaning: 'Can I understand their choices?' }),
      201,
    );
    const slot = (target: string) => `${path}/${id}/answers/${target}`;
    const list = (target: string) => `${path}?targetId=${target}`;
    const read = async (target: string) =>
      (await json(await call('GET', `${list(target)}&questionId=${id}`))).questions[0];
    const transition = `${path}/${id}/lifecycle`;
    const retire = { state: 'retired', expectedLifecycleRevision: 1 };
    const restore = { state: 'active', expectedLifecycleRevision: 2 };
    const key = randomUUID();
    const first = { units: 8, expectedLifecycleRevision: 1, expectedRevision: null };
    const firstKey = randomUUID();
    const answer = await json(await call('PUT', slot(subject.id), first, firstKey));
    await json(await call('PUT', slot(other), { ...first, units: 0 }));
    expect((await call('PUT', transition, retire, randomUUID(), outsider)).status).toBe(404);
    expect((await call('PUT', `${path}/${STANDARD_QUESTION_ID}/lifecycle`, retire)).status).toBe(404);
    expect((await call('POST', `/v1/rating-questions/${id}:retire`, { expectedLifecycleRevision: 1 })).status).toBe(
      404,
    );
    const retired = await json(await call('PUT', transition, retire, key));
    expect(retired).toEqual({ questionId: id, lifecycle: { state: 'retired', revision: 2 } });
    expect(await json(await call('PUT', transition, retire, key))).toEqual(retired);
    expect((await call('PUT', transition, retire)).status).toBe(409);
    expect((await call('PUT', transition, restore, key)).status).toBe(422);
    expect(await json(await call('PUT', slot(subject.id), first, firstKey))).toEqual(answer);
    for (const [target, units] of [
      [subject.id, 8],
      [other, 0],
    ] as const) {
      const active = await json(await call('GET', list(target)));
      expect(active.questions.map((q: { id: string }) => q.id)).toEqual([corrected.id]);
      const original = await read(target);
      expect(original).toMatchObject({ ...wording, id, lifecycle: retired.lifecycle, answer: { units, revision: 1 } });
      expect((await json(await call('GET', list(target) + '&state=retired'))).questions).toEqual([original]);
    }
    const edit = { units: 7, expectedRevision: 1, expectedLifecycleRevision: 1 };
    expect((await call('PUT', slot(subject.id), { ...edit, expectedLifecycleRevision: 2 })).status).toBe(409);
    expect((await call('PUT', slot(other), { ...edit, units: null })).status).toBe(409);
    expect(await json(await call('PUT', slot(other), { ...edit, units: null, expectedLifecycleRevision: 2 }))).toEqual({
      revision: 2,
    });
    // A later writer cannot convert a personal answer to an aggregate vote or reassign the original Subject.
    await expect(
      pool.query('UPDATE rating.vote SET personal=false,question_id=$2,counted_target=target_id WHERE question_id=$1', [
        id,
        STANDARD_QUESTION_ID,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('UPDATE rating.vote SET target_id=$2 WHERE question_id=$1', [id, newId(1)]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(pool.query('UPDATE rating.vote SET units=7 WHERE question_id=$1', [id])).rejects.toMatchObject({
      code: '23514',
    });
    await expect(pool.query("UPDATE rating.question SET meaning='Substituted' WHERE id=$1", [id])).rejects.toThrow(
      'Authored question definitions are immutable',
    );
    const retiredList = list(subject.id) + '&state=retired';
    await pool.query(
      `INSERT INTO rating.question(id,owner_id,personal,personal_state,personal_lifecycle_revision,revision,meaning,label,grain,minimum_units,maximum_units,step_units)
       SELECT id,$1,true,'retired',2,1,'Distinct criterion','Characterization','work',0,10,1 FROM unnest($2::uuid[]) AS t(id)`,
      [member.id, Array.from({ length: 20 }, () => newId(routeOf(member.id)!))],
    );
    const page = await json(await call('GET', retiredList));
    expect(page.questions).toHaveLength(20);
    const suffix = '&cursor=' + encodeURIComponent(page.next);
    expect((await call('GET', list(subject.id) + suffix)).status).toBe(400);
    const last = await json(await call('GET', retiredList + suffix));
    expect(last.questions).toHaveLength(1);
    expect(last.next).toBeNull();
    expect(await json(await call('PUT', transition, restore))).toEqual({
      questionId: id,
      lifecycle: { state: 'active', revision: 3 },
    });
    // An exact old acknowledgement cannot toggle state again. An earlier draft is still stale after restore.
    expect(await json(await call('PUT', transition, retire, key))).toEqual(retired);
    expect((await call('PUT', slot(subject.id), edit)).status).toBe(409);
    expect(await read(subject.id)).toMatchObject({
      ...wording,
      lifecycle: { state: 'active', revision: 3 },
      answer: { units: 8, revision: 1 },
    });
    expect((await read(other)).answer).toEqual({ units: null, revision: 2 });
    expect(await json(await call('PUT', slot(subject.id), { ...edit, expectedLifecycleRevision: 3 }))).toEqual({
      revision: 2,
    });
    expect((await pool.query('SELECT 1 FROM rating.question_lifecycle WHERE question_id=$1', [id])).rows).toEqual([]);
    expect((await pool.query('SELECT 1 FROM rating.population_vote WHERE question_id=$1', [id])).rows).toEqual([]);
  } finally {
    await driver.close();
    await closeCommunityDrivers();
  }
}, 600_000);
