import * as oidc from 'openid-client';
import { publicSubjectId } from '../library/save-link';
import { dependencyUnavailable, problem, problemResponse } from '../media/kernel.ts';
import { parseProductEntries, productOwnsPath } from '../product-entry-config';
import { productRoute } from '../product-entry-navigation';
import { assertPublicCacheReadAllowed } from '../security/page-cache.ts';
import { trustedAuthUrl } from '../settings/account-safety-links';
import { authClient, configured, unreachable, type SessionEnv } from './client.ts';
import { isAllowedSiteOrigin, newCsrfToken } from './csrf.ts';
import { websiteRequestedScopes } from './website-scopes';
import {
  clearCookie,
  cookie,
  LOGIN_COOKIE,
  LOGIN_SECONDS,
  loginReturnCookieName,
  randomId,
  RECOVERY_RETURN_COOKIE,
  RECOVERY_RETURN_SECONDS,
  SESSION_COOKIE,
  SESSION_SECONDS,
  sessionStoreName,
  setCookie,
  validId,
} from './cookies.ts';
import { recoveryHint, recoveryHintPath } from './login-recovery';
import { recoveryReturnLocale, safeRecoveryReturn } from './recovery-return';
import { returnTarget } from '../reader/lifetime/contract';
import { accountSwitchReturnTarget, sessionDestination } from './return-target';
import {
  nativeHandoffCompletePath,
  nativeHandoffPreparation,
  nativeHandoffPreparePath,
  nativeHandoffReturnPath,
  nativeHandoffSeconds,
  nativeLoginBinding,
  nativeReturnTarget,
  readNativeHandoffCompletion,
} from './native-handoff';
import type { Login, Session } from './store';

const invalid = () => problem(400, 'invalid_request', 'Invalid Request');
const redirect = (location: string, status = 303) => new Response(null, { status, headers: { location } });

function oidcFailureNames(error: unknown): string {
  const names: string[] = [];
  let current: unknown = error;
  while (current instanceof Error && names.length < 4) {
    const name = /^[A-Za-z][A-Za-z0-9_]{0,63}$/u.test(current.name) ? current.name : 'Error';
    const details = current as Error & { error?: unknown; status?: unknown };
    const code =
      typeof details.error === 'string' && /^[a-z][a-z0-9_]{0,63}$/u.test(details.error) ? details.error : undefined;
    const status = typeof details.status === 'number' && Number.isInteger(details.status) ? details.status : undefined;
    names.push([name, code, status === undefined ? undefined : `HTTP_${status}`].filter(Boolean).join(':'));
    current = current.cause;
  }
  return names.join(' <- ') || typeof error;
}

// Check at both ends of the transaction. The product served on this origin can change during sign-in.
function websiteDestination(value: string | null, origin: string, env: SessionEnv): string {
  const target = sessionDestination(returnTarget(value, origin));
  if (!env.PRODUCT_ENTRIES || origin === env.PUBLIC_ORIGIN) return target;
  const site = parseProductEntries(env)?.find((entry) => entry.origin === origin && entry.mode === 'site');
  if (!site) throw invalid();
  const { locale, path } = productRoute(new URL(target, origin).pathname);
  return productOwnsPath(site, path) ? target : locale ? `/${locale}` : '/';
}

