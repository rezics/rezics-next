import { expect } from 'bun:test';
import type { AuthService } from '@rezics/auth';
import { PLATFORM_RESOURCE } from '../../../src/access/bootstrap-governance.ts';
import type { createKernel } from '../../../src/http/kernel.ts';
import { IDEMPOTENCY_HEADER } from '../../../src/http/request.ts';

type Call = { bearer?: string | undefined; body?: unknown; key?: string; headers?: Record<string, string> };

export function realmRequests(kernel: () => ReturnType<typeof createKernel>, nonJson?: 'body' | 'raw') {
  return async function call(method: string, path: string, options: Call = {}) {
    const headers = new Headers(options.headers);
    if (options.bearer) headers.set('authorization', `Bearer ${options.bearer}`);
    if (options.body !== undefined) headers.set('content-type', 'application/json');
    if (options.key !== undefined) headers.set(IDEMPOTENCY_HEADER, JSON.stringify(options.key));
    const response = await kernel().handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      }),
    );
    const text = await response.text();
    let value: Record<string, unknown> = {};
    try {
      value = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch (error) {
      if (!nonJson) throw error;
      value = { [nonJson]: text };
    }
    return { response, value };
  };
}

export function realmTokens(service: () => AuthService, issuer: string, clientId: string, password: string) {
  return async function issue(email: string, scope: string[]) {
    const signed = await service().handler(
      new Request(`${issuer}/signin`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, client_id: clientId, scope }),
      }),
    );
    expect(signed.status).toBe(200);
    const cookie = signed.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const response = await service().handler(
      new Request(`${issuer}/token`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', cookie },
        body: '{}',
      }),
    );
    expect(response.status).toBe(200);
    return ((await response.json()) as { access_token: string }).access_token;
  };
}

export async function grantPlatform(
  call: ReturnType<typeof realmRequests>,
  bearer: string,
  accountId: string,
  actions: string[],
) {
  const body = {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account' as const, id: accountId },
    actions,
    valid: '(,)',
  };
  const result = await call('POST', '/v1/grants', {
    bearer,
    key: crypto.randomUUID(),
    body,
  });
  expect(result.response.status).toBe(201);
  expect(result.value).toEqual({ grant: body });
}
