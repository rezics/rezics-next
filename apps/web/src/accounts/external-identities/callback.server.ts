import { setCookie, clearCookie, cookie } from '../../session/cookies';

const name = '__Host-rezics_telegram_link';

// A provider redirect must never become a rendered document, return target or router search.
// The page sends only its original tab state. Kernel validates the account binding and PKCE.
export function telegramCallback(url: URL): Response | undefined {
  if (!/^\/[a-z]{2}(?:-[A-Za-z]{4})?\/external-identities$/.test(url.pathname)) return;
  const params = url.searchParams;
  if (!params.has('state') && !params.has('code') && !params.has('error')) return;
  const state = params.get('state');
  const code = params.get('code');
  const accepted =
    state &&
    /^[A-Za-z0-9_.-]{1,128}$/.test(state) &&
    code &&
    code.length <= 2048 &&
    !params.has('error') &&
    params.getAll('state').length === 1 &&
    params.getAll('code').length === 1;
  const handoff = accepted ? state + ':' + encodeURIComponent(code) : '';
  return new Response(null, {
    status: 303,
    headers: {
      'cache-control': 'private, no-store',
      'referrer-policy': 'no-referrer',
      'set-cookie': handoff && handoff.length <= 3400 ? setCookie(name, handoff, 120) : clearCookie(name),
      location: url.pathname + '?telegram=return',
    },
  });
}

export function telegramCode(request: Request, state: string) {
  const handoff = cookie(request, name);
  if (!handoff?.startsWith(state + ':')) return null;
  try {
    const code = decodeURIComponent(handoff.slice(state.length + 1));
    if (!code || code.length > 2048) return null;
    return { code, clear: clearCookie(name) };
  } catch {
    return null;
  }
}
