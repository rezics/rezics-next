import { authPostBounded, type BoundedAuthPostResult } from './api';
import { readJsonBounded } from './private-auth-json';
import { privateAuthRead } from './private-auth-read';

export const socialProviders = {
  google: { name: 'Google', origin: 'https://accounts.google.com' },
  github: { name: 'GitHub', origin: 'https://github.com' },
  microsoft: { name: 'Microsoft', origin: 'https://login.microsoftonline.com' },
  discord: { name: 'Discord', origin: 'https://discord.com' },
  x: { name: 'X', origin: 'https://x.com' },
};
export type SocialProvider = keyof typeof socialProviders;
export function isProvider(value: unknown): value is SocialProvider {
  return typeof value === 'string' && Object.hasOwn(socialProviders, value);
}

export type LinkIntent = { provider: SocialProvider; query: string };
type SocialStart = LinkIntent & ({ action: 'signin' } | { action: 'link'; accountId: string });
export type SocialAttempt = SocialStart & { flow: string };
const attemptKey = 'auth.social.attempt';
const intentKey = 'auth.social.link';
const stepUpKey = 'auth.social.step-up';
const lifetime = 15 * 60 * 1000;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function save(key: string, value: LinkIntent) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ ...value, expires: Date.now() + lifetime }));
    return true;
  } catch {
    return false;
  }
}

// Only a same-tab request can supply continuation data. Never store provider email, tokens or credentials.
function read(key: string, consume: boolean): (Record<string, unknown> & LinkIntent) | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (consume || !record(value) || typeof value.expires !== 'number' || value.expires <= Date.now())
      window.sessionStorage.removeItem(key);
    if (
      record(value) &&
      typeof value.expires === 'number' &&
      value.expires > Date.now() &&
      isProvider(value.provider) &&
      typeof value.query === 'string' &&
      (!value.query || value.query.startsWith('?')) &&
      !value.query.includes('#') &&
      !new URLSearchParams(value.query).has('social') &&
      new TextEncoder().encode(value.query).length <= 4096
    )
      return { ...value, provider: value.provider, query: value.query };
  } catch {
    // Missing or blocked storage never authorizes a finish.
  }
  return null;
}

export function socialReturn(action: SocialAttempt['action'], search: string): SocialAttempt | null {
  if (search !== '?social=' + action && search !== '?social=error') return null;
  const value = read(attemptKey, false);
  if (!value || value.action !== action || typeof value.flow !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.flow))
    return null;
  const { flow, provider, query } = value;
  if (action === 'signin') return { action, flow, provider, query };
  return typeof value.accountId === 'string' ? { action, flow, provider, query, accountId: value.accountId } : null;
}

export function consumeAttempt(attempt: SocialAttempt) {
  if (read(attemptKey, false)?.flow !== attempt.flow) return false;
  try {
    window.sessionStorage.removeItem(attemptKey);
    return true;
  } catch {
    return false;
  }
}

export function rememberLink(intent: LinkIntent) {
  return save(intentKey, { provider: intent.provider, query: intent.query });
}

export function linkIntent(consume = false): LinkIntent | null {
  const value = read(intentKey, consume);
  return value && { provider: value.provider, query: value.query };
}

export function guidedLink(query: string, hash: string) {
  if (!hash?.startsWith('#link-')) return null;
  const link = linkIntent();
  return link && hash === '#link-' + link.provider && link.query === query ? link : null;
}

export function rememberProviderReview(intent: LinkIntent, accountId: string) {
  const review = { provider: intent.provider, query: intent.query, accountId };
  save(stepUpKey, review);
}

export function providerReview(accountId: string): LinkIntent | null {
  const review = read(stepUpKey, true);
  return review?.accountId === accountId ? { provider: review.provider, query: review.query } : null;
}

export const linkSection = 'sign-in-providers';
export function linkDestination(intent: LinkIntent, fallback: string) {
  return rememberLink(intent) ? '/security#' + linkSection : fallback;
}

type Failure = 'step-up' | 'denied' | 'unknown';
function failure(result: Extract<BoundedAuthPostResult, { ok: false }>): Failure {
  const { status, body } = result;
  if (record(body)) {
    if (status === 401 && body.error === 'step_up_required' && body.effect_status === 'not_applied') return 'step-up';
    if ((status === 403 || status === 409) && body.error === 'authentication_denied') return 'denied';
  }
  return 'unknown';
}

export async function startSocial(
  start: SocialStart,
  isCurrent: () => boolean,
  caller?: AbortSignal,
): Promise<{ url: string } | Failure> {
  try {
    const flow = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
    const result = await authPostBounded(
      '/signin/social/start',
      {
        provider: start.provider,
        action: start.action,
        flow,
        ...(start.action === 'link' && { reviewed_account_id: start.accountId }),
      },
      8192,
      caller,
    );
    if (!result.ok) return failure(result);
    if (!record(result.body) || typeof result.body.url !== 'string') return 'unknown';
    const url = new URL(result.body.url);
    const attempt: SocialAttempt = { ...start, flow };
    if (
      url.protocol === 'https:' &&
      url.origin === socialProviders[start.provider].origin &&
      !url.username &&
      !url.password &&
      isCurrent() &&
      save(attemptKey, attempt)
    )
      return { url: url.href };
  } catch {
    // The browser has to retain the random flow before leaving the site.
  }
  return 'unknown';
}

async function readProviders(path: 'providers' | 'links', caller: AbortSignal, accountId?: string) {
  return privateAuthRead(async (signal) => {
    const response = await fetch('/signin/social/' + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (response.status !== 200) return null;
    const body = await readJsonBounded(response, 2048, signal);
    if (
      !record(body) ||
      (accountId && body.account_id !== accountId) ||
      !Array.isArray(body.providers) ||
      !body.providers.every(isProvider) ||
      new Set(body.providers).size !== body.providers.length
    )
      return null;
    return body.providers;
  }, caller).catch(() => null);
}

export type SocialInventory = { providers: SocialProvider[]; linked: SocialProvider[] };
export async function readSocialInventory(accountId: string, signal: AbortSignal): Promise<SocialInventory | null> {
  // Existing links remain removable even when sign-in via that provider has been disabled.
  const [providers, linked] = await Promise.all([
    readProviders('providers', signal),
    readProviders('links', signal, accountId),
  ]);
  return providers && linked && { providers, linked };
}

export async function changeSocialLink(
  action: { provider: SocialProvider; flow: string } | { provider: SocialProvider; accountId: string },
  signal: AbortSignal,
): Promise<'linked' | 'unlinked' | Failure> {
  const { provider } = action;
  const result =
    'flow' in action
      ? await authPostBounded('/signin/social/finish', { flow: action.flow }, 1024, signal)
      : await authPostBounded(
          '/signin/social/unlink',
          { provider, reviewed_account_id: action.accountId },
          1024,
          signal,
        );
  if (!result.ok) return failure(result);
  const key = 'flow' in action ? 'linked' : 'unlinked';
  return record(result.body) && Object.keys(result.body).length === 1 && result.body[key] === provider
    ? key
    : 'unknown';
}
