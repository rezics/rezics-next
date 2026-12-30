import { expect, test } from 'bun:test';
import {
  literalSubjectPlan,
  readSubjectOrder,
  readSubjectPlan,
  subjectPlanTask,
  subjectPrompt,
  subjectRankTask,
} from '../src/subject-choice.ts';

test('literal scene clauses preserve language and separate explicit demands from preferences', () => {
  const plan = literalSubjectPlan('黄昏，教堂，温暖，无人声，可循环');
  expect(plan.terms).toEqual(['黄昏', '教堂', '温暖']);
  expect(plan.required).toEqual(['instrumental']);
  expect(plan.preferred).toEqual(['dusk', 'church', 'warm']);
  expect(plan.loop).toBe(true);
  const scene = literalSubjectPlan('黄昏的教堂，隐约的不安，没有人声，可循环');
  expect(scene.terms).toEqual(expect.arrayContaining(['黄昏的教堂', '黄昏', '教堂', '不安']));
  expect(scene.preferred).toEqual(expect.arrayContaining(['dusk', 'church', 'uneasy']));
  expect(scene.required).toEqual(['instrumental']);
  expect(literalSubjectPlan('75–80 BPM, CC0-1.0, sin voces')).toMatchObject({
    minBpm: 75,
    maxBpm: 80,
    license: 'CC0-1.0',
    required: ['instrumental'],
  });
  expect(literalSubjectPlan('loopable, no loop').unresolved).toEqual(['no loop']);
  expect(literalSubjectPlan('Not a church, hardly peaceful').preferred).toEqual([]);
  expect(literalSubjectPlan('No drums, quiet')).toMatchObject({ terms: ['quiet'], unresolved: ['No drums'] });
  expect(literalSubjectPlan('ボーカルなし、ピアノ').preferred).toEqual(['piano']);
});

test('a plan reply rejects stale tickets, unknown codes and conflicting requirements', () => {
  const task = subjectPlanTask('No vocals, 75–80 BPM', '0ac312ed');
  const plan = { ...literalSubjectPlan('no vocals'), minBpm: 75, maxBpm: 80 };
  const reply = (patch: object, ticket = task.ticket) =>
    readSubjectPlan(task, JSON.stringify({ ticket, plan: { ...plan, ...patch } }));
  expect(reply({})).toEqual(plan);
  expect(reply({}, 'stale')).toBeUndefined();
  for (const patch of [
    { minBpm: 90 },
    { license: 'free' },
    { required: ['unknown'] },
    { required: ['instrumental', 'wordless'] },
    { preferred: ['instrumental'] },
    { filter: {} },
    { terms: ['a\u202eb'] },
  ])
    expect(reply(patch)).toBeUndefined();
});

test('ranking projects only displayed text and accepts one complete order for this window', () => {
  const rows = [
    { title: 'One', excerpt: 'Calm', subjectId: 'hidden' },
    { title: 'Two', excerpt: 'Rain', token: 'private' },
  ];
  const ticket = '8cfee031';
  const task = subjectRankTask('rain', ticket, rows);
  expect(subjectPrompt(task)).not.toMatch(/hidden|private/);
  expect(readSubjectOrder(task, JSON.stringify({ ticket, order: [2, 1] }))).toEqual([1, 0]);
  for (const order of [[2], [2, 2], [0, 1], [1, 3]])
    expect(readSubjectOrder(task, JSON.stringify({ ticket, order }))).toBeUndefined();
  expect(readSubjectOrder(task, JSON.stringify({ ticket: 'other', order: [1, 2] }))).toBeUndefined();
});
