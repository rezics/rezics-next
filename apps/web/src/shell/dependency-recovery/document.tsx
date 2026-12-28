import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { locales, localizeUrl, type Locale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { recoveryHintPath } from '../../session/login-recovery';
import {
  websiteAccountSwitchHref,
  websiteRecoverySignInPath,
  websiteSignInHref,
  websiteSignUpHref,
} from '../../session/return-target';
import { recoveryReturnLocale, safeRecoveryReturn } from '../../session/recovery-return';
import { DEPENDENCY_UNAVAILABLE_CODE } from '../../session/unavailable';
import { securityHeaders } from '../../security/headers.ts';
import { isDocumentNavigation } from '../../security/document-navigation';
import { createNonce } from '../../security/nonce.ts';
import { preferencesBootstrap } from '../preferences-script';
import { routeRetry, safeRetryAfter } from '../error-state';
import { DependencyUnavailablePage, InterruptedSignInPage } from './page';

type DocumentFailureIntent = 'sign-in' | 'callback' | 'command';
const formRoutes = new Set(['/checkout', '/library/entry', ...locales.map((locale) => `/${locale}/settings`)]);

export type DocumentRecoveryOptions = {
  fallbackLocale: (request: Request) => Locale | Promise<Locale>;
  stylesheet: () => string | Promise<string>;
  nonce?: (request: Request) => string;
  issuer?: string;
  development?: boolean;
};

function formDocumentNavigation(request: Request): boolean {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded' && contentType !== 'multipart/form-data') return false;
  return isDocumentNavigation(request);
}

export function documentFailureIntent(request: Request): DocumentFailureIntent | undefined {
  const { pathname } = new URL(request.url);
  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    (pathname === '/auth/sign-in' || pathname === '/auth/callback')
  ) {
    if (!isDocumentNavigation(request)) return undefined;
    return pathname === '/auth/sign-in' ? 'sign-in' : 'callback';
  }
  if (request.method !== 'POST' || !formDocumentNavigation(request)) return undefined;
  return formRoutes.has(pathname) ? 'command' : undefined;
}

