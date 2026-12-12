import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import type { SessionEnv } from '../session/client';
import { hostedFailure } from './hosted-native';
import { sameHostedViewer } from './hosted-contract';
import { manuscriptSessionViewer } from './manuscript-native';
import {
  sourceConsentLookupRequest,
  sourceConsentRequest,
  type SourceConsentLookup,
} from './hosted-source-consent-contract';
import {
  createSourceConsentLookup,
  createSourceConsentTransport,
  sourceConsentLookupUnavailable,
  sourceConsentUnknown,
} from './hosted-source-consent-native';
import type { SourceConsentTransport } from './hosted-source-consent';

export const commandHostedSourceConsent = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(sourceConsentRequest, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const accountId = sessionSubject(request);
    const credential = viewerCredential(request);
    if (!accountId || !credential || accountId !== data.expectedViewer.accountId)
      return hostedFailure('denied', 'Sign in again to review this source permission.');
    if (!hasKernelOrigin()) return hostedFailure('unavailable', 'The native source service is not configured.');
    // The source Post admits both commands and exact replay. Book ownership cannot grant source authority.
    return createSourceConsentTransport(kernelClient(undefined, credential))(data, request.signal, '');
  });

const send: SourceConsentTransport = async (data, signal, csrfToken) => {
  try {
    return await commandHostedSourceConsent({ data, signal, headers: { 'X-CSRF-Token': csrfToken } });
  } catch {
    return sourceConsentUnknown();
  }
};

// Keep the exact source tuple in the private server-function body. Only Content receives the GET query.
const readHostedSourceConsent = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(sourceConsentLookupRequest, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const credential = viewerCredential(request);
    const viewer = credential && manuscriptSessionViewer(sessionSubject(request), credential);
    const csrf = requestCsrfToken(request);
    if (
      !credential ||
      !viewer ||
      !sameHostedViewer(viewer, data.expectedViewer) ||
      !csrf ||
      csrf !== request.headers.get('x-csrf-token')
    )
      return hostedFailure('denied', 'Sign in again to review this source permission.');
    if (!hasKernelOrigin()) return sourceConsentLookupUnavailable();
    return createSourceConsentLookup(kernelClient(undefined, credential))(data, request.signal);
  });

export const hostedSourceConsentLookup: SourceConsentLookup = async (data, signal, csrfToken) => {
  try {
    return await readHostedSourceConsent({ data, signal, headers: { 'X-CSRF-Token': csrfToken } });
  } catch {
    return sourceConsentLookupUnavailable();
  }
};

export const hostedSourceConsentTransport = Object.assign(send, { lookup: hostedSourceConsentLookup });