async function signIn(request: Request, env: SessionEnv): Promise<Response> {
  const url = new URL(request.url);
  const resumeRecovery = url.searchParams.has('resume_recovery');
  if (resumeRecovery && (url.searchParams.size !== 1 || url.searchParams.get('resume_recovery') !== '1'))
    throw invalid();
  const sharedLinksEnabled = env.NATIVE_SHARED_LINKS_ENABLED === 'true';
  const native = nativeLoginBinding(url, env.NATIVE_SIGN_IN_ORIGIN, sharedLinksEnabled);
  const switches = url.searchParams.getAll('switch_account');
  const switchAccount = switches.length > 0;
  const screens = url.searchParams.getAll('screen');
  const signUp = screens.length > 0;
  if (signUp && (screens.length !== 1 || screens[0] !== 'signup' || native || switchAccount || resumeRecovery))
    throw invalid();
  if (switchAccount && (native || switches.length !== 1 || switches[0] !== '1')) throw invalid();
  if (url.searchParams.getAll('return_to').length > 1) throw invalid();
  const target = resumeRecovery ? ((await recoveryHintPath(request)) ?? null) : url.searchParams.get('return_to');
  const returnTo = native
    ? nativeReturnTarget(target ?? '', url.origin, sharedLinksEnabled)
    : websiteDestination(switchAccount ? accountSwitchReturnTarget(target, url.origin) : target, url.origin, env);
  const config = await authClient(env);
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const authorization = oidc.buildAuthorizationUrl(config, {
    response_type: 'code',
    redirect_uri: `${url.origin}/auth/callback`,
    resource: env.API_RESOURCE,
    scope: websiteRequestedScopes(env.WEBSITE_SCOPES),
    state,
    nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
  });
  const chooseAccount = switchAccount || resumeRecovery;
  const location =
    signUp || chooseAccount
      ? new URL(`${signUp ? '/signup' : '/login'}${authorization.search}`, env.AUTH_ISSUER)
      : authorization;
  // The Auth login page consumes this choice and removes it before resuming ordinary /authorize.
  if (chooseAccount) location.searchParams.set('prompt', 'select_account');
  const id = randomId();
  await env.SESSIONS.get(env.SESSIONS.idFromName(`login:${id}`)).create({
    kind: 'login',
    origin: url.origin,
    state,
    nonce,
    verifier,
    returnTo,
    ...(native ? { native } : {}),
    expiresAt: Date.now() + LOGIN_SECONDS * 1000,
  });
  const response = redirect(location.href, 302);
  const hint = await recoveryHint(state, returnTo, url.origin);
  const previous = cookie(request, LOGIN_COOKIE);
  if (validId(previous)) response.headers.append('set-cookie', clearCookie(loginReturnCookieName(previous)));
  response.headers.append('set-cookie', setCookie(LOGIN_COOKIE, id, LOGIN_SECONDS));
  response.headers.append('set-cookie', setCookie(loginReturnCookieName(id), hint, LOGIN_SECONDS));
  // Each resume keeps the ordinary Website hint's original lifetime.
  if (!resumeRecovery) {
    if (!native && !switchAccount) {
      response.headers.append('set-cookie', setCookie(RECOVERY_RETURN_COOKIE, hint, RECOVERY_RETURN_SECONDS));
    } else if (cookie(request, RECOVERY_RETURN_COOKIE)) {
      // Device and account changes must not inherit an unrelated browser recovery destination.
      response.headers.append('set-cookie', clearCookie(RECOVERY_RETURN_COOKIE));
    }
  }
  return response;
}

async function callback(request: Request, env: SessionEnv): Promise<Response> {
  const url = new URL(request.url);
  const id = cookie(request, LOGIN_COOKIE);
  const [state, ...extraStates] = url.searchParams.getAll('state');
  if (!validId(id) || !state || extraStates.length) throw invalid();
  const codes = url.searchParams.getAll('code');
  const errors = url.searchParams.getAll('error');
  if (
    !(codes.length === 1 && codes[0] && errors.length === 0) &&
    !(errors.length === 1 && errors[0] && codes.length === 0)
  )
    throw invalid();

  const transaction = await env.SESSIONS.get(env.SESSIONS.idFromName(`login:${id}`)).takeLogin(state, url.origin);
  if (!transaction) throw invalid();

  const response = await completeLogin(request, env, transaction).catch((error) => problemResponse(error));
  // The shared selector expires or is replaced by sign-in. A delayed callback can clear only its own hint.
  response.headers.append('set-cookie', clearCookie(loginReturnCookieName(id)));
  return response;
}

// A named public save review is usable signed out. Never resume a guard, a short alias or extra parameters.
function isPublicSaveReview(target: string, origin: string) {
  const path = safeRecoveryReturn(target, origin);
  return !!path && target === `${path}?slot=save` && !!path.split('/')[4] && !!publicSubjectId(origin + path, origin);
}

