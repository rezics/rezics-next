import { createHmac } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { serializeCookie } from 'better-call';

type Saved = { id: string; cookie: string };
const capacity = 4;

// Only explicitly retained, already signed native session cookies can be selected.
// No email, password, new session token or renewed authentication time is issued.
export function browserAccounts(issuer: string, secret: string) {
  const secure = issuer.startsWith('https:');
  const name = (secure ? '__Host-' : '') + 'rezics-accounts';
  const key = createHmac('sha256', secret).update('rezics-browser-accounts-v1').digest();
  function pair(headers: Headers, cookieName: string) {
    const found = (headers.get('cookie') ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.startsWith(cookieName + '='));
    return found.length === 1 ? found[0] : undefined;
  }
  async function read(headers: Headers): Promise<Saved[]> {
    const value = pair(headers, name)?.slice(name.length + 1);
    if (!value || value.length > 3800) return [];
    try {
      const { payload } = await jwtDecrypt(value, key, {
        issuer,
        requiredClaims: ['exp'],
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      });
      if (Array.isArray(payload.saved) && payload.saved.length <= capacity) return payload.saved as Saved[];
    } catch {
      // An expired or unreadable chooser has no authority over the active login.
    }
    return [];
  }
  async function write(saved: Saved[]) {
    const value = await new EncryptJWT({ saved: saved.slice(0, capacity) })
      .setIssuer(issuer)
      .setExpirationTime('7d')
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .encrypt(key);
    if (value.length > 3800) throw new Error('Account chooser is full');
    return serializeCookie(name, value, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure,
      maxAge: saved.length ? 7 * 86400 : 0,
    });
  }
  return { pair, read, write, capacity, present: (headers: Headers) => Boolean(pair(headers, name)) };
}
