import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { expect, test } from 'bun:test';
import { classifiedOpeningFailure } from '../src/threads/opening-classification';

function response(
  code: 'conflict' | 'not_found' | 'forbidden' | 'idempotency_conflict' | 'thread_locked' | 'precondition_failed',
  effect_status = 'not_applied',
) {
  const { status } = PROBLEMS[code];
  const value = {
    ...PROBLEMS[code],
    type: PROBLEM_TYPE_BASE + code,
    code,
    effect_status,
    request_id: 'classification',
  };
  return {
    status,
    error: { status, value },
    response: Response.json(value, { status, headers: { 'content-type': 'application/problem+json' } }),
  };
}

test('only definitive native refusals suggest checking the form and an unproven effect keeps the command', () => {
  for (const code of ['not_found', 'forbidden', 'conflict'] as const) {
    expect(classifiedOpeningFailure(response(code))).toMatchObject({ recheckClassification: true });
    for (const effect of ['not_applicable', 'applied', 'unknown'])
      expect(classifiedOpeningFailure(response(code, effect))).toEqual({ ok: false, reason: 'unavailable' });
  }
  expect(classifiedOpeningFailure(response('idempotency_conflict'))).toEqual({
    ok: false,
    reason: 'conflict',
    idempotencyConflict: true,
  });
  expect(classifiedOpeningFailure(response('thread_locked'))).toBeUndefined();
  expect(classifiedOpeningFailure(response('precondition_failed'))).toBeUndefined();
  expect(classifiedOpeningFailure({ ...response('conflict'), status: 404 })).toEqual({
    ok: false,
    reason: 'unavailable',
  });
});
