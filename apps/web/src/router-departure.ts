import { useCallback } from 'react';
import { useRouter, type AnyRouter } from '@tanstack/react-router';

// For document loads TanStack sends the current location as both sides of every
// blocker. A language change still retires the editor, even on the same path.
const localeDocuments = new WeakMap<AnyRouter, { href: string; opener: HTMLElement | null }>();

export async function navigateLocaleDocument(router: AnyRouter, href: string, opener: HTMLElement | null) {
  if (localeDocuments.has(router)) return;
  localeDocuments.set(router, { href, opener });
  try {
    await router.navigate({ href, reloadDocument: true });
  } finally {
    localeDocuments.delete(router);
  }
}

export function localeDocumentHref(router: AnyRouter) {
  return localeDocuments.get(router)?.href;
}

/** Read at blocker time, including after asynchronous guards earlier in the chain. */
export function useLocaleDeparture() {
  const router = useRouter();
  return useCallback(() => localeDocuments.get(router), [router]);
}
