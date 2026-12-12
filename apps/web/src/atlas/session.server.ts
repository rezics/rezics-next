import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, prepareSession, viewerCredential } from '../kernel/client';
import { sessionSubject } from '../session/request';
import { isLocale } from '../paraglide/runtime.js';

export async function atlasClient({ locale, expectedReader }: { locale: string; expectedReader: string | null }) {
  setResponseHeader('cache-control', 'private, no-store');
  if (
    !isLocale(locale) ||
    (expectedReader !== null && (typeof expectedReader !== 'string' || !expectedReader || expectedReader.length > 128))
  )
    throw new Error('Invalid Atlas reader');
  const request = getRequest();
  if (expectedReader === null) return { client: kernelClient(locale), authorization: null, signal: request.signal };
  await prepareSession(request, env);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== expectedReader) return null;
  return { client: kernelClient(locale, authorization), authorization, signal: request.signal };
}
