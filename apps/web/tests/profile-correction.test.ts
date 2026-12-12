import { expect, test } from 'bun:test';
import { candidateContext } from '../src/features/catalogue/candidate-context';
import { profileAdvice } from '../src/features/catalogue/profile-correction';
import type { CandidateViewerActions } from '../src/subject/candidate-contract';

const reader = '00000000-0000-4000-8000-00000000000a';
const id = '00000000-0000-4000-8000-00000000000b';
const subject = { id, context: candidateContext };
const actions: CandidateViewerActions = {
  subject: { state: 'available', actions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }] },
  context: { state: 'available', actions: [] },
};

test('only the live reader of the exact Global profile requests advice, preserving an explicit denial', async () => {
  const calls: unknown[] = [];
  const load = async (request: unknown) => {
    calls.push(request);
    return actions;
  };
  const work = { reader, live: () => true };
  for (const state of ['unknown', 'signed-out', 'unavailable'])
    expect(await profileAdvice(work, state, id, subject, load)).toEqual({});
  expect(await profileAdvice(work, 'signed-in', undefined, undefined, load)).toEqual({});
  expect(await profileAdvice(work, 'signed-in', id, { ...subject, id: reader }, load)).toEqual({});
  expect(await profileAdvice(work, 'signed-in', id, { ...subject, context: reader }, load)).toEqual({});
  expect(await profileAdvice({ reader, live: () => false }, 'signed-in', id, subject, load)).toEqual({});
  expect(calls).toEqual([]);
  expect(await profileAdvice(work, 'signed-in', id, subject, load)).toEqual({ actions });
  expect(calls).toEqual([{ id, expectedReader: reader }]);
});

test('missing and retired advice leave the public profile readable without enabling a command', async () => {
  let current = true;
  const work = { reader, live: () => current };
  expect(
    await profileAdvice(work, 'signed-in', id, subject, async () => {
      throw new Error('offline');
    }),
  ).toEqual({});
  expect(
    await profileAdvice(work, 'signed-in', id, subject, async () => {
      current = false;
      return actions;
    }),
  ).toEqual({});
});
