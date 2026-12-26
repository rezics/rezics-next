import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Environment } from './catalogue.ts';

function key() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const metadata = { kid: randomUUID(), alg: 'ES256', use: 'sig' };
  return {
    private: JSON.stringify({ ...privateKey.export({ format: 'jwk' }), ...metadata }),
    public: JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), ...metadata }] }),
  };
}
const secret = () => randomBytes(32).toString('base64url');

// Local files only. In particular, rerunning init cannot silently rotate a live issuer or a journal.
export function initialize(root: string, environment: Environment, domain: string, context = 'default') {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || (domain === 'rezics.com') !== (environment === 'production'))
    throw Error('Choose a separate staging domain. Production uses rezics.com.');
  mkdirSync(dirname(root), { recursive: true, mode: 0o700 });
  mkdirSync(root, { mode: 0o700 });
  function file(name: string, values: Record<string, string>) {
    const content = name.endsWith('.json')
      ? JSON.stringify(values, null, 2)
      : Object.entries(values)
          .map(([key, value]) => key + '=' + value)
          .join('\n');
    writeFileSync(join(root, name), content + '\n', { mode: 0o600, flag: 'wx' });
  }
  const db = {
    POSTGRES_PASSWORD: secret(),
    ACCOUNT_PASSWORD: secret(),
    PLATFORM_PASSWORD: secret(),
    KERNEL_PASSWORD: secret(),
    VAULT_PASSWORD: secret(),
  };
  const connection = (name: string, password: string) =>
    'postgres://' + name + ':' + password + '@database:5432/' + name + '?sslmode=disable';
  const DATABASE_URL = connection('platform', db.PLATFORM_PASSWORD);
  const AUTH_DATABASE_URL = connection('account', db.ACCOUNT_PASSWORD);
  const AUTH_ISSUER = 'https://auth.' + domain;
  const AUTH_AUDIENCE = 'https://api.' + domain;
  const VAULT_ORIGIN = 'https://vault.' + domain;
  const VAULT_SYNC_ORIGIN = 'https://vault-api.' + domain;
  const identity = { AUTH_ISSUER, AUTH_AUDIENCE, AUTH_JWKS_URL: AUTH_ISSUER + '/.well-known/jwks.json' };
  const KERNEL_RECEIPT_KEYS = '1:' + secret();
  const account = {
    DATABASE_URL,
    KERNEL_RECEIPT_KEYS,
    KERNEL_ROUTE_KEY: secret(),
    KERNEL_SESSION_KEYS: '1:' + secret(),
    KERNEL_WRITE_RATE_SECRET: secret(),
  };
  const vault = key();
  const access = { VAULT_ACCESS_SECRET: secret() };
  const session = { VAULT_SESSION_SECRET: secret() };
  const hosted = {
    ...access,
    ...session,
    VAULT_SESSION_ORIGIN: 'http://account-api:8083',
    VAULT_ACCESS_ORIGIN: 'http://platform:8080',
    VAULT_PAIRING_SECRET: secret(),
  };
  file('config.json', { domain, context, configRevision: '1' });
  file('database.env', db);
  file('account-api.env', {
    ...account,
    ...identity,
    ...session,
    AUTH_DATABASE_URL,
    AUTH_SIGNING_JWK: key().private,
    AUTH_SECRET: secret(),
    AUTH_STAGING_KEY: secret(),
    VAULT_ORIGIN,
    VAULT_PUBLIC_JWKS: vault.public,
    AUTH_MAIL_FROM: '',
    RESEND_API_KEY: '',
    TURNSTILE_SECRET_KEY: '',
  });
  file('account-web.json', {
    KERNEL_ORIGIN: AUTH_AUDIENCE,
    AUTH_SECURITY_SCOPE_CONFIGURATION: '',
    PRIVACY_CONTACT_URL: '',
    TURNSTILE_SITE_KEY: '',
  });
  file('platform.env', { DATABASE_URL, ...access, VAULT_ACCESS_ENABLED: 'false' });
  file('governor.env', { DATABASE_URL, KERNEL_RECEIPT_KEYS, ...identity });
  file('vault-sync.env', {
    VAULT_RECOVERY_KEY: secret(),
    VAULT_AUTHORITY_KEY: secret(),
    ...hosted,
    DATABASE_URL: connection('vault', db.VAULT_PASSWORD),
    VAULT_WEBSITE: VAULT_ORIGIN,
    VAULT_ORIGINS: VAULT_ORIGIN,
  });
  file('vault-web.env', { ...hosted, AUTH_ISSUER, VAULT_ORIGIN, VAULT_SYNC_ORIGIN, VAULT_CLIENT_KEY: vault.private });
  console.log(
    'Created a private profile with Vault disabled. Complete provider settings before deploying. Follow the selected environment runbook.',
  );
}
