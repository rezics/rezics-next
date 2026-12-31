import {
  parseMainAuthClosure,
  parseMainAuthClosureRequest,
  type MainAuthClosureReader,
} from '../access/main-auth-closure-contract.ts';
import { parseMainErasureEvidence, type MainErasureSender } from '../access/main-erasure-contract.ts';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseBoundedBody } from '../http/body.ts';
import { ProblemError } from '../http/problem-error.ts';
import { httpRequestDeadline } from '../request/deadline.ts';
import { remaining, within } from '../access/deadline.ts';
import { AccessUnavailableError } from '../access/contract/errors.ts';
import { ConfigError } from '../database/config-error.ts';
import {
  fields,
  isMainIdentity,
  isMainInstallation,
  isMainProposal,
  isMainTicket,
  type MainAuthority,
  type MainConnection,
  type MainDecision,
} from '../command/main-protocol.ts';
import {
  parseMainLifecyclePage,
  parseMainLifecycleRequest,
  type MainLifecycleReader,
} from '../access/main-lifecycle-contract.ts';

const path = '/internal/main/authority/v2';
const headers = { 'cache-control': 'private, no-store' };
const empty = (status: number) => new Response(null, { status, headers });
export const MAIN_REQUEST_BYTES = 512 * 1024;
const replyBytes = 32768;
const concurrency = 8;
const timeout = 2000;

export type MainService = MainAuthority & {
  probe(deadline: number): Promise<string>;
  lifecycle: MainLifecycleReader;
  erasure: MainErasureSender;
  authClosure: MainAuthClosureReader;
};

export function validMainSecret(value: string | undefined): value is string {
  return !!value && value.length === 43 && Buffer.from(value, 'base64url').toString('base64url') === value;
}

export function mainAuthorityHandler(secret: string | undefined, service: MainService | undefined) {
  const expected = validMainSecret(secret) ? Buffer.from('Bearer ' + secret) : null;
  let active = 0;
  return async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname !== path || request.method !== 'POST') return empty(404);
    if (url.search) return empty(400);
    if (!expected || !service || active >= concurrency) return empty(503);
    const supplied = Buffer.from(request.headers.get('authorization') ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return empty(401);
    if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json')
      return empty(415);
    const deadline = httpRequestDeadline(request, timeout);
    active++;
    try {
      const body = await within(deadline, () => parseBoundedBody(request, MAIN_REQUEST_BYTES, 'json'));
      if (
        !fields(body, ['nonce', 'method', 'input']) ||
        typeof body.nonce !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(body.nonce)
      )
        return empty(400);
      const { nonce, method, input } = body;
      const reply = (result: unknown) => Response.json({ nonce, result }, { headers });
      switch (method) {
        case 'probe':
          return input === null ? reply(await service.probe(deadline)) : empty(400);
        case 'current':
          if (
            !fields(input, ['identity', 'progress']) ||
            !isMainIdentity(input.identity) ||
            typeof input.progress !== 'boolean'
          )
            return empty(400);
          return reply(await service.current(input.identity, input.progress, deadline));
        case 'decide':
          if (!isMainProposal(input)) return empty(400);
          return reply(await service.decide(input, deadline));
        case 'resolve':
          if (!isMainTicket(input)) return empty(400);
          return reply(await service.resolve(input, deadline));
        case 'delivered':
          if (!isMainTicket(input)) return empty(400);
          await service.delivered(input, deadline);
          return reply(true);
        case 'authClosure': {
          const root = parseMainAuthClosureRequest(input);
          if (!root) return empty(400);
          return reply(await service.authClosure(root, deadline));
        }
        case 'erasure': {
          const evidence = parseMainErasureEvidence(input);
          if (!evidence) return empty(400);
          return reply(await service.erasure(evidence, deadline));
        }
        case 'lifecycle': {
          const cursor = parseMainLifecycleRequest(input);
          if (!cursor) return empty(400);
          return reply(await service.lifecycle(cursor, deadline));
        }
        default:
          return empty(400);
      }
    } catch (error) {
      if (error instanceof ProblemError && error.code === 'content_too_large') return empty(413);
      if (error instanceof ProblemError && error.code === 'invalid_request') return empty(400);
      return empty(503);
    } finally {
      active--;
    }
  };
}

