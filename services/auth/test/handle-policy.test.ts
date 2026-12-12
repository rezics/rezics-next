import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { isClaimHandle } from '../../kernel/src/access/handle-policy.ts';
import { createAccountWorkflows, type AccountWorkflowOptions } from '../src/workflows.ts';

test('signup admits only Access claim handles to Turnstile and stages nothing on refusal', async () => {
  let verificationAttempts = 0;
  let effects = 0;
  const database = new Pool({ connectionString: 'postgres://localhost/auth' });
  database.query = (() => {
    effects++;
    throw new Error('Unexpected staging call');
  }) as typeof database.query;
  const workflows = createAccountWorkflows({
    database,
    systemDatabaseUrl: 'postgres://localhost/auth_system',
    stagingKey: new Uint8Array(32).fill(7),
    auth: {
      verifier: { issuer: 'https://auth.test' },
      registrationPasswordLimits: async () => ({ minLength: 8, maxLength: 128 }),
    } as AccountWorkflowOptions['auth'],
    access: new Proxy(
      {},
      {
        get() {
          effects++;
          throw new Error('Unexpected Access call');
        },
      },
    ) as AccountWorkflowOptions['access'],
    turnstile: {
      secret: 'test',
      fetch: (async () => {
        verificationAttempts++;
        return Response.json({ success: false });
      }) as unknown as typeof fetch,
    },
  });
  try {
    const invalid = [
      'a',
      'ab',
      'abc_',
      'abc-',
      '_abc',
      '-abc',
      ' abc',
      'abc ',
      'abc\n',
      'a b',
      'a'.repeat(65),
      'éaa',
    ];
    const valid = ['ABC', 'f-0', 'a_B', 'a'.repeat(64)];
    for (const handle of [...invalid, ...valid]) {
      const allowed = valid.includes(handle);
      expect(isClaimHandle(handle), handle).toBe(allowed);
      const before = verificationAttempts;
      const response = await workflows.handler(
        new Request('https://auth.test/signup', {
          method: 'POST',
          headers: { origin: 'https://auth.test', 'content-type': 'application/json' },
          body: JSON.stringify({
            key: 'signup',
            handle,
            email: 'test@example.test',
            password: 'test-password',
            turnstile_token: 'token',
          }),
        }),
      );
      expect(verificationAttempts - before, handle).toBe(allowed ? 1 : 0);
      expect(response.status, handle).toBe(400);
      expect(await response.json()).toEqual({ error: 'registration_denied' });
    }
    expect(effects).toBe(0);
  } finally {
    await database.end();
  }
});
