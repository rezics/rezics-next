import { routedId } from '../identity-lookup';

export const pairingStorageKey = 'rezics:publishing:pairing';
export const pairingPrefix = 'publishing?';
export type Pairing = { bot: string; pairing: string };
export function parsePairing(fragment: string): Pairing | null {
  if (!fragment.startsWith(pairingPrefix) || fragment.length > 160) return null;
  const fields = new URLSearchParams(fragment.slice(pairingPrefix.length));
  const bot = fields.get('bot');
  const pairing = fields.get('pairing');
  return fields.size === 2 && routedId(bot) && pairing && /^[A-Za-z0-9_-]{43}$/.test(pairing) ? { bot, pairing } : null;
}

/** A signed-out document keeps the private fragment in this tab for one return from sign-in. */
export function takePairing(fragment: string, now: number) {
  let value = fragment;
  try {
    const stored = sessionStorage.getItem(pairingStorageKey);
    sessionStorage.removeItem(pairingStorageKey);
    if (stored && fragment === 'publishing') {
      const { hash, expires } = JSON.parse(stored);
      if (typeof hash === 'string' && typeof expires === 'number' && expires > now && expires <= now + 900_000)
        value = hash;
    }
  } catch {
    // A direct private link still works when browser storage is unavailable.
  }
  return value.startsWith(pairingPrefix) ? (parsePairing(value) ?? 'invalid') : null;
}
