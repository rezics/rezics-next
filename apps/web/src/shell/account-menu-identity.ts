import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { isCanonicalPublicHandle } from '../accounts/public-profile/handle';
import type { SessionEnv } from '../session/client';
import { readSessionIdentity } from '../session/state';

export type MenuIdentity = { id: string; name: string | null; handle: string | null };

/** Read just the signed-in person's public label. A stale browser must not select a different account. */
export const readMenuIdentity = createServerFn({ method: 'GET' }).handler(async (): Promise<MenuIdentity | null> => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const { env } = await import('cloudflare:workers');
  const request = getRequest();
  const { state, subject } = await readSessionIdentity(request, env as Partial<SessionEnv>);
  if (state !== 'signed-in' || !subject) return null;
  const result = await kernelClient().accounts.get({
    query: { ids: subject },
    fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' },
  });
  if (result.status !== 200 || result.error || result.data?.accounts.length !== 1) return null;
  const account = result.data.accounts[0];
  if (!account || account.state !== 'active' || account.id !== subject) return null;
  const name = account.displayName?.trim() || null;
  const handle = isCanonicalPublicHandle(account.handle) ? account.handle : null;
  return name || handle ? { id: subject, name, handle } : null;
});
