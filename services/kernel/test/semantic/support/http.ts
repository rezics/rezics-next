import { randomUUID } from 'node:crypto';
import type { Kernel } from '../../../src/http/kernel.ts';
import { SESSION_HEADER } from '../../../src/http/headers.ts';
import type { RealAccessFixture } from '../real-access.ts';

export const key = () => `"${randomUUID()}"`;

type RequestOptions = {
  token?: string | null;
  key?: string;
  body?: unknown;
  kernel?: Kernel;
};

export function semanticRequests<Persona extends string>(
  kernel: Kernel,
  accounts: Record<Persona, string>,
  access: RealAccessFixture<Persona>,
  sessions?: Record<string, string>,
) {
  return async (method: string, path: string, options: RequestOptions = {}) => {
    const { token, body } = options;
    const headers: Record<string, string> = {};
    if (token) {
      const credential = Object.hasOwn(accounts, token) ? access.bearer(token as Persona) : token;
      headers.authorization = `Bearer ${credential}`;
      const session = sessions?.[token];
      if (session) headers[SESSION_HEADER] = session;
    }
    if (options.key !== undefined) headers['idempotency-key'] = options.key;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await (options.kernel ?? kernel).handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    if (sessions && token) {
      const session = response.headers.get(SESSION_HEADER);
      if (session) sessions[token] = session;
    }
    return { response, body: (await response.json()) as Record<string, any> };
  };
}

export function editorRequests(kernel: Kernel, accounts: { editor: string }, access: RealAccessFixture<'editor'>) {
  const request = semanticRequests(kernel, accounts, access);
  return async (method: string, path: string, body?: unknown) => {
    const result = await request(method, path, {
      token: 'editor',
      ...(body === undefined ? {} : { key: key(), body }),
    });
    if (result.response.status !== 200 && result.response.status !== 201)
      throw new Error(`${method} ${path}: ${result.response.status} ${JSON.stringify(result.body)}`);
    return result.body;
  };
}
