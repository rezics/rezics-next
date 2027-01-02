import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { trustedAuthUrl } from '../../settings/account-safety-links';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader } from '../../session/expected-reader';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { recordPageReadCacheControl } from '../../security/page-cache';
import {
  commandExposure,
  readCurrentExposure,
  loadExposure,
  readExposureBound,
  parseIntent,
  parseExposureQuery,
  object,
  type ExposureReaderEnvelope,
  type ExposureQuery,
  type Outcome,
  type Page,
} from './data';

async function prepareViewerRequest() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  recordPageReadCacheControl(request, 'private, no-store');
  // Shared middleware validates the current session, Origin and session-bound CSRF for unsafe calls.
  await prepareSession(request, env as Partial<SessionEnv>);
  return request;
}
async function viewer() {
  return viewerCredential(await prepareViewerRequest());
}
const configured = () => Boolean((env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN);

export const readPlatformExposure = createServerFn({ method: 'GET' })
  .validator(parseExposureQuery)
  .handler(async ({ data }): Promise<Page> => {
    const authorization = await viewer();
    if (!authorization) return { status: 'signed-out', discovery: { status: 'unavailable' } };
    if (!configured()) return { status: 'unavailable', discovery: { status: 'unavailable' } };
    return loadExposure(kernelClient(), authorization, data);
  });

/** Production-only read binding. The subject is captured from the request that supplied this credential. */
export const readPlatformExposureBound = createServerFn({ method: 'GET' })
  .validator(parseExposureQuery)
  .handler(async ({ data }): Promise<ExposureReaderEnvelope> => {
    const bound = await readExposureBound(data, {
      prepare: prepareViewerRequest,
      credential: viewerCredential,
      subject: (request) => sessionSubject(request) ?? null,
      configured: configured(),
      read: (authorization, query) => loadExposure(kernelClient(), authorization, query),
    });
    const issuer = trustedAuthUrl((env as Partial<SessionEnv>).AUTH_ISSUER);
    return issuer ? { ...bound, adminHref: new URL('/admin', issuer.origin).href } : bound;
  });
/** Recover only the reviewed management page after browser delivery was lost. No discovery or command. */
export const observePlatformExposure = createServerFn({ method: 'POST' })
  .validator((data: { query: ExposureQuery; subject: string }) => {
    if (!object(data) || typeof data.subject !== 'string' || Object.keys(data).length !== 2 || !('query' in data))
      throw new Error('Invalid exposure observation');
    return { query: parseExposureQuery(data.query), subject: data.subject };
  })
  .handler(async ({ data }): Promise<ExposureReaderEnvelope> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
      expectedReader: data.subject,
      expectedCredential: request.headers.get('X-CSRF-Token') ?? '',
    });
    const discovery = { status: 'unavailable' } as const;
    if (!authorization || !configured()) return { page: { status: 'unavailable', discovery }, sessionSubject: null };
    const current = await readCurrentExposure(kernelClient(), authorization, data.query, request.signal);
    const page: Page =
      current.status === 'available' ? { status: 'ready', current, discovery } : { status: current.status, discovery };
    return { page, sessionSubject: sessionSubject(request) ?? null };
  });

export const changePlatformExposure = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!object(value) || Object.keys(value).length !== 2 || !('operation' in value) || !('query' in value))
      throw new Error('Invalid exposure command selection');
    return { operation: parseIntent(value.operation), query: parseExposureQuery(value.query) };
  })
  .handler(async ({ data }): Promise<Outcome> => {
    const authorization = await viewer();
    if (!authorization)
      return { status: 'not-sent', current: { status: 'signed-out', discovery: { status: 'unavailable' } } };
    if (!configured())
      return { status: 'not-sent', current: { status: 'unavailable', discovery: { status: 'unavailable' } } };
    return commandExposure(kernelClient(), authorization, data.operation, data.query);
  });
