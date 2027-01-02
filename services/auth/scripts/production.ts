/** Standalone Account origin. No local credentials, fixture clients or Kernel listener. */
import { Pool } from 'pg';
import type { JWK } from 'jose';
import {
  AUTH_MANAGEMENT_SCOPES,
  AUTH_PAGE_OPERATION_SCOPES,
  AUTH_READING_PREVIEW_SCOPES,
  DEVICE_STATUS_PATH,
  MAX_CONSENTED_SCOPES,
  PLATFORM_ADMIN_PROFILE,
  securityScopeLimit,
} from '@rezics/auth-contract';
import type { AuthService, AuthServiceOptions, PublicJwks } from '../src/index.ts';
import { issuerOrigin } from '../src/issuer.ts';
import { hostedWebsiteEndpoints } from '../src/website-origins.ts';
import { withAuthTransport } from '../src/rate-limit.ts';
import { sanitizedClientIp } from '../src/turnstile.ts';
import { mountedWebsiteConfiguration, registerCatalogueReview, registerUsageReviewers } from './website-composition.ts';
import { accessActionCatalogue, declaredAccountActions } from '../../kernel/src/access/action-declarations.ts';
import { vaultGrantorRegistration } from '../../kernel/scripts/vault-grantor.ts';

class ConfigurationError extends Error {}

function required(name: string) {
  const value = process.env[name];
  if (!value || value.trim() !== value) throw new ConfigurationError(name);
  return value;
}

function configured<T>(name: string, parse: (value: string) => T) {
  try {
    return parse(required(name));
  } catch {
    throw new ConfigurationError(name);
  }
}

function origin(value: string) {
  const url = issuerOrigin(value);
  if (url.protocol !== 'https:') throw new Error();
  return url.origin;
}

function databaseUrl(value: string) {
  const url = new URL(value);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length < 2 ||
    url.hash ||
    ['host', 'hostaddr', 'port', 'database', 'dbname', 'service', 'options'].some((key) => url.searchParams.has(key))
  )
    throw new Error();
  return url;
}

function databases() {
  const kernel = configured('DATABASE_URL', databaseUrl);
  const auth = configured('AUTH_DATABASE_URL', databaseUrl);
  const identity = (url: URL) => `${url.hostname}:${url.port || '5432'}${decodeURIComponent(url.pathname)}`;
  if (identity(auth) === identity(kernel)) throw new ConfigurationError('AUTH_DATABASE_URL');
  return { kernel: kernel.href, auth: auth.href };
}

function publicJwks(value: string): PublicJwks {
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed?.keys) || !parsed.keys.length || parsed.keys.some((key: JWK) => 'd' in key))
    throw new Error();
  // Native registration validates the complete public keys before writing the client.
  return parsed;
}

function recoveryDelivery(): NonNullable<AuthServiceOptions['recoveryDelivery']> {
  const from = required('AUTH_MAIL_FROM');
  const cloud = process.env.CLOUDFLARE_EMAIL_API_TOKEN !== undefined || process.env.CLOUDFLARE_ACCOUNT_ID !== undefined;
  const apiKey = required(cloud ? 'CLOUDFLARE_EMAIL_API_TOKEN' : 'RESEND_API_KEY');
  const account = cloud ? required('CLOUDFLARE_ACCOUNT_ID') : '';
  if (cloud && (!/^[a-f0-9]{32}$/.test(account) || process.env.RESEND_API_KEY))
    throw new ConfigurationError('mail transport');
  const endpoint = cloud
    ? 'https://api.cloudflare.com/client/v4/accounts/' + account + '/email/sending/send'
    : 'https://api.resend.com/emails';
  return {
    async deliver({ deliveryId, email, url, expiresAt, purpose, token }) {
      const hold = purpose === 'recovery-hold';
      const action =
        purpose === 'signup'
          ? 'create your account'
          : purpose === 'verify-contact'
            ? 'verify your email'
            : 'recover your account';
      const subject = hold
        ? 'REZICS account recovery requested'
        : purpose
          ? 'Your REZICS verification code'
          : 'Reset your REZICS password';
      const text = hold
        ? `Someone has requested replacement of your passkeys and trusted devices. Recovery is on hold until ${expiresAt.toUTCString()}. If this was not you, sign in and cancel recovery in Security.\n\n${url}`
        : purpose
          ? `Use this code to ${action} before ${expiresAt.toUTCString()}. Never share this code.\n\n${token}\n\nIf you did not request this, ignore this email.`
          : `Use this private link before ${expiresAt.toUTCString()} to reset your password.\n\n${url}\n\nIf you did not request this, you can ignore this email.`;
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(4500),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
          ...(!cloud && { 'idempotency-key': `auth-recovery/${deliveryId}` }),
        },
        body: JSON.stringify({
          from,
          to: cloud ? email : [email],
          subject,
          text,
        }),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new Error('Recovery delivery unavailable');
      }
      if (cloud) {
        const result = (await response.json()) as {
          success?: boolean;
          result?: { delivered?: string[]; queued?: string[] };
        };
        if (!result.success || !(result.result?.delivered?.includes(email) || result.result?.queued?.includes(email)))
          throw new Error('Recovery delivery unconfirmed');
      } else await response.body?.cancel().catch(() => {});
    },
  };
}

