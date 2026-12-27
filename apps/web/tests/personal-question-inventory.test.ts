import { expect, test } from 'bun:test';
import type { PersonalAnswer, PersonalDefinition } from '@rezics/client';
import { createOwnVoteClient } from '../src/ratings/own-votes/transport';
import { resolveInventory, validSelection } from '../src/ratings/personal-questions/native';
import { subjectSummary } from './factories/subjects';

const accountId = '019a1b2c-3d4e-7042-8a00-5ab1ec700001';
const question: PersonalDefinition = {
  id: '019a1b2c-3d4e-7042-8a00-5ab1ec700002',
  label: 'Voice %',
  meaning: 'Can I recognize a speaker without a dialogue tag?',
  grain: 'work',
  scale: { min: 0, max: 10, displayStep: 1 },
  lifecycle: { state: 'retired', revision: 2 },
};
const subject = subjectSummary();
const destination: PersonalAnswer = {
  targetId: subject.id,
  subject,
  targetState: 'current',
  units: 8,
  revision: 4,
  at: '2026-10-01T12:00:00.000Z',
};
const original: PersonalAnswer = {
  ...destination,
  targetId: '019a1b2c-3d4e-7042-8a00-5ab1ec700003',
  targetState: 'merged',
  units: 0,
};

test('private names and continuations stay in POST bodies and a terminal never replaces an original key', async () => {
  const signal = new AbortController().signal;
  const requests: Request[] = [];
  const viewer = { accountId };
  const directory = { viewer, questions: [question], next: 'private-position' };
  const page = { viewer, question, answers: [destination, original], canClear: true, next: null };
  let response: unknown = directory;
  const client = createOwnVoteClient('https://kernel.test', 'Bearer fixture', (async (input, init) => {
    requests.push(new Request(input, init));
    return Response.json(response);
  }) as typeof fetch);
  const input = { state: 'retired' as const, prefix: 'Voice %', cursor: 'private-position' };
  expect(validSelection({ kind: 'directory', input })).toBe(true);
  expect(validSelection({ kind: 'directory', input: { ...input, prefix: 'a'.repeat(65) } })).toBe(false);
  expect(await resolveInventory(client, accountId, { kind: 'directory', input }, signal, 'en')).toEqual({
    kind: 'directory', page: directory,
  });
  response = page;
  const selection = { kind: 'answers' as const, input: { questionId: question.id } };
  const compare = () => resolveInventory(client, accountId, selection, signal, 'en');
  expect(await compare()).toEqual({ kind: 'answers', page });
  expect(requests.map(({ method, url }) => [method, url])).toEqual([
    ['POST', 'https://kernel.test/v1/me/rating-questions:directory'],
    ['POST', 'https://kernel.test/v1/me/rating-questions:answers'],
  ]);
  for (const request of requests) {
    expect(request.cache).toBe('no-store');
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    expect(JSON.stringify([...request.headers])).not.toContain(input.prefix);
  }
  expect(await requests[0]!.json()).toEqual(input);
  expect(await requests[1]!.json()).toEqual(selection.input);
  for (const change of [
    { viewer: { accountId: original.targetId } },
    { question: { ...question, id: original.targetId } },
    { answers: [destination, { ...original, targetId: destination.targetId }] },
    { answers: [{ ...original, targetState: 'current' }] },
    { answers: [{ ...original, units: null }] },
    { answers: [original, destination] },
  ]) {
    response = { ...page, ...change };
    expect(await compare()).toEqual({ kind: 'unavailable' });
  }
});