async function documentProblem(response: Response, intent: DocumentFailureIntent) {
  if (response.status < 400 || response.status > 599) return undefined;
  if (response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/problem+json')
    return undefined;
  try {
    const body = (await response.clone().json()) as {
      type?: unknown;
      code?: unknown;
      status?: unknown;
      retryable?: unknown;
    };
    const invalidLogin = intent === 'callback' && response.status === 400 && body.code === 'invalid_request';
    const code = invalidLogin ? 'invalid_request' : DEPENDENCY_UNAVAILABLE_CODE;
    if (body.code !== code || body.type !== `https://rezics.com/problems/${code}` || body.status !== response.status)
      return undefined;
    return { invalidLogin, retryable: body.retryable !== false };
  } catch {
    return undefined;
  }
}

function localeFromPath(request: Request): Locale | undefined {
  const candidate = new URL(request.url).pathname.split('/')[1];
  return locales.find((locale) => locale === candidate);
}

async function recoveryPath(request: Request, intent: DocumentFailureIntent): Promise<string | undefined> {
  const url = new URL(request.url);
  if (intent === 'sign-in') {
    const values = url.searchParams.getAll('return_to');
    return values.length === 1 ? safeRecoveryReturn(values[0], url.origin) : undefined;
  }
  if (intent === 'callback') return recoveryHintPath(request);
  const referer = request.headers.get('referer');
  if (!referer) return undefined;
  try {
    const source = new URL(referer);
    if (source.origin !== url.origin || source.username || source.password) return undefined;
    return safeRecoveryReturn(source.pathname, url.origin);
  } catch {
    return undefined;
  }
}

function localizedPath(path: string | undefined, locale: Locale, origin: string): string {
  const local = path ?? '/';
  return localizeUrl(new URL(local, origin), { locale }).pathname;
}

function recoveryIssuerOrigin(issuer: string | undefined): string {
  if (!issuer) return '';
  try {
    return new URL(issuer).origin;
  } catch {
    return '';
  }
}

function documentMarkup(
  locale: Locale,
  stylesheet: string,
  nonce: string,
  heading: string,
  content: ReactElement,
  retryDelay: number,
): string {
  return `<!doctype html>${renderToStaticMarkup(
    createElement(
      'html',
      { lang: locale, suppressHydrationWarning: true },
      createElement(
        'head',
        null,
        createElement('meta', { charSet: 'utf-8' }),
        createElement('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
        createElement('meta', { name: 'robots', content: 'noindex' }),
        createElement('meta', { property: 'csp-nonce', content: nonce }),
        createElement('title', null, heading),
        createElement('link', { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }),
        createElement('link', { rel: 'stylesheet', href: stylesheet }),
        createElement('script', {
          nonce,
          'data-preferences': '',
          dangerouslySetInnerHTML: { __html: preferencesBootstrap },
        }),
      ),
      createElement(
        'body',
        null,
        createElement(
          'main',
          { id: 'main-content', tabIndex: -1, className: 'mx-auto w-full max-w-6xl px-4 py-6 md:px-8' },
          content,
        ),
        // A parser-blocking script can only bind controls already present in the document.
        retryDelay > 0
          ? createElement('script', {
              nonce,
              dangerouslySetInnerHTML: {
                __html: `(() => {
                  const link = document.querySelector('[data-dependency-retry]');
                  if (!link) return;
                  const block = (event) => event.preventDefault();
                  link.addEventListener('click', block);
                  window.setTimeout(() => {
                    link.removeEventListener('click', block);
                    link.hidden = false;
                    link.removeAttribute('aria-disabled');
                    link.removeAttribute('tabindex');
                    document.querySelector('[data-route-recovery]')?.remove();
                  }, ${retryDelay * 1000});
                })()`,
              },
            })
          : null,
      ),
    ),
  )}`;
}

/** Convert only known visitor document failures. RPC, media, and command fetches retain their machine response. */
export async function adaptUnavailableDocument(
  request: Request,
  response: Response,
  options: DocumentRecoveryOptions,
): Promise<Response> {
  const intent = documentFailureIntent(request);
  if (!intent) return response;
  const failure = await documentProblem(response, intent);
  if (!failure) return response;

  const url = new URL(request.url);
  const returnPath = await recoveryPath(request, intent);
  const locale = recoveryReturnLocale(returnPath) ?? localeFromPath(request) ?? (await options.fallbackLocale(request));
  const homePath = localizedPath(undefined, locale, url.origin);
  const localReturn = returnPath ? localizedPath(returnPath, locale, url.origin) : undefined;
  const returnHref = localReturn === homePath ? undefined : localReturn;
  const returnTarget = localReturn ?? homePath;
  const headers = new Headers(response.headers);
  const retryAfter = safeRetryAfter(headers);
  const policy = routeRetry({
    status: response.status,
    retryable: failure.retryable,
    ...(retryAfter ? { headers: { 'retry-after': retryAfter } } : {}),
  });
  const resumingRecovery = intent === 'sign-in' && url.pathname + url.search === websiteRecoverySignInPath;
  const chooseAccount = intent === 'callback' || url.searchParams.get('switch_account') === '1';
  const signInRetry = resumingRecovery
    ? websiteRecoverySignInPath
    : chooseAccount
      ? websiteAccountSwitchHref(returnTarget)
      : url.searchParams.get('screen') === 'signup'
        ? websiteSignUpHref(returnTarget)
        : websiteSignInHref(returnTarget);
  const retryHref = intent !== 'command' && policy.allowed && !policy.deferred ? signInRetry : undefined;
  const retryDelay = retryHref ? policy.delay : 0;
  const recovery = !policy.allowed
    ? m.route_retry_unavailable({}, { locale })
    : policy.deferred
      ? m.route_retry_later({}, { locale })
      : policy.delay > 0
        ? m.route_retry_after({ seconds: policy.delay }, { locale })
        : undefined;
  const nonce = options.nonce?.(request) ?? createNonce(request);
  const [stylesheet, csp] = await Promise.all([
    options.stylesheet(),
    Promise.resolve(securityHeaders(request, nonce, recoveryIssuerOrigin(options.issuer), options.development)),
  ]);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.delete('content-md5');
  headers.delete('retry-after');
  if (retryAfter) headers.set('retry-after', retryAfter);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('content-language', locale);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-robots-tag', 'noindex');
  const vary = new Set(
    (headers.get('vary') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
  vary.add('Cookie');
  vary.add('Accept-Language');
  headers.set('vary', [...vary].join(', '));
  csp.forEach((value, name) => headers.set(name, value));
  headers.set('x-robots-tag', 'noindex');

  if (intent === 'callback') headers.set('referrer-policy', 'no-referrer');

  const heading = failure.invalidLogin
    ? m.account_sign_in_interrupted({}, { locale })
    : m.dependency_unavailable_heading({}, { locale });
  const content = failure.invalidLogin
    ? createElement(InterruptedSignInPage, { locale, signInHref: signInRetry })
    : createElement(DependencyUnavailablePage, {
        locale,
        ...(retryHref ? { retryHref } : {}),
        ...(returnHref ? { returnHref } : {}),
        commandMayHaveCompleted: intent === 'command',
        retryDisabled: retryDelay > 0,
        ...(recovery ? { recovery } : {}),
      });
  const body =
    request.method === 'HEAD' ? null : documentMarkup(locale, stylesheet, nonce, heading, content, retryDelay);
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
