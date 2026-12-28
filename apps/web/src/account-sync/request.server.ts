import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, prepareSession, viewerCredential } from '../kernel/client';
import { sessionSubject } from '../session/request';
import { isLocale } from '../paraglide/runtime.js';

export async function accountClient(owner: string, locale: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  if (!isLocale(locale)) throw new Error('Unknown language');
  await prepareSession(request, env);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== owner) return null;
  return { account: kernelClient(locale, authorization).accounts({ accountId: owner }), signal: request.signal };
}