function privateListener() {
  if (
    process.env.AUTH_ACCESS_ISSUER === undefined &&
    process.env.AUTH_ACCESS_AUDIENCE === undefined &&
    process.env.AUTH_ACCESS_CLIENT_ID === undefined
  )
    return;
  const issuer = configured('AUTH_ACCESS_ISSUER', origin);
  return {
    issuer,
    jwksUrl: `${issuer}/cdn-cgi/access/certs`,
    audience: required('AUTH_ACCESS_AUDIENCE'),
    allowedServiceTokenIds: [required('AUTH_ACCESS_CLIENT_ID')],
  };
}

function enrollment() {
  const mode = process.env.AUTH_REGISTRATION_MODE ?? 'public';
  if (mode !== 'operator' && mode !== 'public') throw new ConfigurationError('AUTH_REGISTRATION_MODE');
  // A private installation has no public sign-up. Recovery stays unavailable until delivery is configured.
  return {
    ...(mode === 'public' && { turnstile: { secret: required('TURNSTILE_SECRET_KEY') } }),
    ...((mode === 'public' ||
      process.env.AUTH_MAIL_FROM ||
      process.env.RESEND_API_KEY ||
      process.env.CLOUDFLARE_EMAIL_API_TOKEN) && {
      recoveryDelivery: recoveryDelivery(),
    }),
  };
}

function websiteInstallation() {
  if (process.env.SITE_ORIGINS === undefined && process.env.WEBSITE_PUBLIC_JWKS === undefined) return;
  const endpoints = configured('SITE_ORIGINS', hostedWebsiteEndpoints);
  return { ...endpoints, publicJwks: configured('WEBSITE_PUBLIC_JWKS', publicJwks) };
}

function settings() {
  const issuer = configured('AUTH_ISSUER', origin);
  const audience = configured('AUTH_AUDIENCE', origin);
  const secret = required('AUTH_SECRET');
  if (secret.length < 32) throw new ConfigurationError('AUTH_SECRET');
  const signing = configured('AUTH_SIGNING_JWK', (value) => {
    const key: JWK = JSON.parse(value);
    if (!key.kid || !key.d) throw new Error();
    return { activeKid: key.kid, privateKeys: [key] };
  });
  const stagingKey = configured('AUTH_STAGING_KEY', (value) => {
    const key = Buffer.from(value, 'base64url');
    if (key.byteLength !== 32 || key.toString('base64url') !== value || value === secret) throw new Error();
    return key;
  });
  const vault =
    process.env.VAULT_ORIGIN === undefined && process.env.VAULT_PUBLIC_JWKS === undefined
      ? undefined
      : {
          origin: configured('VAULT_ORIGIN', origin),
          publicJwks: configured('VAULT_PUBLIC_JWKS', publicJwks),
        };
  const website = websiteInstallation();
  if (website?.origins.includes(issuer)) throw new ConfigurationError('SITE_ORIGINS');
  if (vault && (website?.origins.includes(vault.origin) || vault.origin === issuer))
    throw new ConfigurationError('VAULT_ORIGIN');
  // A compromised backend key must never authenticate the other client or sign issuer tokens.
  const identities = new Set(signing.privateKeys.map((key) => JSON.stringify([key.x, key.y])));
  for (const client of [website, vault]) {
    for (const key of client?.publicJwks.keys ?? []) {
      const identity = JSON.stringify([key.x, key.y]);
      if (identities.has(identity)) throw new ConfigurationError('reused signing key');
      identities.add(identity);
    }
  }
  const libraryOrigin =
    process.env.AUTH_LIBRARY_ORIGIN === undefined ? undefined : configured('AUTH_LIBRARY_ORIGIN', origin);
  if (libraryOrigin && (!website || libraryOrigin !== audience)) throw new ConfigurationError('AUTH_LIBRARY_ORIGIN');
  const vaultSessionSecret =
    process.env.VAULT_SESSION_SECRET === undefined
      ? undefined
      : configured('VAULT_SESSION_SECRET', (value) => {
          if (!vault || value.length !== 43 || Buffer.from(value, 'base64url').toString('base64url') !== value)
            throw new Error();
          return value;
        });
  const privateConsent = privateListener();
  return {
    vault,
    website,
    libraryOrigin,
    host: {
      issuer,
      audience,
      // Provision and serve replace one another on the same Account replica.
      executorId: process.env.AUTH_EXECUTOR_ID ?? 'account-origin',
      secret,
      stagingKey,
      signing,
      ...(vaultSessionSecret && { vaultSessionSecret }),
      installedWebClients: { vault: !!vault, website: !!website },
      ...enrollment(),
      ...(privateConsent && { privateConsent }),
    },
  };
}

