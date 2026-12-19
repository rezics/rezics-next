import type { Content } from '@rezics/vault';
import { setup } from './messages';

export type AuthenticatorSetup = Required<Pick<Content, 'title' | 'username' | 'secret' | 'otp'>>;
export const defaultOtp: AuthenticatorSetup['otp'] = { algorithm: 'SHA1', digits: 6, period: 30 };

const options = new Set(['secret', 'issuer', 'algorithm', 'digits', 'period']);
const controls = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u;

function base32(raw: string) {
  if (!/^[a-zA-Z2-7]+=*$/.test(raw)) return;
  const key = raw.replace(/=+$/, '').toUpperCase();
  if (raw.length !== key.length && raw.length !== Math.ceil(key.length / 8) * 8) return;
  // Reject incomplete bytes and nonzero unused bits, even if a decoder would silently drop them.
  const unused = (key.length * 5) % 8;
  const last = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(key.at(-1)!);
  if (unused >= 5 || (last & ((1 << unused) - 1)) !== 0) return;
  return key;
}

// Parse locally and return only fixed diagnostics. The full link belongs to the transient input.
export function readSetupLink(input: string): AuthenticatorSetup | string {
  const raw = input.trim();
  const match = /^otpauth:\/\/totp\/([^/?#]+)\?([^#]+)$/i.exec(raw);
  if (!match || controls.test(raw)) return setup.invalid;
  const params = new Map<string, string>();
  let label: string;
  try {
    label = decodeURIComponent(match[1]!);
    for (const part of match[2]!.split('&')) {
      const split = part.indexOf('=');
      if (split <= 0) return setup.invalid;
      const name = decodeURIComponent(part.slice(0, split));
      if (!options.has(name) || params.has(name)) return setup.options;
      const value = decodeURIComponent(part.slice(split + 1).replaceAll('+', ' '));
      if (controls.test(value)) return setup.invalid;
      params.set(name, value);
    }
  } catch {
    return setup.invalid;
  }

  const labels = label.split(':').map((part) => part.trim());
  if (controls.test(label) || labels.length > 2 || labels.some((part) => !part)) return setup.label;
  const username = labels.at(-1)!;
  const prefix = labels.length === 2 ? labels[0] : undefined;
  const issuer = params.get('issuer')?.trim();
  if (issuer === '' || issuer?.includes(':') || (prefix && issuer && prefix !== issuer)) return setup.issuer;

  const secret = base32(params.get('secret') ?? '');
  if (!secret) return setup.key;
  const method = params.get('algorithm') ?? defaultOtp.algorithm;
  const algorithm = method.toUpperCase();
  const digits = params.get('digits') ?? String(defaultOtp.digits);
  const period = params.get('period') ?? String(defaultOtp.period);
  if (!/^[a-z0-9]+$/i.test(method) || (algorithm !== 'SHA1' && algorithm !== 'SHA256' && algorithm !== 'SHA512'))
    return setup.algorithm;
  if (digits !== '6' && digits !== '8') return setup.digits;
  if (!/^[1-9][0-9]*$/.test(period) || !Number.isSafeInteger(Number(period))) return setup.period;
  return {
    title: issuer ?? prefix ?? username,
    username,
    secret,
    otp: { algorithm, digits: digits === '8' ? 8 : 6, period: Number(period) },
  };
}
