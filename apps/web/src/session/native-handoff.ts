import * as v from 'valibot';
import { hostedBookVisitSchema } from '../books/reader/address';
import { UUID } from '../checkout/price';
import { problem } from '../media/kernel';
import { locales } from '../paraglide/runtime.js';
import { parseSearch } from '../router-search';
import { validId } from './cookies';

export const nativeHandoffReturnPath = '/auth/mobile/return';
export const nativeHandoffCompletePath = '/auth/mobile/complete';
export const nativeHandoffSeconds = 60;

export type NativeLoginBinding = { attempt: string; challenge: string; origin: string };

const maximumReturnLength = 16_384;
const maximumCompletionBytes = 512;
const invalid = () => problem(400, 'invalid_request', 'Invalid Request');

function nativeOrigin(url: URL, configuredOrigin: string | undefined): string {
  if (url.protocol !== 'https:' || url.username || url.password || url.origin !== configuredOrigin) throw invalid();
  return url.origin;
}

/** A native handoff may only reopen an exact publication in an existing localized reading route. */
export function nativeHostedBookReturn(value: string, origin: string): string {
  if (value.length > maximumReturnLength || !value.startsWith('/') || /[\\#\u0000-\u0020\u007f]/u.test(value))
    throw invalid();

  let target: URL;
  try {
    target = new URL(value, origin);
  } catch {
    throw invalid();
  }
  if (target.origin !== origin || value !== target.pathname + target.search) throw invalid();
  const [, locale, kind, id, ...tail] = target.pathname.split('/');
  if (!locale || !locales.some((option) => option === locale) || !id) throw invalid();

  if (kind === 'editions' && tail.length === 0 && UUID.test(id) && id === id.toLowerCase() && !target.search)
    return value;
  if (kind !== 'books' || tail.length !== 1 || tail[0] !== 'read') throw invalid();

  const query = parseSearch(target.search);
  const parsed = v.safeParse(hostedBookVisitSchema, { catalogueId: id, locale, search: query });
  if (!parsed.success) throw invalid();
  const { search } = parsed.output;
  if (
    !search.release ||
    search.view === 'catalogues' ||
    (search.view === 'chapter' && !search.occurrence) ||
    Object.keys(query).length !== Object.keys(search).length
  )
    throw invalid();
  return value;
}

export function nativeLoginBinding(url: URL, configuredOrigin?: string): NativeLoginBinding | undefined {
  const attempts = url.searchParams.getAll('native_attempt');
  const challenges = url.searchParams.getAll('native_challenge');
  if (!attempts.length && !challenges.length) return undefined;
  const [attempt] = attempts;
  const [challenge] = challenges;
  const returns = url.searchParams.getAll('return_to');
  if (
    url.searchParams.size !== 3 ||
    attempts.length !== 1 ||
    challenges.length !== 1 ||
    !validId(attempt) ||
    !validId(challenge) ||
    returns.length !== 1
  )
    throw invalid();

  const origin = nativeOrigin(url, configuredOrigin);
  nativeHostedBookReturn(returns[0]!, origin);
  return { attempt, challenge, origin };
}

async function readCompletionForm(request: Request): Promise<URLSearchParams> {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/u.test(length) || Number(length) > maximumCompletionBytes)) throw invalid();
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded' || !request.body) throw invalid();

  const reader = request.body.getReader();
  const bytes = new Uint8Array(maximumCompletionBytes);
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > bytes.length) {
        void reader.cancel().catch(() => {});
        throw invalid();
      }
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    return new URLSearchParams(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, size)),
    );
  } catch {
    throw invalid();
  } finally {
    reader.releaseLock();
  }
}

export async function readNativeHandoffCompletion(
  request: Request,
  configuredOrigin?: string,
): Promise<NativeLoginBinding & { grant: string }> {
  const url = new URL(request.url);
  const origin = nativeOrigin(url, configuredOrigin);
  const requestOrigin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (
    request.method !== 'POST' ||
    url.href !== origin + nativeHandoffCompletePath ||
    (requestOrigin !== null && requestOrigin !== origin) ||
    (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none')
  )
    throw invalid();

  const form = await readCompletionForm(request);
  const attempt = form.get('attempt') ?? undefined;
  const grant = form.get('grant') ?? undefined;
  const verifier = form.get('verifier') ?? undefined;
  if (form.size !== 3 || !validId(attempt) || !validId(grant) || !validId(verifier)) throw invalid();

  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return { attempt, grant, challenge, origin };
}

export function matchesNativeHandoff(left: NativeLoginBinding, right: NativeLoginBinding): boolean {
  if (
    left.origin !== right.origin ||
    !validId(left.attempt) ||
    !validId(right.attempt) ||
    !validId(left.challenge) ||
    !validId(right.challenge)
  )
    return false;
  let difference = 0;
  for (let index = 0; index < left.attempt.length; index++) {
    difference |= left.attempt.charCodeAt(index) ^ right.attempt.charCodeAt(index);
    difference |= left.challenge.charCodeAt(index) ^ right.challenge.charCodeAt(index);
  }
  return difference === 0;
}
