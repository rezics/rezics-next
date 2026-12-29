import { expect, test } from 'bun:test';
import { telegramCallback, telegramCode } from '../../src/accounts/external-identities/callback.server';

test('Telegram callbacks keep proof out of the document and require the initiating tab state', () => {
  const page = 'https://web.example/en/external-identities';
  const redirect = telegramCallback(new URL(page + '?state=first.tab&code=opaque%2Bvalue&next=elsewhere'))!;
  expect(redirect.status).toBe(303);
  expect(redirect.headers.get('location')).toBe('/en/external-identities?telegram=return');
  expect(redirect.headers.get('referrer-policy')).toBe('no-referrer');
  const handoff = redirect.headers.get('set-cookie')!;
  expect(handoff).toContain('HttpOnly; Secure; SameSite=Lax');
  const request = new Request(page, { headers: { cookie: handoff.split(';')[0]! } });
  expect(telegramCode(request, 'second.tab')).toBeNull();
  expect(telegramCode(request, 'first.tab')?.code).toBe('opaque+value');
  expect(telegramCode(request, 'first.tab')?.clear).toContain('Max-Age=0');
  for (const extra of ['&state=different', '&code=again', '&error=denied']) {
    const invalid = telegramCallback(new URL(page + '?state=first.tab&code=opaque' + extra))!;
    expect(invalid.headers.get('set-cookie')).toContain('Max-Age=0');
  }
  expect(telegramCallback(new URL(page + '?telegram=return'))).toBeUndefined();
  expect(telegramCallback(new URL('https://web.example/auth/callback?state=a&code=b'))).toBeUndefined();
});
