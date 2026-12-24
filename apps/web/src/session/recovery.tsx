import type { Locale } from '../paraglide/runtime.js';
import { DependencyUnavailablePage } from '../shell/dependency-recovery/page';
import { safeRecoveryReturn, sessionRecoverySignInHref } from './unavailable';

/** Callers pass the visit pathname and locale; this leaf does not read the router. */
export function SessionRecoveryPage({ pathname, locale }: { pathname: string; locale: Locale }) {
  const path = safeRecoveryReturn(pathname, 'https://rezics.invalid');
  return (
    <DependencyUnavailablePage
      locale={locale}
      {...(path ? { retryHref: path } : {})}
      signInHref={sessionRecoverySignInHref(pathname)}
    />
  );
}
