import type { MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { m } from './paraglide/messages.js';
import { recoveryEntryHref } from './recovery-navigation';

export function useEntryNavigation() {
  const { history } = useRouter();
  function navigate(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    // Push the original href so repeated, empty and signed query parameters keep their exact encoding.
    history.push(event.currentTarget.getAttribute('href')!);
  }
  return navigate;
}

export function RecoveryLink({ query }: { query: string }) {
  const navigate = useEntryNavigation();
  return (
    <a
      href={recoveryEntryHref(query, import.meta.env.PUBLIC_ORIGIN)}
      onClick={navigate}
      className="inline-flex min-h-11 w-fit items-center text-sm underline underline-offset-4"
    >
      {m.auth_login_recovery()}
    </a>
  );
}
