import { expect, test } from 'bun:test';
import { readSetupLink } from '../src/authenticator';
import { setup } from '../src/messages';

test('TOTP labels preserve literal pluses and decode the issuer independently from query parameters', () => {
  expect(
    readSetupLink('otpauth://totp/Vault%20Demo%3Auser+tag%40example.org?issuer=Vault+Demo&secret=mzxw6ytb'),
  ).toEqual({
    title: 'Vault Demo',
    username: 'user+tag@example.org',
    secret: 'MZXW6YTB',
    otp: { algorithm: 'SHA1', digits: 6, period: 30 },
  });
});

test('ambiguous setup links fail without returning any pasted value', () => {
  const base = 'otpauth://totp/Demo:test?secret=MZXW6YTB';
  expect(readSetupLink(base + '&%73ecret=MY')).toBe(setup.options);
  expect(readSetupLink(base + '&issuer=Other')).toBe(setup.issuer);
  expect(readSetupLink(base + '&issuer=%FF')).toBe(setup.invalid);
  expect(readSetupLink(base + '&period=30.5')).toBe(setup.period);
  expect(readSetupLink(base + '&digits=06')).toBe(setup.digits);
  expect(readSetupLink(base + '&algorithm=SHA384')).toBe(setup.algorithm);
});

test('Base32 setup rejects truncated bytes, nonzero unused bits and invalid padding', () => {
  const base = 'otpauth://totp/test?secret=';
  for (const key of ['M', 'MZ', 'MY=', 'M0', 'MY===a']) expect(readSetupLink(base + key)).toBe(setup.key);
  expect(readSetupLink(base + 'MY%3D%3D%3D%3D%3D%3D')).toMatchObject({ secret: 'MY' });
});
