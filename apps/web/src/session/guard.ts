import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { isLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from './return-target';
import { normalizeSessionObservation } from './browser-state';
import { sessionQuery } from './query';
import { SessionUnavailableError } from './unavailable';

type GuardContext = {
  context: { queryClient: QueryClient };
  location: { publicHref: string };
};

export type SessionAccess = {
  state: 'signed-in' | 'unavailable';
  signInHref: string;
};

const settingsReturnSections = new Set([
  '#account',
  '#account-tools',
  '#display',
  '#notifications',
  '#privacy',
  '#profile',
  '#public-activity',
  '#reading',
  '#verification',
  '#watches',
]);

const signedInPaths = [
  /^\/books\/[^/]+\/play(?:\/|$)/,
  /^\/collections\/[^/]+\/publish(?:\/|$)/,
  /^\/(?:drafts|operations|studio)(?:\/|$)/,
  /^\/boards\/[^/]+\/moderation(?:\/|$)/,
  /^\/moderation\/(?:cases|reports|decisions|workbench)(?:\/|$)/,
  /^\/realms(?:\/?$|\/new(?:\/|$)|\/[^/]+\/(?:questions|claims|claim-requests)(?:\/|$))/,
  /^\/my\/(?:contexts|footprints)(?:\/|$)/,
  /^\/my\/communities\/(?:realm|space)\/[^/]+\/recovery\/?$/,
  /^\/editions\/?$/,
  /^\/editions\/new(?:\/|$)/,
  /^\/imports\/review(?:\/|$)/,
  /^\/my\/zones(?:\/|$)/,
  /^\/geography\/subscriptions\/?$/,
  /^\/access(?:\/|$)/,
  /^\/platform\/accounts(?:\/|$)/,
  /^\/platform\/exposure(?:\/|$)/,
  /^\/platform\/staff\/?$/,
  /^\/geo\/annotations\/?$/,
  /^\/creator\/statements(?:\/|$)/,
  /^\/creator\/sales(?:\/|$)/,
  /^\/creator\/offers(?:\/|$)/,
  /^\/entitlements(?:\/|$)/,
  /^\/economy\/(?:wallet|market)\/?$/,
  /^\/geography(?:\/|$)/,
  /^\/(?:check-in|favorites)\/?$/,
  /^\/messages(?:\/|$)/,
  /^\/(?:accounts(?:\/|$)|review\/account-verifications(?:\/|$))/,
  /^\/organizations(?:\/|$)/,
  /^\/collections\/[^/]+\/rule\/?$/,
  /^\/(?:library(?:\/|$)|settings(?:\/|$)|collections\/new(?:\/|$)|boards\/[^/]+\/new(?:\/|$)|orders(?:\/|$)|curate\/presentation(?:\/|$))/,
];

/** Whether a localized route pathname belongs to a page protected by `requireSignedIn`. */
export function isSignedInPath(pathname: string): boolean {
  const [, prefix, ...rest] = pathname.split('/');
  const path = isLocale(prefix) ? `/${rest.join('/')}` : pathname;
  return signedInPaths.some((pattern) => pattern.test(path));
}

/** Read the current page session without turning an indeterminate result into anonymous access. */
export async function requirePrivatePageAccess({ context, location }: GuardContext): Promise<SessionAccess> {
  const url = new URL(location.publicHref, 'https://site.invalid');
  // Only Settings' known section anchors are sign-in return coordinates.
  const section = /(?:^|\/)settings\/?$/.test(url.pathname) && settingsReturnSections.has(url.hash) ? url.hash : '';
  const signInHref = websiteSignInHref(url.pathname + url.search + section);
  try {
    await context.queryClient.ensureQueryData(sessionQuery);
  } catch {
    throw new SessionUnavailableError();
  }

  // ensureQueryData intentionally returns retained data after a failed fetch. Only the
  // successful current cache observation may authorize a personal route loader.
  const queryState = context.queryClient.getQueryState(sessionQuery.queryKey);
  if (!queryState || queryState.status !== 'success' || queryState.fetchStatus !== 'idle' || queryState.isInvalidated)
    throw new SessionUnavailableError();
  const session = normalizeSessionObservation(queryState.data);
  if (session.state === 'signed-out') {
    throw redirect({
      href: signInHref,
      statusCode: 302,
      reloadDocument: true,
    });
  }
  if (session.state !== 'signed-in') throw new SessionUnavailableError();
  return { state: 'signed-in', signInHref };
}

/** Existing guards keep throwing on an indeterminate session for routes without a prompt contract. */
export async function requireSignedIn(context: GuardContext): Promise<void> {
  const access = await requirePrivatePageAccess(context);
  if (access.state !== 'signed-in') throw new SessionUnavailableError();
}
