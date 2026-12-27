import { createContext, useContext, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { m } from './paraglide/messages.js';
import { recoveryEntryHref, websiteSignInRequest } from './recovery-navigation';

export const RecoverySignInNavigation = createContext({
  websiteOrigins: import.meta.env.PUBLIC_ORIGIN as string | undefined,
  assign: (href: string) => window.location.assign(href),
});

function followsInPlace(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function useEntryNavigation() {
  const { history } = useRouter();
  function navigate(event: MouseEvent<HTMLAnchorElement>) {
    if (!followsInPlace(event)) return;
    event.preventDefault();
    // Push the original href so repeated, empty and signed query parameters keep their exact encoding.
    history.push(event.currentTarget.getAttribute('href')!);
  }
  return navigate;
}

export function WebsiteExit({ query, exiting }: { query: string; exiting?: { current: boolean } }) {
  const router = useRouter({ warn: false });
  const { websiteOrigins } = useContext(RecoverySignInNavigation);
  const href = websiteSignInRequest(query, websiteOrigins)?.cancelHref;
  // Run the form's Stay/Leave guard before the cross-origin navigation.
  async function exit(event: MouseEvent<HTMLAnchorElement>) {
    if (!router || !href || !followsInPlace(event)) return;
    event.preventDefault();
    if (exiting?.current) return;
    if (exiting) exiting.current = true;
    try {
      await router.navigate({ href, reloadDocument: true });
    } finally {
      if (exiting) exiting.current = false;
    }
  }
  return href ? (
    <a
      href={href}
      rel="noreferrer"
      onClick={exit}
      className="inline-flex min-h-11 items-center justify-center text-sm underline underline-offset-4"
    >
      {m.auth_login_exit_website()}
    </a>
  ) : null;
}

export function RecoveryLink({ query }: { query: string }) {
  const navigate = useEntryNavigation();
  const { websiteOrigins } = useContext(RecoverySignInNavigation);
  return (
    <a
      href={recoveryEntryHref(query, websiteOrigins)}
      onClick={navigate}
      className="inline-flex min-h-11 w-fit items-center text-sm underline underline-offset-4"
    >
      {m.auth_login_recovery()}
    </a>
  );
}
