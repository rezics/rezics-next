import { SESSION_HEADER } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { acceptLanguage, configuredKernelOrigin, requestLocale } from '../kernel/client';
import { recordPageReadCacheControl } from '../security/page-cache';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader } from '../session/expected-reader';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import {
  geoSubscription,
  geoSubscriptionCommand,
  geoSubscriptionId,
  geoSubscriptionList,
  geoSubscriptionReceipt,
  type GeoSubscription,
} from './contract';

const resource = '/v1/geo/subscriptions';

export type GeoSubscriptionRead =
  | { kind: 'ready'; accountId: string; csrfToken: string; subscriptions: GeoSubscription[] }
  | { kind: 'denied' | 'unavailable' };

type GeoSubscriptionDetail =
  | { kind: 'ready'; subscription: GeoSubscription }
  | { kind: 'denied' | 'gone' | 'unavailable' };

export type GeoSubscriptionWrite =
  | { kind: 'saved'; observation: GeoSubscriptionRead }
  | { kind: 'denied' | 'gone' | 'area_unavailable' | 'conflict' | 'invalid' | 'uncertain' };

type Credential = { accountId: string; csrfToken: string; authorization: string };

const readInput = v.strictObject({ accountId: v.optional(geoSubscriptionId) });
const exactInput = v.strictObject({ accountId: geoSubscriptionId, id: geoSubscriptionId });
const writeInput = v.strictObject({
  accountId: geoSubscriptionId,
  command: geoSubscriptionCommand,
  key: v.pipe(v.string(), v.uuid()),
});

function privateRequest() {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  return request;
}

async function currentReader(request: Request, expectedAccount?: string): Promise<Credential | null> {
  if (expectedAccount !== undefined) {
    const csrfToken = request.headers.get('x-csrf-token');
    if (!csrfToken) return null;
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
      expectedReader: expectedAccount,
      expectedCredential: csrfToken,
    });
    return authorization ? { accountId: expectedAccount, csrfToken, authorization } : null;
  }
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  const authorization = viewerCredential(request);
  const accountId = sessionSubject(request);
  const csrfToken = requestCsrfToken(request);
  if (!authorization || !accountId || !csrfToken) return null;
  return { accountId, csrfToken, authorization };
}

function kernelFetch(
  request: Request,
  origin: string,
  authorization: string,
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('authorization', authorization);
  const locale = requestLocale(request);
  if (locale) headers.set('accept-language', acceptLanguage(locale));
  return fetch(new URL(path, origin), {
    ...options,
    headers,
    cache: 'no-store',
    redirect: 'manual',
    signal: request.signal,
  });
}

const denied = (status: number) => status === 401 || status === 403 || status === 404;
const areaProblem = v.object({
  code: v.literal('not_found'),
  errors: v.array(v.object({ pointer: v.string(), code: v.string() })),
});

async function readList(
  request: Request,
  origin: string,
  reader: Credential,
  session?: string | null,
): Promise<GeoSubscriptionRead> {
  try {
    const response = await kernelFetch(request, origin, reader.authorization, resource, {
      ...(session ? { headers: { [SESSION_HEADER]: session } } : {}),
    });
    if (denied(response.status)) return { kind: 'denied' };
    if (response.status !== 200) return { kind: 'unavailable' };
    const parsed = v.safeParse(geoSubscriptionList, await response.json());
    if (!parsed.success) return { kind: 'unavailable' };
    const { subscriptions } = parsed.output;
    if (new Set(subscriptions.map(({ id }) => id)).size !== subscriptions.length) return { kind: 'unavailable' };
    return { kind: 'ready', accountId: reader.accountId, csrfToken: reader.csrfToken, subscriptions };
  } catch {
    return { kind: 'unavailable' };
  }
}

export const readGeoSubscriptions = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(readInput, input))
  .handler(async ({ data }): Promise<GeoSubscriptionRead> => {
    const request = privateRequest();
    const origin = configuredKernelOrigin();
    if (!origin) return { kind: 'unavailable' };
    const reader = await currentReader(request, data.accountId);
    return reader ? readList(request, origin, reader) : { kind: 'denied' };
  });

export const readGeoSubscription = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(exactInput, input))
  .handler(async ({ data }): Promise<GeoSubscriptionDetail> => {
    const request = privateRequest();
    const origin = configuredKernelOrigin();
    if (!origin) return { kind: 'unavailable' };
    const reader = await currentReader(request, data.accountId);
    if (!reader) return { kind: 'denied' };
    try {
      const response = await kernelFetch(request, origin, reader.authorization, `${resource}/${data.id}`);
      if (response.status === 404) return { kind: 'gone' };
      if (denied(response.status)) return { kind: 'denied' };
      if (response.status !== 200) return { kind: 'unavailable' };
      const parsed = v.safeParse(geoSubscription, await response.json());
      return parsed.success && parsed.output.id === data.id
        ? { kind: 'ready', subscription: parsed.output }
        : { kind: 'unavailable' };
    } catch {
      return { kind: 'unavailable' };
    }
  });

export const writeGeoSubscription = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(writeInput, input))
  .handler(async ({ data }): Promise<GeoSubscriptionWrite> => {
    const request = privateRequest();
    const csrfToken = request.headers.get('x-csrf-token');
    if (!csrfToken) return { kind: 'denied' };
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
      expectedReader: data.accountId,
      expectedCredential: csrfToken,
    });
    if (!authorization) return { kind: 'denied' };
    const origin = configuredKernelOrigin();
    if (!origin) return { kind: 'uncertain' };
    const { command, key } = data;
    const method = command.kind === 'create' ? 'POST' : command.kind === 'delete' ? 'DELETE' : 'PATCH';
    const path = command.kind === 'create' ? resource : `${resource}/${command.id}`;
    const body =
      command.kind === 'create'
        ? { condition: command.condition }
        : {
            expectedRevision: command.expectedRevision,
            ...(command.kind === 'edit' ? { condition: command.condition } : {}),
            ...(command.kind === 'state' ? { state: command.state } : {}),
          };
    try {
      const response = await kernelFetch(request, origin, authorization, path, {
        method,
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) },
        body: JSON.stringify(body),
      });
      if (response.status === 404) {
        const problem = v.safeParse(areaProblem, await response.json().catch(() => null));
        const unavailable =
          problem.success &&
          problem.output.errors.some(
            ({ pointer, code }) => pointer === '/condition/areaSubjectId' && code === 'unsupported',
          );
        return { kind: unavailable ? 'area_unavailable' : 'gone' };
      }
      if (denied(response.status)) return { kind: 'denied' };
      if (response.status === 409) return { kind: 'conflict' };
      if (response.status === 400 || response.status === 422) return { kind: 'invalid' };
      if (response.status !== 200 && response.status !== 201) return { kind: 'uncertain' };
      const receipt = v.safeParse(geoSubscriptionReceipt, await response.json());
      if (
        !receipt.success ||
        (command.kind !== 'create' && receipt.output.id !== command.id) ||
        (command.kind === 'delete') !== (receipt.output.state === 'deleted') ||
        (command.kind === 'state' && receipt.output.state !== command.state)
      )
        return { kind: 'uncertain' };
      const reader = { accountId: data.accountId, csrfToken, authorization };
      return {
        kind: 'saved',
        observation: await readList(request, origin, reader, response.headers.get(SESSION_HEADER)),
      };
    } catch {
      return { kind: 'uncertain' };
    }
  });