async function completeLogin(request: Request, env: SessionEnv, transaction: Login): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = transaction.native
    ? nativeReturnTarget(transaction.returnTo, url.origin, env.NATIVE_SHARED_LINKS_ENABLED === 'true')
    : websiteDestination(transaction.returnTo, url.origin, env);
  if (url.searchParams.has('error')) {
    if (
      !transaction.native &&
      url.searchParams.get('error') === 'access_denied' &&
      isPublicSaveReview(returnTo, url.origin)
    )
      return redirect(returnTo);
    const locale = recoveryReturnLocale(new URL(returnTo, url.origin).pathname);
    return redirect(locale ? `/${locale}` : '/');
  }
  const config = await authClient(env);
  let tokens;
  try {
    tokens = await oidc.authorizationCodeGrant(
      config,
      url,
      {
        pkceCodeVerifier: transaction.verifier,
        expectedState: transaction.state,
        expectedNonce: transaction.nonce,
        idTokenExpected: true,
      },
      { resource: env.API_RESOURCE },
    );
  } catch (error) {
    console.error(`[web auth] OpenID authorization-code grant failed: ${oidcFailureNames(error)}`);
    throw unreachable(error) ? dependencyUnavailable() : invalid();
  }
  const claims = tokens.claims();
  if (!claims?.sub || !tokens.refresh_token || !tokens.id_token || !tokens.expires_in) throw invalid();
  const session: Session = {
    kind: 'session',
    subject: claims.sub,
    accessToken: tokens.access_token,
    accessExpiresAt: Date.now() + tokens.expires_in * 1000,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    csrfToken: newCsrfToken(),
    expiresAt: Date.now() + SESSION_SECONDS * 1000,
  };

  if (transaction.native) {
    const expiresAt = Math.min(transaction.expiresAt, Date.now() + nativeHandoffSeconds * 1000);
    if (expiresAt <= Date.now()) throw invalid();
    const grant = randomId();
    await env.SESSIONS.get(env.SESSIONS.idFromName(`native-handoff:${grant}`)).create({
      kind: 'native-handoff',
      binding: transaction.native,
      returnTo,
      session,
      expiresAt,
    });
    const appLink = new URL(nativeHandoffReturnPath, transaction.native.origin);
    appLink.searchParams.set('attempt', transaction.native.attempt);
    appLink.searchParams.set('grant', grant);
    return redirect(appLink.href);
  }
  const response = await startWebsiteSession(request, env, session, returnTo);
  response.headers.append('set-cookie', clearCookie(RECOVERY_RETURN_COOKIE));
  return response;
}

async function startWebsiteSession(
  request: Request,
  env: SessionEnv,
  session: Session,
  returnTo: string,
): Promise<Response> {
  const sessionId = randomId();
  const name = sessionStoreName(request, sessionId, env);
  await env.SESSIONS.get(env.SESSIONS.idFromName(name)).create(session);
  if (env.INTERACTIVE_RENDERER_ORIGIN) {
    const previous = cookie(request, SESSION_COOKIE);
    if (validId(previous)) {
      const replaced = sessionStoreName(request, previous, env);
      await env.SESSIONS.get(env.SESSIONS.idFromName(replaced)).retireInteractiveTickets();
    }
  }
  const response = redirect(returnTo);
  response.headers.append('set-cookie', setCookie(SESSION_COOKIE, sessionId, SESSION_SECONDS));
  return response;
}

async function completeNativeHandoff(request: Request, env: SessionEnv): Promise<Response> {
  const { grant, ...binding } = await readNativeHandoffCompletion(request, env.NATIVE_SIGN_IN_ORIGIN);
  const record = await env.SESSIONS.get(env.SESSIONS.idFromName(`native-handoff:${grant}`)).takeNativeHandoff(binding);
  if (!record) throw invalid();
  const returnTo = nativeReturnTarget(record.returnTo, binding.origin, env.NATIVE_SHARED_LINKS_ENABLED === 'true');

  // The confidential refresh repeats Auth's current session, Access, client and consent checks.
  // Consume first so racing completions cannot replay the single-use refresh token.
  let tokens;
  try {
    tokens = await oidc.refreshTokenGrant(await authClient(env), record.session.refreshToken, {
      resource: env.API_RESOURCE,
    });
  } catch (error) {
    throw unreachable(error) ? dependencyUnavailable() : invalid();
  }
  const subject = tokens.claims()?.sub;
  if (
    record.expiresAt <= Date.now() ||
    (subject !== undefined && subject !== record.session.subject) ||
    !tokens.refresh_token ||
    !tokens.expires_in
  )
    throw invalid();
  return startWebsiteSession(
    request,
    env,
    {
      ...record.session,
      accessToken: tokens.access_token,
      accessExpiresAt: Date.now() + tokens.expires_in * 1000,
      refreshToken: tokens.refresh_token,
      idToken: tokens.id_token ?? record.session.idToken,
      expiresAt: Date.now() + SESSION_SECONDS * 1000,
    },
    returnTo,
  );
}

