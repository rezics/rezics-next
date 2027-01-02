import * as v from 'valibot';
import { hostedBookVisitSchema } from '../books/reader/address';
import { isEditionReferenceId } from '../content-editions/reference-id';
import { problem } from '../media/kernel';
import { locales } from '../paraglide/runtime.js';
import { parseSearch } from '../router-search';
import { validId } from './cookies';

export const nativeHandoffReturnPath = '/auth/mobile/return';
export const nativeHandoffPreparePath = '/auth/mobile/prepare';
export const nativeHandoffCompletePath = '/auth/mobile/complete';
export const nativeHandoffSeconds = 60;

export type NativeLoginBinding = { attempt: string; challenge: string; origin: string };

const maximumReturnLength = 16_384;
const maximumCompletionBytes = 512;
const invalid = () => problem(400, 'invalid_request', 'Invalid Request');
const subjectId = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const sharedSubjectId = new RegExp(`^${subjectId}$`, 'u');
const sharedSubjectRealm = new RegExp(`^\\?realm=${subjectId}$`, 'u');
const sharedCollectionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const sharedSubjectSlug = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;

function nativeOrigin(url: URL, configuredOrigin: string | undefined): string {
  if (url.protocol !== 'https:' || url.username || url.password || url.origin !== configuredOrigin) throw invalid();
  return url.origin;
}

function nativeTarget(value: string, origin: string): URL {
  if (value.length > maximumReturnLength || !value.startsWith('/') || /[\\#\u0000-\u0020\u007f]/u.test(value))
    throw invalid();

  let target: URL;
  try {
    target = new URL(value, origin);
  } catch {
    throw invalid();
  }
  if (target.origin !== origin || value !== target.pathname + target.search) throw invalid();
  return target;
}

/** A Book handoff reopens an exact publication in an existing localized reading route. */
function hostedBookReturn(target: URL, value: string): string {
  const [, locale, kind, id, ...tail] = target.pathname.split('/');
  if (!locale || !locales.some((option) => option === locale) || !id) throw invalid();

  if (kind === 'editions' && tail.length === 0 && isEditionReferenceId(id) && id === id.toLowerCase() && !target.search)
    return value;
  if (kind !== 'books' || tail.length !== 1 || (tail[0] !== 'read' && tail[0] !== 'play')) throw invalid();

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

function sharedReturnMatches(target: URL): boolean {
  const [, locale, kind, id, slug, ...tail] = target.pathname.split('/');
  if (!locale || !locales.some((option) => option === locale) || !id || tail.length) return false;
  if (kind === 'collections') {
    return (
      slug === undefined && sharedCollectionId.test(id) && ['', '?layout=grid', '?layout=list'].includes(target.search)
    );
  }
  if (kind !== 'subjects' || !sharedSubjectId.test(id) || (target.search && !sharedSubjectRealm.test(target.search))) {
    return false;
  }
  if (slug === undefined) return true;
  try {
    const decoded = decodeURIComponent(slug);
    return [...decoded].length <= 60 && sharedSubjectSlug.test(decoded);
  } catch {
    return false;
  }
}

export function nativeReturnTarget(value: string, origin: string, sharedLinksEnabled = false): string {
  const target = nativeTarget(value, origin);
  return sharedLinksEnabled && sharedReturnMatches(target) ? value : hostedBookReturn(target, value);
}

/** A shared destination may be concealed before sign-in. Redeem on a fixed same-origin document. */
export function nativeHandoffPreparation(
  request: Request,
  configuredOrigin: string | undefined,
  sharedLinksEnabled: boolean,
): Response {
  const url = new URL(request.url);
  const headers = {
    'cache-control': 'private, no-store',
    // The navigation POST must keep its Origin header while withholding the Referer from other origins.
    'referrer-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
  };
  if (
    !sharedLinksEnabled ||
    request.method !== 'GET' ||
    url.protocol !== 'https:' ||
    url.origin !== configuredOrigin ||
    url.href !== url.origin + nativeHandoffPreparePath
  ) {
    return new Response(null, { status: 404, headers });
  }
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>REZICS</title><main data-native-sign-in-prepare>Completing sign-in.</main></html>',
    { headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } },
  );
}

export function nativeLoginBinding(
  url: URL,
  configuredOrigin?: string,
  sharedLinksEnabled = false,
): NativeLoginBinding | undefined {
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
  nativeReturnTarget(returns[0]!, origin, sharedLinksEnabled);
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
    requestOrigin !== origin ||
    (fetchSite !== undefined && fetchSite !== 'same-origin')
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
