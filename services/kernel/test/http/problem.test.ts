import { expect, test } from 'bun:test';
import { t } from 'elysia';
import { Value } from 'typebox/value';
import { CommandCommitUncertainError } from '../../src/command/command.ts';
import { PlatformClosedError } from '../../src/access/contract/errors.ts';
import { RealmLastOwnerError } from '../../src/access/realm-ownership.ts';
import { ResourceAccessWriteDeniedError } from '../../src/access/resource-denials.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { ProblemError, problemResponse, problemSchema } from '../../src/http/problem.ts';
import { AuthenticationError } from '../../src/access/contract/authentication.ts';
import { AuthenticationError as AccessAuthenticationError } from '../../src/access/check.ts';
import { AuthenticationError as RequestAuthenticationError } from '../../src/request/authentication-error.ts';
import { AuthenticationError as CompatibilityAuthenticationError } from '../../src/request/access.ts';

test('authentication compatibility entries share one constructor and preserve HTTP challenge mapping', async () => {
  for (const Constructor of [
    AuthenticationError,
    AccessAuthenticationError,
    RequestAuthenticationError,
    CompatibilityAuthenticationError,
  ]) {
    expect(Constructor).toBe(AuthenticationError);
    for (const [status, challenge, code] of [
      [400, 'Bearer error="invalid_request"', 'invalid_request'],
      [401, 'Bearer', 'authentication_required'],
      [401, 'Bearer error="invalid_token"', 'invalid_credentials'],
    ] as const) {
      const response = problemResponse(new Constructor(status, challenge), { method: 'GET', id: 'authentication' });
      expect(response.status).toBe(status);
      expect(response.headers.get('www-authenticate')).toBe(challenge);
      expect(await response.json()).toMatchObject({ code, status, request_id: 'authentication' });
    }
  }
});

test('platform closures use the mounted read effect and cannot borrow another 403 title or code', async () => {
  const schema = problemSchema('forbidden', 'platform_closed');
  for (const [method, readOnly, effect] of [
    ['GET', true, 'not_applicable'],
    ['POST', true, 'not_applicable'],
    ['POST', false, 'not_applied'],
  ] as const) {
    const response = problemResponse(new PlatformClosedError(), { method, readOnly, id: 'gate' });
    const problem = await response.json();
    expect(response.status).toBe(403);
    expect(problem).toMatchObject({ code: 'platform_closed', request_id: 'gate', effect_status: effect });
    expect(Value.Check(schema, problem)).toBe(true);
    expect(Value.Check(schema, { ...problem, code: 'forbidden' })).toBe(false);
    expect(Value.Check(schema, { ...problem, title: 'Forbidden' })).toBe(false);
  }
});

test('RealmLastOwnerError has an exact evidence-free nonretryable409 response and schema', async () => {
  const error = Object.assign(new RealmLastOwnerError(), {
    message: 'private holder evidence',
    owner: 'private account',
    code: 'forbidden',
  });
  const response = problemResponse(error, { method: 'POST', id: 'realm-leave' });
  const body = await response.json();
  expect(response.status).toBe(409);
  expect(response.headers.get('content-type')).toBe('application/problem+json');
  expect(response.headers.has('retry-after')).toBe(false);
  expect(body).toEqual({
    type: 'https://rezics.com/problems/realm_last_owner',
    title: 'Realm Ownership Transfer Required',
    status: 409,
    code: 'realm_last_owner',
    retryable: false,
    effect_status: 'not_applied',
    request_id: 'realm-leave',
  });
  const schema = problemSchema('realm_last_owner');
  expect(Value.Check(schema, body)).toBe(true);
  for (const field of ['detail', 'owner', 'role', 'account', 'member', 'grant', 'errors'])
    expect(Value.Check(schema, { ...body, [field]: 'private' })).toBe(false);
  expect(Value.Check(schema, { ...body, effect_status: 'not_applicable' })).toBe(false);
  expect(Value.Check(problemSchema('realm_last_owner', { owner: t.String() }), { ...body, owner: 'private' })).toBe(
    false,
  );
});

test('annotation correction limit keeps its published nonretryable conflict title', async () => {
  const response = problemResponse(new ProblemError('library_entry_annotation_correction_limit'), {
    method: 'PATCH',
    id: 'entry-annotation',
  });
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    title: 'Library Entry Annotation Correction Limit Reached',
    code: 'library_entry_annotation_correction_limit',
    retryable: false,
  });
});

test('last-owner mapping cannot acquire evidence or a read effect status from problem options', async () => {
  const response = problemResponse(
    new ProblemError('realm_last_owner', {
      detail: 'private',
      extensions: { owner: 'private' },
      effectStatus: 'not_applicable',
      errors: [{ pointer: '/owner', code: 'required' }],
    }),
    { method: 'GET', id: 'fixed' },
  );
  expect(await response.json()).toEqual({
    type: 'https://rezics.com/problems/realm_last_owner',
    title: 'Realm Ownership Transfer Required',
    status: 409,
    code: 'realm_last_owner',
    retryable: false,
    effect_status: 'not_applied',
    request_id: 'fixed',
  });
});

test('generic errors and unavailability never acquire the last-owner discriminator from a name or code', async () => {
  for (const error of [
    new ResourceAccessWriteDeniedError(),
    Object.assign(new Error('private'), { name: 'RealmLastOwnerError', code: 'realm_last_owner' }),
    new AccessUnavailableError('overloaded'),
  ]) {
    const response = problemResponse(error, { method: 'POST', id: 'generic' });
    const body = await response.json();
    expect(body.code).toBe(error instanceof AccessUnavailableError ? 'overloaded' : 'internal_error');
    expect(body.effect_status).toBe('not_applied');
    expect(body).not.toHaveProperty('detail');
  }
});

test('only an unconfirmed native COMMIT can publish an unknown ordinary command effect', async () => {
  const reported = { name: 'CommandCommitUncertainError', effect_status: 'unknown' };
  for (const error of [
    reported,
    Object.assign(new Error('Remote failure'), reported),
    new CommandCommitUncertainError(0, new Error('Unverified worker report')),
    Object.assign(new ProblemError('internal_error', { extensions: { effect_status: 'unknown' } }), {
      effectStatus: 'unknown',
    }),
  ]) {
    const response = problemResponse(error, { method: 'POST', id: 'unconfirmed-commit' });
    const body = await response.json();
    expect(response.status).toBe(500);
    expect(body.effect_status).toBe('not_applied');
    expect(Value.Check(problemSchema('internal_error'), { ...body, effect_status: 'unknown' })).toBe(true);
  }
  const denied = await problemResponse(new ProblemError('forbidden'), { method: 'POST', id: 'denied' }).json();
  expect(Value.Check(problemSchema('forbidden'), { ...denied, effect_status: 'unknown' })).toBe(false);
});
