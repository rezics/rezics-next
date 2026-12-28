import { useLocation } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { SessionRecoveryPage } from './recovery';
import { sessionRecoveryLinks } from './return-target';
import { DependencyUnavailablePage } from '../shell/dependency-recovery/page';
import { isSessionUnavailableError, SessionUnavailableError } from './unavailable';
import type { SessionAccess } from './guard';

/** Admit a private page only after the current session observation is signed in. */
export async function loadPrivatePage<T>(access: SessionAccess, read: () => T | Promise<T>): Promise<T> {
  if (access.state !== 'signed-in') throw new SessionUnavailableError();
  try {
    return await read();
  } catch (error) {
    if (isSessionUnavailableError(error)) throw new SessionUnavailableError();
    throw error;
  }
}

export function SessionUnavailablePrompt({
  retryPolicy,
}: {
  retryPolicy?: Pick<
    ComponentProps<typeof DependencyUnavailablePage>,
    'onRetry' | 'retrying' | 'retryDisabled' | 'retryFailed' | 'recovery'
  >;
}) {
  const pathname = useLocation({ select: (location) => location.pathname });
  // Route failures own their retry policy, including withheld and delayed retries.
  if (!retryPolicy) return <SessionRecoveryPage locale={getLocale()} pathname={pathname} />;
  return <DependencyUnavailablePage {...retryPolicy} signInHref={sessionRecoveryLinks(pathname).signInHref} />;
}
