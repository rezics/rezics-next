import type { Request } from './contract';
const handoff = 'rezics.telegram.link';

// Private state binds the redirect to the initiating tab and account.
// Only the server sees the short-lived authorization code.
export function startTelegramLink(viewer: string, target: string) {
  const url = new URL(target);
  const state = url.searchParams.get('state');
  if (
    url.origin !== 'https://oauth.telegram.org' ||
    url.pathname !== '/auth' ||
    url.username ||
    url.password ||
    !state ||
    state.length > 128 ||
    new URL(url.searchParams.get('redirect_uri') ?? '').origin !== location.origin
  )
    throw new Error('Invalid Telegram authorization destination');
  sessionStorage.setItem(handoff, JSON.stringify([viewer, state]));
  location.assign(url.href);
}

export function takeTelegramReturn(viewer: string | null): Extract<Request, { op: 'link' }> | null {
  const url = new URL(location.href);
  if (url.searchParams.get('telegram') !== 'return') return null;
  history.replaceState(history.state, '', url.pathname);
  const saved = sessionStorage.getItem(handoff);
  sessionStorage.removeItem(handoff);
  if (!viewer) return null;
  const entry: unknown = saved ? JSON.parse(saved) : null;
  if (!Array.isArray(entry) || entry[0] !== viewer || typeof entry[1] !== 'string')
    throw new Error('Telegram return could not be confirmed');
  return { op: 'link', state: entry[1], key: crypto.randomUUID() };
}