async function signOut(
  request: Request,
  env: SessionEnv,
  endedSession?: { idToken?: string | undefined },
): Promise<Response> {
  const id = cookie(request, SESSION_COOKIE);
  const ended =
    endedSession !== undefined
      ? endedSession.idToken
      : validId(id)
        ? await env.SESSIONS.get(env.SESSIONS.idFromName(sessionStoreName(request, id, env))).end()
        : undefined;
  const idToken = typeof ended === 'string' ? ended : undefined;
  let location = '/';
  if (idToken) {
    try {
      const config = await authClient(env);
      if (config.serverMetadata().end_session_endpoint)
        location = oidc.buildEndSessionUrl(config, {
          id_token_hint: idToken,
          client_id: env.WEBSITE_CLIENT_ID,
          post_logout_redirect_uri: `${new URL(request.url).origin}/`,
        }).href;
    } catch {
      // The local session has already ended even if discovery is unavailable.
    }
  }
  const response = redirect(location);
  response.headers.append('set-cookie', clearCookie(SESSION_COOKIE));
  response.headers.append('set-cookie', clearCookie(RECOVERY_RETURN_COOKIE));
  // A second tab may be waiting for Account. Retire this browser's selector with the signed-out session.
  const login = cookie(request, LOGIN_COOKIE);
  if (validId(id) && validId(login)) {
    response.headers.append('set-cookie', clearCookie(LOGIN_COOKIE));
    response.headers.append('set-cookie', clearCookie(loginReturnCookieName(login)));
  }
  return response;
}

export async function authRequest(
  request: Request,
  env: Partial<SessionEnv>,
  endedSession?: { idToken?: string | undefined },
): Promise<Response> {
  assertPublicCacheReadAllowed(request, 'Auth');
  const { origin, pathname: path } = new URL(request.url);
  if (path === '/auth/privacy-contact') {
    const headers = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return problemResponse(problem(405, 'invalid_request', 'Invalid Request'), { ...headers, allow: 'GET, HEAD' });
    const issuer = trustedAuthUrl(env.AUTH_ISSUER);
    if (!issuer) return problemResponse(dependencyUnavailable(503), headers);
    return new Response(null, {
      status: 303,
      headers: { ...headers, location: new URL('/privacy-contact', issuer.origin).href },
    });
  }
  let response: Response;
  try {
    if (!configured(env)) throw dependencyUnavailable(503);
    if (
      (path === '/auth/sign-in' || path === '/auth/callback' || path === '/auth/sign-out') &&
      !isAllowedSiteOrigin(request, origin, env.SITE_ORIGINS)
    )
      throw invalid();
    const method = path === '/auth/sign-out' || path === nativeHandoffCompletePath ? 'POST' : 'GET';
    if (request.method !== method) {
      response = problemResponse(problem(405, 'invalid_request', 'Invalid Request'), { allow: method });
    } else if (path === '/auth/sign-in') response = await signIn(request, env);
    else if (path === '/auth/callback') response = await callback(request, env);
    else if (path === nativeHandoffPreparePath)
      response = nativeHandoffPreparation(
        request,
        env.NATIVE_SIGN_IN_ORIGIN,
        env.NATIVE_SHARED_LINKS_ENABLED === 'true',
      );
    else if (path === nativeHandoffCompletePath) response = await completeNativeHandoff(request, env);
    else if (path === nativeHandoffReturnPath) response = new Response(null, { status: 404 });
    else if (path === '/auth/sign-out') response = await signOut(request, env, endedSession);
    else response = problemResponse(invalid());
  } catch (error) {
    response = problemResponse(error);
  }
  response.headers.set('cache-control', 'private, no-store');
  if (path !== nativeHandoffPreparePath) response.headers.set('referrer-policy', 'no-referrer');
  return response;
}