export type MainConfig = Readonly<{ origin: string; secret: string; revision: string }>;

export function readMainConfig(env: NodeJS.ProcessEnv): MainConfig | undefined {
  const { MAIN_AUTHORITY_URL: origin, MAIN_AUTHORITY_SECRET: secret, MAIN_AUTHORITY_REVISION: revision } = env;
  if (
    origin === undefined &&
    secret === undefined &&
    revision === undefined &&
    env.KERNEL_REQUIRE_MAIN_AUTHORITY === undefined
  )
    return;
  if (!revision || !/^[0-9a-f]{40}$/.test(revision)) throw new ConfigError('MAIN_AUTHORITY_REVISION');
  if (!validMainSecret(secret) || secret === env.VAULT_ACCESS_SECRET) throw new ConfigError('MAIN_AUTHORITY_SECRET');
  const url = origin ? URL.parse(origin) : null;
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new ConfigError('MAIN_AUTHORITY_URL');
  return { origin: url.origin, secret, revision };
}

function invalid(): never {
  throw new AccessUnavailableError('overloaded');
}

export function connectMainAuthority(
  config: MainConfig,
  send: (request: Request) => Promise<Response> = (request) => fetch(request),
): MainService & MainConnection {
  const url = new URL(path, config.origin);
  async function call(method: keyof MainService, input: unknown, deadline: number): Promise<unknown> {
    const nonce = crypto.randomUUID();
    const end = Math.min(deadline, Date.now() + timeout);
    try {
      return await within(end, async () => {
        const signal = AbortSignal.timeout(remaining(end));
        const body = JSON.stringify({ nonce, method, input });
        if (Buffer.byteLength(body) > MAIN_REQUEST_BYTES) return invalid();
        const response = await send(
          new Request(url, {
            method: 'POST',
            redirect: 'error',
            signal,
            headers: { 'content-type': 'application/json', authorization: 'Bearer ' + config.secret },
            body,
          }),
        );
        if (
          response.status !== 200 ||
          !response.body ||
          response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json'
        ) {
          await response.body?.cancel();
          return invalid();
        }
        const message = await parseBoundedBody(
          new Request(url, { method: 'POST', headers: response.headers, body: response.body, signal }),
          replyBytes,
          'json',
        );
        if (!fields(message, ['nonce', 'result']) || message.nonce !== nonce) return invalid();
        return message.result;
      });
    } catch (error) {
      if (error instanceof AccessUnavailableError) throw error;
      return invalid();
    }
  }
  function decision(value: unknown): MainDecision {
    if (value === 'commit' || value === 'deny' || value === 'closed' || value === 'cancel') return value;
    return invalid();
  }
  return {
    recoveryBinding: createHmac('sha256', config.secret)
      .update(JSON.stringify(['main-recovery:1', url.origin, config.revision]))
      .digest('base64url'),
    async probe(deadline) {
      const installation = await call('probe', null, deadline);
      return isMainInstallation(installation) ? installation : invalid();
    },
    async current(identity, progress, deadline) {
      const result = await call('current', { identity, progress }, deadline);
      if (!fields(result, ['installation', 'vote']) || !isMainInstallation(result.installation)) return invalid();
      const { installation, vote } = result;
      if (vote !== 'allow' && vote !== 'deny' && vote !== 'closed') return invalid();
      return { installation, vote };
    },
    decide: async (proposal, deadline) => decision(await call('decide', proposal, deadline)),
    resolve: async (ticket, deadline) => decision(await call('resolve', ticket, deadline)),
    async delivered(ticket, deadline) {
      if ((await call('delivered', ticket, deadline)) !== true) invalid();
    },
    async authClosure(request, deadline) {
      const result = await call('authClosure', request, deadline);
      return result === null ? null : (parseMainAuthClosure(result, request) ?? invalid());
    },
    async erasure(evidence, deadline) {
      if ((await call('erasure', evidence, deadline)) !== true) invalid();
      return true as const;
    },
    async lifecycle(request, deadline) {
      const page = parseMainLifecyclePage(await call('lifecycle', request, deadline));
      if (page?.partition !== request.partition || page.after !== request.after) return invalid();
      return page;
    },
  };
}
