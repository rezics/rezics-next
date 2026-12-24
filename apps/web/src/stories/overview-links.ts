import type { MouseEvent } from 'react';

// Overview lives in the Web preview. Its parent owns the latest serialized toolbar choices,
// including changes made after the docs page mounted. Never forward story-specific args.
export function keepToolbar(event: MouseEvent) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[target="_parent"]');
  if (!link) return;
  const manager = window.frameElement ? window.parent : window;
  const globals = new URLSearchParams(manager.location.search).get('globals');
  const url = new URL(link.href);
  if (globals) url.searchParams.set('globals', globals);
  else url.searchParams.delete('globals');
  link.href = url.href;
}