/** Load the same native modules for serving and the offline image check. No settings, pools or listeners. */
export async function loadAccountModules() {
  await import('reylo/register');
  const [
    auth,
    { createAccess },
    { createNativeAccountBindings },
    { installAccountRuntime, startAccountMaintenance },
    { remoteConnectLibrary },
  ] = await Promise.all([
    import('../src/index.ts'),
    import('../../kernel/src/access/factory.ts'),
    import('../../kernel/src/access/native-account-bindings.ts'),
    import('../../kernel/src/composition/account-runtime.ts'),
    import('../../kernel/src/access/connect-reading.ts'),
  ]);
  return {
    auth,
    createAccess,
    createNativeAccountBindings,
    installAccountRuntime,
    startAccountMaintenance,
    remoteConnectLibrary,
  };
}

async function run() {
  if (process.env.NODE_ENV !== 'production') throw new ConfigurationError('NODE_ENV');
  const mode = process.argv[2] ?? 'serve';
  if (mode === 'migrate' || mode === 'ledger') {
    const store = process.argv[3];
    if (process.argv.length > 4 || (store !== undefined && store !== 'platform' && store !== 'auth'))
      throw new ConfigurationError('migration store (platform or auth)');
    const urls = databases();
    const kernel = await import('../../kernel/scripts/migrations.ts');
    if (mode === 'ledger') {
      if (!store) throw new ConfigurationError('missing migration store');
      const url = store === 'auth' ? urls.auth : urls.kernel;
      console.log(JSON.stringify(await kernel.migrationLedger(url, store)));
      return;
    }
    if (store !== 'auth') await kernel.migratePlatform(urls.kernel);
    if (store !== 'platform') {
      const auth = await import('./migrations.ts');
      auth.migrateExisting(urls.auth);
    }
    return;
  }
  if (process.argv.length > 3 || !['serve', 'bindings', 'provision'].includes(mode))
    throw new ConfigurationError('command (serve, migrate, ledger, bindings or provision)');

  const inference = process.env.AUTH_ECONOMY_INFERENCE;
  if (inference !== undefined && inference !== 'hosted' && inference !== 'recovery')
    throw new ConfigurationError('AUTH_ECONOMY_INFERENCE');
  const catalogue = declaredAccountActions(inference);
  const actions = accessActionCatalogue(catalogue);
  const privateActions = [
    ...Object.values(AUTH_MANAGEMENT_SCOPES).flat(),
    ...Object.values(AUTH_PAGE_OPERATION_SCOPES).flat(),
    ...PLATFORM_ADMIN_PROFILE.scope,
    ...vaultGrantorRegistration.scopes,
  ];
  if (actions.size > MAX_CONSENTED_SCOPES || privateActions.some((name) => actions.get(name)?.anonymous !== false))
    throw new ConfigurationError('Account action declarations');
  const website = mountedWebsiteConfiguration(catalogue);
  if (mode === 'bindings') {
    console.log(
      JSON.stringify({
        AUTH_SECURITY_SCOPE_CONFIGURATION: 'catalogue:' + securityScopeLimit(actions.keys()),
        WEBSITE_SCOPES: website.WEBSITE_SCOPES,
        SITE_ORIGINS: websiteInstallation()?.SITE_ORIGINS ?? '',
      }),
    );
    return;
  }

  const production = { ...settings(), urls: databases() };
  if (production.libraryOrigin && AUTH_READING_PREVIEW_SCOPES.some((name) => !catalogue.has(name)))
    throw new ConfigurationError('Library action declarations');
  const {
    auth,
    createAccess,
    createNativeAccountBindings,
    installAccountRuntime,
    startAccountMaintenance,
    remoteConnectLibrary,
  } = await loadAccountModules();
  let service: AuthService;
  const jwksUrl = production.host.issuer + '/.well-known/jwks.json';
  const verifier = {
    issuer: production.host.issuer,
    audience: production.host.audience,
    jwksUrl,
    fetch: (url: string | URL, init?: RequestInit) => {
      if (String(url) !== jwksUrl) throw new Error('Unrecognized JWKS endpoint');
      return service.handler(new Request(jwksUrl, init));
    },
    deviceStatusFetch(request: Request) {
      if (request.url !== production.host.issuer + DEVICE_STATUS_PATH || request.method !== 'POST')
        throw new Error('Unrecognized device status endpoint');
      return service.handler(request);
    },
  };
  const kernelPool = new Pool({ connectionString: production.urls.kernel, connectionTimeoutMillis: 5000 });
  let stopAuth: (() => Promise<void>) | undefined;
  let maintenance: ReturnType<typeof startAccountMaintenance> | undefined;
  let publicServer: ReturnType<typeof Bun.serve> | undefined;
  let privateServer: ReturnType<typeof Bun.serve> | undefined;
  let vaultServer: ReturnType<typeof Bun.serve> | undefined;
  const shutdown = new AbortController();
  const stop = () => shutdown.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    const { routeKey, tokens } = await installAccountRuntime(kernelPool);
    const database = new Pool({ connectionString: production.urls.auth, connectionTimeoutMillis: 5000 });
    stopAuth = async () => {
      if (!database.ending && !database.ended) await database.end();
    };
    const access = createAccess({ actions, auth: verifier });
    const bindings = createNativeAccountBindings({
      ...(production.libraryOrigin && {
        connectLibrary: remoteConnectLibrary(production.libraryOrigin, production.host.audience),
      }),
      pool: kernelPool,
      actions,
      access,
      routeKey,
      referenceKeys: tokens,
      auth: () => service,
      proofs: {
        workflow: auth.createNativeWorkflowProofPorts({ database }),
        provisioning: auth.createProvisioningEvidenceVerifier({ database }),
        barriers: auth.createBarrierProofVerifier({ database }),
        emailChange: auth.createEmailChangeProofVerifier(database, production.host.secret),
        recoveryEvidence: auth.createRecoveryEstablishmentVerifier({ database }).resolve,
      },
    });
    const { socialProvidersFromEnv } = await import('../src/social-providers.ts');
    const host = await auth.createAuthHost({
      ...production.host,
      social: socialProvidersFromEnv(process.env, production.host.issuer),
      database,
      handleSignals: false,
      siteActions: actions,
      access: bindings.workflowPorts,
      trustedAccess: bindings.trustedAccess,
      accountOperations: bindings.accountOperations,
      accountManagementReads: bindings.accountManagementReads,
    });
    stopAuth = host.stop;
    service = host.service;
    await registerUsageReviewers(service, catalogue);
    await registerCatalogueReview(service, catalogue, process.env.AUTH_CATALOGUE_REVIEW, production.host, async () => {
      const { withManagementReadSnapshot } = await import('../../kernel/src/access/management-read-connection.ts');
      const { deadlineFor } = await import('../../kernel/src/request/deadline.ts');
      const { default: store } = await import('../../kernel/src/access/catalogue-review-installation.sql');
      return withManagementReadSnapshot(kernelPool, deadlineFor(5_000), (client) => store.run(client, {}));
    });
    if (production.vault) {
      await service.internal.registerVaultClient(production.vault);
      await service.internal.registerClient(vaultGrantorRegistration);
    }
    if (production.website) {
      await service.internal.registerWebsiteClient({
        publicJwks: production.website.publicJwks,
        ...production.website.registration,
        scopes: website.scopes,
      });
    }
    await host.start();
    if (shutdown.signal.aborted) return;
    if (mode === 'provision') {
      // Run on a trusted operator host before serving traffic. No privileged HTTP route or first-user inference.
      if (process.stdin.isTTY) throw new ConfigurationError('private registration input');
      const input = JSON.parse(await Bun.stdin.text());
      const { HANDLE_CLAIM_PATTERN } = await import('../src/workflows.ts');
      const { REGISTRATION_EMAIL_MAX_LENGTH } = await import('../src/registration-page.ts');
      const limits = await service.registrationPasswordLimits();
      if (
        typeof input?.key !== 'string' ||
        !/^[a-zA-Z0-9_-]{16,128}$/.test(input.key) ||
        typeof input.handle !== 'string' ||
        !HANDLE_CLAIM_PATTERN.test(input.handle) ||
        typeof input.email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
        input.email.length > REGISTRATION_EMAIL_MAX_LENGTH ||
        typeof input.password !== 'string' ||
        input.password.length < limits.minLength ||
        input.password.length > limits.maxLength
      )
        throw new ConfigurationError('private registration input');
      const { key, handle, email, password } = input;
      const { accountId } = await host.workflows.register({ key, handle, email, password });
      console.log(JSON.stringify({ accountId }));
      return;
    }
    const failure = () =>
      Response.json(
        { error: 'unavailable' },
        {
          status: 503,
          headers: { 'cache-control': 'no-store' },
        },
      );
    if (host.privateConsentHandler)
      privateServer = Bun.serve({
        hostname: '0.0.0.0',
        port: 8081,
        fetch: host.privateConsentHandler,
        error: failure,
      });
    const vaultSessionPath = '/internal/vault/session';
    if (production.host.vaultSessionSecret)
      vaultServer = Bun.serve({
        hostname: '0.0.0.0',
        port: 8083,
        idleTimeout: 5,
        maxRequestBodySize: 4096,
        error: failure,
        fetch(request) {
          const url = new URL(request.url);
          if (request.method !== 'POST' || url.pathname !== vaultSessionPath || url.search)
            return new Response(null, { status: 404 });
          return service.handler(new Request(production.host.issuer + vaultSessionPath, request));
        },
      });
    const issuerHost = new URL(production.host.issuer).host;
    publicServer = Bun.serve({
      hostname: '0.0.0.0',
      port: 8080,
      idleTimeout: 60,
      error: failure,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname.startsWith('/internal/')) return new Response(null, { status: 404 });
        if (request.method === 'GET' && url.pathname === '/health') {
          const probe = { text: 'SELECT 1', query_timeout: 3000 };
          await Promise.all([database, kernelPool].map((pool) => pool.query(probe)));
          return Response.json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } });
        }
        // The TLS proxy preserves the public Host. Never derive an issuer from forwarded headers.
        if (url.host !== issuerHost) return new Response(null, { status: 421 });
        url.protocol = 'https:';
        const incoming = new Request(url, request);
        incoming.headers.delete('x-rezics-auth-peer');
        const peer = sanitizedClientIp(incoming);
        return peer ? withAuthTransport(peer, () => host.handler(incoming)) : host.handler(incoming);
      },
    });
    maintenance = startAccountMaintenance(kernelPool, { access, referenceKeys: tokens, sessions: host.workflows });
    console.info('Account origin ready');
    await new Promise<void>((resolve) => shutdown.signal.addEventListener('abort', () => resolve(), { once: true }));
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    try {
      await Promise.all([publicServer?.stop(), privateServer?.stop(), vaultServer?.stop()]);
    } finally {
      try {
        try {
          await maintenance?.stop();
        } finally {
          await stopAuth?.();
        }
      } finally {
        await kernelPool.end();
      }
    }
  }
}

if (import.meta.main) {
  try {
    await run();
  } catch (error) {
    // CLI failures can contain URLs, SQL parameters or provider bodies. Never log raw causes.
    console.error(
      error instanceof ConfigurationError
        ? `Invalid Account configuration (${error.message})`
        : 'Account startup failed',
    );
    process.exitCode = 1;
  }
}
