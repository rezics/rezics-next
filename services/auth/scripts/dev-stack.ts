/** Explicit loopback-only development composition. Never imported by production entrypoints. */
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, mkdtemp, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { Pool } from 'pg';
import { exportJWK, generateKeyPair, type JWK } from 'jose';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID,
  DEVICE_STATUS_PATH,
  LIBRARY_DEVICE_SCOPES,
  securityScopeLimit,
} from '@rezics/auth-contract';
import { bundledRelease, bundledDigest } from '@rezics/definitions/bundled';
import { booksPilotAuthorScopes } from './books-pilot.ts';
import { migrate } from './database.ts';
import { mountedWebsiteConfiguration, registerUsageReviewers } from './website-composition.ts';
import { catalogueWebOutputEnv } from '../../../apps/web/scripts/bundled-web-startup.ts';
import { catalogueLocaleModules } from '../../../apps/web/scripts/paraglide-vite.ts';
import { websiteWorkerScopes } from '../../../apps/web/scripts/website-configuration.ts';
import {
  CATALOGUE_IMPORTER_SCOPES,
  createAccountTokenProvider,
  SHOWCASE_IMPORTER_SCOPES,
} from '../../importer/src/api/credentials.ts';
import { parseWalkSelection, reviewedWalkProbe } from '../../importer/src/dev-fixtures/walk/imports-walk-selection.ts';
import { DEVELOPMENT_SHOWCASE_SCOPES } from '../../../scripts/datasets/showcase-community.ts';
import { developmentCollectionScopes } from '../../../scripts/datasets/development-showcase.ts';
import { developmentPersonalListScopes } from '../../importer/src/dev-fixtures/showcase/showcase-personal-list.ts';
import type { StackSlot } from '../../../scripts/stack-lease.ts';
import { mainCheckout, walkAcceptanceId, walkStackAdmitted } from '../../../scripts/stack-run.ts';
import {
  logWebStartupMemory,
  webStartupMemoryAdmitted,
  webStartupMemoryOptIn,
} from '../../../apps/web/tests/native/native-memory.ts';
import {
  ownerProcessIdentity,
  runDocker,
  retainOriginalAndCleanupFailure,
} from '../../../scripts/compiler-database.ts';
import {
  admitWalkStack,
  catalogueWalkRouteKey,
  firstRedactedDiagnostic,
  issuerJwksUrl,
  SEED_JOURNAL_IDENTITY_FILE,
  seedJournalDatabaseIdentity,
  seedJournalsNameDifferentDatabase,
  stackPhaseLine,
  stackStartPlan,
  walkCommerceProviderEnvironment,
  startSeededWalkFrontends,
  walkProcessEnvironment,
  walkPublishedPortAllocated,
  walkStackLimit,
  walkStackLogPath,
  walkSubjectReadReason,
  SEEDED_WEB_READY_PATH,
  WALK_READY_DEADLINE_MS,
  walkStackNames,
  walkStackPorts,
  WALK_DOCKER_REMOVE_MS,
  stopSpawned,
  waitUntilWalkReady,
  walkStackPortsAvailable,
  type WalkNames,
} from '../../../scripts/walk-stack.ts';
import { localJwksTransport } from '../../kernel/src/access/membership-work-config.ts';
import {
  importCatalogueLinkTraceEnabled,
  importCatalogueLinkTraceLines,
} from '../../kernel/src/semantic/import-catalogue-link-trace.ts';
import type { AuthBoundKernelWorker } from '../../kernel/src/composition/work-auth-host.ts';
import {
  developmentDatabaseUrl,
  developmentNativeWebsite,
  disposeDevelopmentNative,
  nativePhase,
  prepareDevelopmentNative,
  withDevelopmentDatabase,
} from './dev-stack-native.ts';
import { StackFixtureLifetime } from './dev-stack-lifetime.ts';
import { localStackEmailChangeDelivery } from './dev-email-change-delivery.ts';

export const root = resolve(import.meta.dir, '../../..');

// Read private developer files in the Auth host only. Neither Vite nor a child process inherits these pairs.
async function developmentSocialProviders() {
  if (
    origins.issuer !== 'http://127.0.0.1:4200' ||
    process.env.REZICS_WALK_STACK_SLOT ||
    process.env.NODE_ENV === 'test'
  )
    return undefined;
  const { socialProvidersFromEnv, socialProviderNames } = await import('../src/social-providers.ts');
  const checkout = mainCheckout(root);
  if (!checkout) return undefined;
  const credentials: Record<string, string> = {};
  for (const provider of socialProviderNames) {
    const file = resolve(checkout, '.temp/.vault/oauth/dev', provider + '.env');
    const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!info) continue;
    if (!info.isFile() || info.mode & 0o077) throw new Error('OAuth credentials require a private file');
    const values = parseEnv(await readFile(file, 'utf8'));
    for (const suffix of ['ID', 'SECRET']) {
      const name = 'AUTH_' + provider.toUpperCase() + '_CLIENT_' + suffix;
      if (!values[name]) throw new Error('Incomplete local OAuth configuration for ' + provider);
      credentials[name] = values[name];
    }
  }
  return socialProvidersFromEnv(credentials, origins.issuer);
}

const state = resolve(root, '.temp/local-stack');
const LOCAL_MEDIA_SOURCE_HOST = 'lain.bgm.tv';
const CONTENT_R2_VARIABLES = [
  'CONTENT_R2_ENDPOINT',
  'CONTENT_R2_BUCKET',
  'CONTENT_R2_ACCESS_KEY_ID',
  'CONTENT_R2_SECRET_ACCESS_KEY',
] as const;
function localOrigin(variable: string, fallback: string): string {
  const value = process.env[variable];
  if (value === undefined) return fallback;
  const url = new URL(value);
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  )
    throw new Error(`${variable} must be an unauthenticated loopback HTTP origin`);
  return url.origin;
}

function localPort(origin: string): number {
  const url = new URL(origin);
  return Number(url.port || '80');
}

export const origins = {
  web: localOrigin('REZICS_LOCAL_STACK_WEB_ORIGIN', 'http://127.0.0.1:3000'),
  issuer: localOrigin('REZICS_LOCAL_STACK_ISSUER_ORIGIN', 'http://127.0.0.1:4200'),
  native: localOrigin('REZICS_LOCAL_STACK_NATIVE_ORIGIN', 'http://127.0.0.1:3100'),
  kernel: localOrigin('REZICS_LOCAL_STACK_KERNEL_ORIGIN', 'http://127.0.0.1:4100'),
  audience: 'https://api.rezics.test',
};

/** Public JWKS identity is the issuer origin; native Auth is only the local transport. */
export function issuerPublicJwksUrl(issuer: string): string {
  return `${issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
}

/** Every process in an isolated stack uses the same issuer identity, including its port. */
export function developmentKernelBindings(
  selected: Pick<typeof origins, 'issuer' | 'audience' | 'kernel' | 'native'> = origins,
) {
  return {
    AUTH_ISSUER: selected.issuer,
    AUTH_AUDIENCE: selected.audience,
    AUTH_JWKS_URL: issuerPublicJwksUrl(selected.issuer),
    REZICS_LOCAL_STACK_NATIVE_ORIGIN: selected.native,
    KERNEL_HOSTNAME: '127.0.0.1',
    KERNEL_PORT: String(localPort(selected.kernel)),
  };
}

/** Trusted local composition: fetch only the configured issuer JWKS from native Auth. */
export function developmentJwksFetch(issuerJwksUrl: string, nativeOrigin: string) {
  const fetch = localJwksTransport(
    { REZICS_LOCAL_STACK_NATIVE_ORIGIN: nativeOrigin },
    {
      issuer: new URL(issuerJwksUrl).origin,
      audience: origins.audience,
      jwksUrl: issuerJwksUrl,
    },
  ).fetch;
  if (!fetch) throw new Error('development JWKS fetch requires a distinct native Auth origin');
  return fetch;
}

export function authSecurityScopeConfiguration(siteActions?: Iterable<string>): string {
  return siteActions === undefined ? 'native-no-catalogue' : `catalogue:${securityScopeLimit(siteActions)}`;
}

export function developmentAuthPageBindings(website: { AUTH_SECURITY_SCOPE_CONFIGURATION: string }) {
  return { AUTH_SECURITY_SCOPE_CONFIGURATION: website.AUTH_SECURITY_SCOPE_CONFIGURATION };
}

/** A supplied deployment artifact remains the registration and request ceiling for this stack. */
export function developmentWebsiteScopeConfiguration(
  mounted: { scopes: string[]; WEBSITE_SCOPES: string },
  environment: NodeJS.ProcessEnv = process.env,
): { scopes: string[]; WEBSITE_SCOPES: string; WEBSITE_CONFIGURATION_FILE?: string } {
  if (!environment.WEBSITE_CONFIGURATION_FILE) return mounted;
  // Web starts in apps/web; retain the selected artifact across that working-directory change.
  const WEBSITE_CONFIGURATION_FILE = resolve(root, environment.WEBSITE_CONFIGURATION_FILE);
  const WEBSITE_SCOPES = websiteWorkerScopes({ ...environment, WEBSITE_CONFIGURATION_FILE });
  return { scopes: WEBSITE_SCOPES.split(' '), WEBSITE_SCOPES, WEBSITE_CONFIGURATION_FILE };
}

/** Build the Web launch bindings from the same mounted website scope composition. */
export function developmentWebsiteBindings(
  keys: Pick<DevelopmentKeys, 'website'>,
  website: { scopes: readonly string[]; WEBSITE_CONFIGURATION_FILE?: string },
  deployment: { AUTH_MANAGEMENT_PAGE_ROUTES?: string | undefined } = {
    AUTH_MANAGEMENT_PAGE_ROUTES: process.env.AUTH_MANAGEMENT_PAGE_ROUTES,
  },
) {
  return {
    AUTH_ISSUER: origins.issuer,
    AUTH_MANAGEMENT_PAGE_ROUTES:
      deployment.AUTH_MANAGEMENT_PAGE_ROUTES ??
      JSON.stringify([
        '/account/rename',
        '/organizations/members',
        '/operators/transfer',
        '/organizations/delete',
        '/developers',
      ]),
    API_RESOURCE: origins.audience,
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: JSON.stringify(keys.website),
    WEBSITE_SCOPES: website.scopes.join(' '),
    ...(website.WEBSITE_CONFIGURATION_FILE ? { WEBSITE_CONFIGURATION_FILE: website.WEBSITE_CONFIGURATION_FILE } : {}),
    SITE_ORIGINS: origins.web,
    KERNEL_ORIGIN: origins.kernel,
  };
}

/** A purpose-bound server credential connects the site to the same local objects used by native workers. */
export function developmentMediaBindings(
  env: Readonly<Record<string, string | undefined>>,
  keys: Pick<DevelopmentKeys, 'secret'>,
): Readonly<Record<string, string>> {
  if (env.CONTENT_LOCAL_MEDIA_ROOT === undefined) return {};
  return {
    LOCAL_MEDIA_ORIGIN: origins.native,
    LOCAL_MEDIA_TOKEN: createHmac('sha256', keys.secret).update('local-content-media-transport').digest('hex'),
  };
}

/** Build the same mounted Kernel declarations used by the host; no request-time discovery. */
export async function developmentWebsiteConfiguration(env?: Record<string, string>) {
  const environment = env ?? (await kernelEnvironment());
  return await developmentNativeWebsite(environment, async () => {
    const [{ createKernelActionCatalogue }, { readConfig }, { accessActionCatalogue }, { bindEconomyTestFunding }] =
      await phase('native-imports', () =>
        Promise.all([
          import('../../kernel/src/http/kernel.ts'),
          import('../../kernel/src/server.ts'),
          import('../../kernel/src/access/index.ts'),
          import('../../kernel/src/composition/economy-test-funding.ts'),
        ]),
      );
    const config = await phase('catalogue-configuration', () => readConfig(environment));
    const pool = new Pool({ connectionString: config.databaseUrl });
    try {
      const { bindEconomyInference } = await import('../../kernel/src/composition/economy-inference-binding.ts');
      const inference = bindEconomyInference(pool, config);
      const economyTestFunding = bindEconomyTestFunding(pool, config, environment.NODE_ENV);
      const { bindGiveaways } = await import('../../kernel/src/composition/giveaways.ts');
      const { bindAssetShop } = await import('../../kernel/src/composition/asset-shop.ts');
      const giveaways = bindGiveaways(pool, config, environment.NODE_ENV);
      const assetShop = bindAssetShop(pool, config, environment.NODE_ENV);
      // The reusable projection is produced only by this real native mount, without compiling HTTP handlers.
      const catalogue = await phase('catalogue-native-mount', () =>
        createKernelActionCatalogue({
          pool,
          tokens: config.tokens,
          routeKey: config.routeKey,
          ...inference,
          ...(economyTestFunding === undefined ? {} : { economyTestFunding }),
          ...(giveaways === undefined ? {} : { giveaways }),
          ...(assetShop === undefined ? {} : { assetShop }),
          ...(config.inferenceProvider && { inferenceProvider: config.inferenceProvider }),
          ...(config.receiptKeys ? { receiptKeys: config.receiptKeys } : {}),
        }),
      );
      return await phase('catalogue-website-scopes', () => {
        const siteActions = accessActionCatalogue(catalogue);
        return {
          ...developmentWebsiteScopeConfiguration(mountedWebsiteConfiguration(catalogue)),
          AUTH_SECURITY_SCOPE_CONFIGURATION: authSecurityScopeConfiguration(siteActions.keys()),
        };
      });
    } finally {
      await phase('catalogue-pool-settlement', () => pool.end());
    }
  });
}

export const importerScopes = [...SHOWCASE_IMPORTER_SCOPES];
export const localClientIds = {
  importer: 'rezics-dev-importer',
  showcase: 'rezics-dev-showcase',
  semanticWalk: 'rezics-dev-semantic-walk',
  firstPublicWebGrantor: 'rezics-dev-first-public-web-grantor',
  deviceWalkGrantor: 'rezics-dev-device-walk-grantor',
} as const;
/** Exact native scopes for the first-public catalogue and static Zone walk. Grants remain ordinary Access. */
export function semanticWalkClientRegistration() {
  return {
    clientId: localClientIds.semanticWalk,
    firstParty: true,
    scopes: [
      'definitions:read',
      'subject:create',
      'subject:read',
      'statement:propose',
      'statement:delete',
      'statement:restore',
      'context:create',
      'context:read',
      'context:accept',
      'context:adopt',
      'zone:create',
      'zone:read',
      'zone:configure',
      'zone:publish',
      'zone:delete',
      'zone:restore',
      'moderation:takedown',
    ],
  };
}
const personaClient = localClientIds.importer;
const showcaseClient = localClientIds.showcase;

function importCatalogueWalk(env = process.env): boolean {
  return env.REZICS_WALK_IMPORT_CATALOGUE === '1';
}

export function catalogueWalkNeedsWeb(command: readonly string[], env = process.env): boolean {
  if (!importCatalogueWalk(env)) return false;
  const [executable, ...script] = command;
  const [entry, ...args] = script[0] === 'run' ? script.slice(1) : script;
  if (
    !executable ||
    (basename(executable) !== 'bun' && executable !== process.execPath) ||
    !entry ||
    resolve(entry) !== resolve(root, 'services/importer/src/dev-fixtures/walk/imports-public-journey.ts')
  )
    return true; // Other catalogue consumers may mount Web.
  return !reviewedWalkProbe(args) && parseWalkSelection(args).scope !== 'operators';
}

function ordinaryAuthWalk(): boolean {
  return process.env.REZICS_WALK_AUTH_FIXTURE === '1';
}

function deviceAuthorizationWalk(): boolean {
  return process.env.REZICS_WALK_DEVICE_AUTHORIZATION === '1';
}

export function firstPublicWebWalk(env = process.env): boolean {
  return env.REZICS_WALK_FIRST_PUBLIC_WEB === '1';
}

function developmentShowcaseWalk(): boolean {
  return !importCatalogueWalk() && !ordinaryAuthWalk() && !firstPublicWebWalk();
}

export const firstPublicWebOwnerActions = ['realm:create', 'zone:create'] as const;
const firstPublicWebExposureScopes = ['exposure:open', 'exposure:close'] as const;

export function firstPublicWebGrantorRegistration() {
  return {
    clientId: localClientIds.firstPublicWebGrantor,
    firstParty: true,
    mode: 'create-or-match' as const,
    scopes: ['access:grant', ...firstPublicWebOwnerActions, ...firstPublicWebExposureScopes],
  };
}

export function deviceWalkGrantorRegistration() {
  return {
    clientId: localClientIds.deviceWalkGrantor,
    firstParty: true,
    mode: 'create-or-match' as const,
    scopes: ['access:grant', 'gate:any'],
  };
}

function personaScopes() {
  const importer = firstPublicWebWalk()
    ? [...CATALOGUE_IMPORTER_SCOPES, ...firstPublicWebOwnerActions]
    : importerScopes;
  return [...new Set([...importer, 'account:manage', 'exposure:open', 'access:grant'])];
}

export function localShowcaseClientRegistration() {
  return {
    clientId: showcaseClient,
    firstParty: true,
    scopes: [
      ...new Set([...DEVELOPMENT_SHOWCASE_SCOPES, ...developmentCollectionScopes, ...developmentPersonalListScopes]),
    ],
  };
}
export type DevelopmentKeys = {
  secret: string;
  staging: string;
  signing: JWK;
  website: JWK;
  importer: JWK;
  password: string;
  /** Original immutable registration input after an authorized local password rotation. */
  bootstrapPassword?: string;
};

export function developmentRegistrationPassword(keys: DevelopmentKeys): string {
  return keys.bootstrapPassword ?? keys.password;
}

export function reusableCompletedExpiredPersonaId(
  row:
    | {
        account_id: string;
        handle: string;
        completed_at: Date | null;
        expired_at: Date | null;
        expires_at: Date;
      }
    | undefined,
  seededAccountId: string | undefined,
  now = Date.now(),
): string | undefined {
  if (
    !seededAccountId ||
    !row ||
    row.account_id !== seededAccountId ||
    row.handle !== 'developer' ||
    row.completed_at === null ||
    (row.expired_at === null && row.expires_at.getTime() > now)
  )
    return undefined;
  return row.account_id;
}

export async function readLocalDeveloperAccountId(directory = state): Promise<string | undefined> {
  let contents: string;
  try {
    contents = await readFile(resolve(directory, 'seed.env'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  const prefix = 'REZICS_DEV_PERSONA_ACCOUNT=';
  const line = contents.split(/\r?\n/).find((value) => value.startsWith(prefix));
  const accountId = line?.slice(prefix.length).trim();
  return accountId || undefined;
}

async function privateKey(): Promise<JWK> {
  const pair = await generateKeyPair('ES256', { extractable: true });
  return { ...(await exportJWK(pair.privateKey)), kid: randomUUID(), alg: 'ES256', use: 'sig' };
}
export function publicKey(key: JWK): JWK {
  const { d: _private, key_ops: _operations, ...publicPart } = key;
  return publicPart;
}
export async function privateFile(path: string, value: string) {
  try {
    if ((await readFile(path, 'utf8')) === value) {
      if (((await stat(path)).mode & 0o777) !== 0o600) await chmod(path, 0o600);
      return;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await writeFile(path, value, { mode: 0o600 });
  await chmod(path, 0o600);
}

async function snapshotPrivateFile(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Walk setup rewrites Kernel/Web local files onto slot ports; restore the caller's copies when the slot ends. */
async function restorePrivateFile(path: string, snapshot: string | undefined) {
  if (snapshot === undefined) await rm(path, { force: true });
  else await privateFile(path, snapshot);
}

/** Dotenv retains backslash-escaped quotes inside double quotes; JWK JSON must stay literal. */
export function developmentBindings(values: Record<string, string>): string {
  return (
    Object.entries(values)
      .map(([name, value]) => {
        if (/[\r\n']/.test(value)) throw new Error(`Invalid local binding ${name}`);
        return `${name}='${value}'`;
      })
      .join('\n') + '\n'
  );
}

/** Local API and worker defaults for Bangumi source media; explicit R2 stays the selected backend. */
export function developmentContentBindings(
  env: Readonly<Record<string, string | undefined>>,
  repository = root,
): Readonly<Record<string, string>> {
  const configuredR2 = CONTENT_R2_VARIABLES.filter((variable) => env[variable] !== undefined);
  if (configuredR2.length > 0 && configuredR2.length < CONTENT_R2_VARIABLES.length) {
    const missing = CONTENT_R2_VARIABLES.find((variable) => env[variable] === undefined)!;
    throw new Error(`Incomplete content storage configuration: ${missing}`);
  }

  const currentHosts = env.CONTENT_SOURCE_HOSTS;
  if (currentHosts === '') throw new Error('CONTENT_SOURCE_HOSTS');
  const hosts =
    currentHosts === undefined
      ? LOCAL_MEDIA_SOURCE_HOST
      : currentHosts.split(',').includes(LOCAL_MEDIA_SOURCE_HOST)
        ? currentHosts
        : `${currentHosts},${LOCAL_MEDIA_SOURCE_HOST}`;
  if (hosts.split(',').length > 100) throw new Error('CONTENT_SOURCE_HOSTS');
  const bindings: Record<string, string> = { CONTENT_SOURCE_HOSTS: hosts };
  if (configuredR2.length === CONTENT_R2_VARIABLES.length) {
    if (env.CONTENT_LOCAL_MEDIA_ROOT !== undefined) throw new Error('CONTENT_LOCAL_MEDIA_ROOT');
    return Object.freeze(bindings);
  }

  const mediaRoot = resolve(repository, '.temp/local-stack/content-media');
  if (env.NODE_ENV !== undefined && env.NODE_ENV !== 'development') throw new Error('NODE_ENV');
  if (env.CONTENT_LOCAL_MEDIA_ROOT !== undefined && env.CONTENT_LOCAL_MEDIA_ROOT !== mediaRoot)
    throw new Error('CONTENT_LOCAL_MEDIA_ROOT');
  bindings.NODE_ENV = 'development';
  bindings.CONTENT_LOCAL_MEDIA_ROOT = mediaRoot;
  return Object.freeze(bindings);
}

function updateEnvironmentText(contents: string, values: Readonly<Record<string, string>>): string {
  const lines = contents.split('\n');
  if (lines.at(-1) === '') lines.pop();
  for (const [name, value] of Object.entries(values)) {
    const index = lines.findLastIndex((line) => line.startsWith(`${name}=`));
    if (index === -1) lines.push(`${name}=${value}`);
    else lines[index] = `${name}=${value}`;
  }
  return `${lines.join('\n')}\n`;
}

export async function resetLocalContentMedia(
  repository = root,
  env?: Readonly<Record<string, string | undefined>>,
): Promise<void> {
  const environment = env ?? (await kernelEnvironment());
  const expected = resolve(repository, '.temp/local-stack/content-media');
  const bindings = developmentContentBindings(environment, repository);
  if (bindings.CONTENT_LOCAL_MEDIA_ROOT === undefined) return;
  if (bindings.CONTENT_LOCAL_MEDIA_ROOT !== expected) throw new Error('CONTENT_LOCAL_MEDIA_ROOT');
  const parent = resolve(repository, '.temp/local-stack');
  let parentInfo;
  try {
    parentInfo = await lstat(parent);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (!parentInfo.isDirectory() || parentInfo.isSymbolicLink()) throw new Error('CONTENT_LOCAL_MEDIA_ROOT');
  let rootInfo;
  try {
    rootInfo = await lstat(expected);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('CONTENT_LOCAL_MEDIA_ROOT');
  await rm(expected, { recursive: true });
}
export async function developmentKeys(directory = state): Promise<DevelopmentKeys> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = resolve(directory, 'keys.json');
  try {
    return JSON.parse(await readFile(file, 'utf8')) as DevelopmentKeys;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const keys: DevelopmentKeys = {
    secret: randomBytes(48).toString('base64url'),
    staging: randomBytes(32).toString('base64url'),
    signing: await privateKey(),
    website: await privateKey(),
    importer: await privateKey(),
    password: randomBytes(24).toString('base64url'),
  };
  // Exclusive creation makes concurrent first-run commands converge on one key set.
  try {
    await writeFile(file, JSON.stringify(keys), { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return JSON.parse(await readFile(file, 'utf8')) as DevelopmentKeys;
  }
  return keys;
}

/** Journals contain native IDs from the deleted database; retain them outside the next seed's active path. */
export async function retireDevelopmentSeedState(repository = root): Promise<string | undefined> {
  const archives = resolve(repository, '.temp/local-stack/seed-archives');
  await mkdir(archives, { recursive: true, mode: 0o700 });
  const archived = resolve(archives, randomUUID());
  try {
    await rename(resolve(repository, '.temp/cross-media-seed'), archived);
    return archived;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}

/** A leftover journal that names another PostgreSQL identity cannot replay into this stack's database. */
export async function retireStaleSeedJournals(repository: string, databaseUrl: string): Promise<string | undefined> {
  const seedDirectory = resolve(repository, '.temp/cross-media-seed');
  const identityPath = resolve(seedDirectory, SEED_JOURNAL_IDENTITY_FILE);
  const current = seedJournalDatabaseIdentity(databaseUrl);
  let recorded: string | undefined;
  try {
    recorded = (await readFile(identityPath, 'utf8')).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (!seedJournalsNameDifferentDatabase(recorded, current)) {
    await mkdir(seedDirectory, { recursive: true, mode: 0o700 });
    await writeFile(identityPath, `${current}\n`, { mode: 0o600 });
    return undefined;
  }
  const archived = await retireDevelopmentSeedState(repository);
  await mkdir(seedDirectory, { recursive: true, mode: 0o700 });
  await writeFile(identityPath, `${current}\n`, { mode: 0o600 });
  return archived;
}

/** Each walk receives a fresh database, even when a reused slot has the same PostgreSQL identity string. */
export async function resetWalkSeedJournals(repository: string, databaseUrl: string): Promise<string | undefined> {
  const archived = await retireDevelopmentSeedState(repository);
  const seedDirectory = resolve(repository, '.temp/cross-media-seed');
  await mkdir(seedDirectory, { recursive: true, mode: 0o700 });
  await writeFile(resolve(seedDirectory, SEED_JOURNAL_IDENTITY_FILE), `${seedJournalDatabaseIdentity(databaseUrl)}\n`, {
    mode: 0o600,
  });
  return archived;
}

export async function kernelEnvironment(checkout = root): Promise<Record<string, string>> {
  const environment = Object.fromEntries(
    (await readFile(resolve(checkout, 'services/kernel/.env'), 'utf8'))
      .split('\n')
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => {
        const equals = line.indexOf('=');
        return [line.slice(0, equals), line.slice(equals + 1)];
      }),
  );
  if (ordinaryAuthWalk() || firstPublicWebWalk()) {
    const { readCommerceConfig } = await import('../../kernel/src/commerce/config.ts');
    const bindings = { ...process.env, ...environment };
    if (
      readCommerceConfig(bindings) ||
      bindings.KERNEL_TEST_ASSET_SHOP !== undefined ||
      bindings.KERNEL_TEST_BOOK_GIVEAWAYS !== undefined
    )
      throw new Error('This first-public fixture requires Commerce to be unconfigured');
  }
  return environment;
}

/** Topology remaining for the walk seed gate. Unfinished 4096-home close cannot admit import writes. */
export async function identityEpochBootstrapRemaining(databaseUrl: string): Promise<number> {
  localDatabase(databaseUrl);
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 5_000,
    query_timeout: 5_000,
  });
  try {
    const { rows } = await pool.query<{ remaining: unknown }>(
      'SELECT semantic.identity_epoch_bootstrap_remaining() AS remaining',
    );
    const value = rows[0]?.remaining;
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
    throw new Error(`identity epoch remaining ${String(value)}`);
  } finally {
    await pool.end();
  }
}
export function localDatabase(url: string): URL {
  return new URL(developmentDatabaseUrl(url));
}

function authDatabaseUrl(kernel: Record<string, string>) {
  const url = localDatabase(kernel.DATABASE_URL!);
  url.pathname = '/rezics_auth';
  return url.href;
}

async function setup() {
  if (process.env.NODE_ENV === 'production') throw new Error('Local stack is development only');
  const env = await phase('setup-environment', kernelEnvironment);
  const kernelUrl = localDatabase(env.DATABASE_URL!);
  await phase('setup-auth-database', async () => {
    const pool = new Pool({ connectionString: kernelUrl.href });
    try {
      // The service has its own database even though development shares one PostgreSQL server.
      if (!(await pool.query("SELECT 1 FROM pg_database WHERE datname='rezics_auth'")).rowCount) {
        try {
          await pool.query('CREATE DATABASE rezics_auth');
        } catch (error) {
          if ((error as { code?: string }).code !== '42P04') throw error;
        }
      }
    } finally {
      await pool.end();
    }
  });
  await phase('setup-auth-migrations', () => migrate(authDatabaseUrl(env)));
  const keys = await phase('setup-keys', developmentKeys);
  const contentBindings = developmentContentBindings(env);
  Object.assign(env, contentBindings, developmentKernelBindings());
  const kernelEnvFile = resolve(root, 'services/kernel/.env');
  await phase('setup-kernel-bindings', async () => {
    await privateFile(
      kernelEnvFile,
      updateEnvironmentText(await readFile(kernelEnvFile, 'utf8'), {
        ...contentBindings,
        ...developmentKernelBindings(),
      }),
    );
    await privateFile(resolve(state, 'importer.jwk'), JSON.stringify(keys.importer));
  });
  const website = await phase('setup-catalogue', () => developmentWebsiteConfiguration(env));
  await phase('setup-web-bindings', () =>
    privateFile(
      resolve(root, 'apps/web/.dev.vars'),
      developmentBindings({
        ...developmentWebsiteBindings(keys, website),
        ...developmentMediaBindings({ ...env, ...contentBindings }, keys),
      }),
    ),
  );
}

/** Development-only recovery output stays private; HTTP recovery never returns the token. */
export function localStackRecoveryDelivery(
  directory = resolve(state, 'recovery'),
): NonNullable<import('../src/index.ts').AuthServiceOptions['recoveryDelivery']> {
  return {
    async deliver({ accountId, email, token, url }) {
      if (email.includes('/') || email.includes('\\')) throw new Error('Invalid mailbox');
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await chmod(directory, 0o700);
      await privateFile(resolve(directory, `${email}.json`), `${JSON.stringify({ accountId, token, url })}\n`);
    },
  };
}

export async function assemble(options?: {
  env: Record<string, string>;
  authDatabaseUrl: string;
  keys: DevelopmentKeys;
  recoveryDelivery?: import('../src/index.ts').AuthServiceOptions['recoveryDelivery'];
  emailChangeDelivery?: import('../src/index.ts').AuthServiceOptions['emailChangeDelivery'];
  registrationOnly?: true;
}) {
  const registrationOnly = options?.registrationOnly;
  if (process.env.NODE_ENV === 'production') throw new Error('Local stack is development only');
  const env = options?.env ?? (await kernelEnvironment());
  let workEnvironment!: NodeJS.ProcessEnv;
  const [
    auth,
    { createKernel },
    { actionCatalogue },
    { createAccess, accessActionCatalogue },
    { createNativeAccountBindings },
    { readConfig },
    { bindEconomyTestFunding },
  ] = await withDevelopmentDatabase(env, () => {
    // Capture the same prepared SQL view before either SDK creates runtime schema objects.
    // This is ordinary Kernel configuration; Auth credentials never enter the worker channel.
    workEnvironment = { ...env, ...process.env, ...developmentKernelBindings() };
    delete workEnvironment.KERNEL_PRESENCE_REDIS_URL;
    return phase('native-imports', () =>
      Promise.all([
        import('../src/index.ts'),
        import('../../kernel/src/http/kernel.ts'),
        import('../../kernel/src/http/request.ts'),
        import('../../kernel/src/access/index.ts'),
        import('../../kernel/src/access/native-account-bindings.ts'),
        import('../../kernel/src/server.ts'),
        import('../../kernel/src/composition/economy-test-funding.ts'),
      ]),
    );
  });
  const config = readConfig(env);
  if (registrationOnly && (config.commerce || config.assetShop || config.giveaways))
    throw new Error('The first-public fixture requires Commerce to be unconfigured');
  const authUrl = options?.authDatabaseUrl ?? authDatabaseUrl(env);
  const kernelPool = new Pool({ connectionString: config.databaseUrl });
  const database = new Pool({ connectionString: authUrl });
  let presence: import('../../kernel/src/presence/store.ts').PresenceStore | undefined;
  let stopAuth: (() => Promise<void>) | undefined;
  let startingWork: Promise<AuthBoundKernelWorker> | undefined;
  const workAbort = new AbortController();
  let finishSetup!: () => void;
  const setupSettled = new Promise<void>((resolve) => {
    finishSetup = resolve;
  });
  let stopping: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    workAbort.abort();
    return (stopping ??= Promise.resolve().then(async () => {
      await setupSettled;
      try {
        const work = await startingWork?.catch(() => undefined);
        await work?.stop();
      } finally {
        try {
          // Work and its in-flight Auth calls have settled before Auth closes its SDK or pools.
          if (stopAuth) await stopAuth();
          else await database.end();
        } finally {
          process.off('SIGINT', signal);
          process.off('SIGTERM', signal);
          presence?.close();
          await kernelPool.end();
        }
      }
    }));
  };
  const signal = () => {
    void stop().catch(() => {
      console.error('Native Auth/Work shutdown failed');
      process.exitCode = 1;
    });
  };
  process.on('SIGINT', signal);
  process.on('SIGTERM', signal);
  try {
    const keys = options?.keys ?? (await developmentKeys());
    let service: import('../src/index.ts').AuthService;
    const jwksUrl = issuerPublicJwksUrl(origins.issuer);
    const kernelAuth = {
      issuer: origins.issuer,
      audience: origins.audience,
      jwksUrl,
      deviceStatusFetch: (request: Request) => {
        if (request.url !== origins.issuer + DEVICE_STATUS_PATH || request.method !== 'POST')
          throw new TypeError('Invalid device status request');
        return service.handler(request);
      },
      fetch: async (url: string | URL, init?: RequestInit) => {
        const requested = typeof url === 'string' ? url : url.href;
        if (requested !== jwksUrl)
          throw new TypeError('Local JWKS transport serves only the configured issuer JWKS URL');
        return service.handler(new Request(jwksUrl, init));
      },
    };
    const { bindEconomyInference } = await import('../../kernel/src/composition/economy-inference-binding.ts');
    const inference = bindEconomyInference(kernelPool, config);
    const economyTestFunding = bindEconomyTestFunding(kernelPool, config, env.NODE_ENV);
    const { bindGiveaways } = await import('../../kernel/src/composition/giveaways.ts');
    const { bindAssetShop } = await import('../../kernel/src/composition/asset-shop.ts');
    const giveaways = bindGiveaways(kernelPool, config, env.NODE_ENV);
    const assetShop = bindAssetShop(kernelPool, config, env.NODE_ENV);
    if (!registrationOnly && process.env.REZICS_WALK_DEFER_FRONTENDS === '1' && config.presenceRedisUrl) {
      const { createLivePresenceStore } = await import('../../kernel/src/presence/runtime.ts');
      presence = createLivePresenceStore(config.presenceRedisUrl, config.databaseUrl);
    }
    const kernel = createKernel({
      pool: kernelPool,
      ...(presence && { presence }),
      tokens: config.tokens,
      routeKey: config.routeKey,
      ...inference,
      ...(economyTestFunding === undefined ? {} : { economyTestFunding }),
      ...(giveaways === undefined ? {} : { giveaways }),
      ...(assetShop === undefined ? {} : { assetShop }),
      ...(config.inferenceProvider && { inferenceProvider: config.inferenceProvider }),
      ...(config.receiptKeys ? { receiptKeys: config.receiptKeys } : {}),
      access: (mounted) => createAccess({ ...mounted, auth: kernelAuth }),
    });
    const actions = accessActionCatalogue(actionCatalogue(kernel));
    const website = developmentWebsiteScopeConfiguration(mountedWebsiteConfiguration(actionCatalogue(kernel)));
    const access = createAccess({
      actions,
      auth: kernelAuth,
    });
    const proofs = auth.createNativeWorkflowProofPorts({ database });
    const bindings = createNativeAccountBindings({
      connectLibrary: kernel,
      pool: kernelPool,
      access,
      actions,
      routeKey: config.routeKey,
      referenceKeys: config.tokens,
      auth: () => service,
      proofs: {
        workflow: proofs,
        provisioning: auth.createProvisioningEvidenceVerifier({ database }),
        barriers: auth.createBarrierProofVerifier({ database }),
        emailChange: auth.createEmailChangeProofVerifier(database, keys.secret),
      },
    });
    const social = await developmentSocialProviders();
    const host = await phase(
      'auth-host',
      auth.createAuthHost({
        database,
        ...(social && { social }),
        issuer: origins.issuer,
        audience: origins.audience,
        secret: keys.secret,
        signing: { activeKid: keys.signing.kid!, privateKeys: [keys.signing] },
        stagingKey: Buffer.from(keys.staging, 'base64url'),
        // This composition owns SIGINT/SIGTERM and drains Kernel Work before host.stop().
        handleSignals: false,
        trustedAccess: bindings.trustedAccess,
        access: bindings.workflowPorts,
        siteActions: actions,
        recoveryDelivery: options?.recoveryDelivery ?? localStackRecoveryDelivery(),
        emailChangeDelivery:
          options?.emailChangeDelivery ?? localStackEmailChangeDelivery(resolve(state, 'email-change')),
        accountOperations: bindings.accountOperations,
        accountManagementReads: bindings.accountManagementReads,
        // The local widget and verifier never call Cloudflare. Production composition is unchanged.
        turnstile: {
          secret: 'loopback-only',
          fetch: (async (_url, init) =>
            Response.json({
              success: new URLSearchParams(String(init?.body)).get('response') === 'rezics-local-signup',
              action: 'signup',
              hostname: '127.0.0.1',
            })) as typeof fetch,
        },
      }),
    );
    stopAuth = () => host.stop();
    service = host.service;
    await phase(
      'auth-registration',
      (async () => {
        if (registrationOnly) return;
        await registerUsageReviewers(service, actions);
        await service.internal.registerWebsiteClient({
          publicJwks: { keys: [publicKey(keys.website)] } as import('../src/index.ts').PublicJwks,
          redirectUris: [`${origins.web}/auth/callback`],
          postLogoutRedirectUris: [`${origins.web}/`],
          scopes: website.scopes,
        });
        if (deviceAuthorizationWalk() || process.env.REZICS_DEV_LIBRARY === '1') {
          await service.internal.registerClient({
            clientId: DEVICE_AUTHORIZATION_CLIENT_ID,
            displayName: 'REZICS Library',
            firstParty: true,
            scopes: [...LIBRARY_DEVICE_SCOPES],
            mode: 'create-or-match',
          });
          if (deviceAuthorizationWalk()) await service.internal.registerClient(deviceWalkGrantorRegistration());
        }
        if (!ordinaryAuthWalk()) {
          await service.internal.registerClient({
            clientId: personaClient,
            firstParty: true,
            scopes: personaScopes(),
          });
        }
        if (developmentShowcaseWalk()) {
          const showcase = localShowcaseClientRegistration();
          const pilot = booksPilotAuthorScopes(env);
          if (pilot) showcase.scopes = [...new Set([...showcase.scopes, ...pilot])];
          await service.internal.registerClient(showcase);
        }
        if (developmentShowcaseWalk() || firstPublicWebWalk()) {
          await service.internal.registerClient(semanticWalkClientRegistration());
        }
        if (firstPublicWebWalk()) {
          await service.internal.registerClient(firstPublicWebGrantorRegistration());
        }
      })(),
    );
    if (!registrationOnly) await phase('auth-worker', host.start());
    const startWork = () => {
      if (stopping) return Promise.reject(new Error('Native Auth/Work host is stopped'));
      return (startingWork ??= (async () => {
        const [{ startAuthBoundKernelWorker }, { createCurrentConsentReader }] = await Promise.all([
          import('../../kernel/src/composition/work-auth-host.ts'),
          import('../src/current-consent.ts'),
        ]);
        return startAuthBoundKernelWorker({
          sessionRevocation: host.workflows,
          readRealmConsent: createCurrentConsentReader({ database }).readCurrentConsent,
          env: { ...workEnvironment, DATABASE_URL: config.databaseUrl },
          signal: workAbort.signal,
        });
      })());
    };
    if (stopping) throw new Error('Native Auth/Work host stopped during startup');
    finishSetup();
    return { host, kernel, access, kernelPool, database, keys, website, startWork, stop };
  } catch (error) {
    finishSetup();
    await stop().catch(() => {});
    throw error;
  }
}

const widgetScript = `window.turnstile={ready:function(callback){callback();},render:function(el,o){const box=document.createElement('span');box.textContent='Local development verification';el.appendChild(box);queueMicrotask(()=>o.callback('rezics-local-signup'));return 'local';},remove:function(){},reset:function(){}};`;

// Explicit M1 additions supplement anonymous GETs; never discover all anonymous POST gates.
const showcaseOpenings = [
  'search', // M1 path 9: mixed works, characters and people.
  'search_advanced', // M1 path 10: filters and POST /v1/subjects:facets.
  'personal_library', // M1 paths 2/20: native VN source-statistic writes and the personal Library.
] as const;

export async function openLocalShowcase(
  routes: Iterable<{ method: string; hooks?: { detail?: unknown } }>,
  open: (input: { group: string; key: string }) => Promise<unknown>,
  requiresExplicitExposureGrant: (group: string) => boolean,
  scope: boolean | 'first-public-web' = false,
): Promise<void> {
  // Importer keeps its development opening. The first-public Web walk opens Collections here
  // and uses the catalogue operator for source statistics.
  const groups = new Set<string>(
    scope === 'first-public-web' ? ['collections'] : scope ? ['personal_library'] : showcaseOpenings,
  );
  for (const route of scope ? [] : routes) {
    const detail = route.hooks?.detail as { 'x-exposure'?: string; security?: Record<string, unknown>[] } | undefined;
    if (
      route.method === 'GET' &&
      detail?.security?.some((item) => Object.keys(item).length === 0) &&
      detail['x-exposure']?.startsWith('gate:')
    ) {
      // A shared action can allow anonymous reads while this route requires an exact account grant.
      const group = detail['x-exposure'].slice(5);
      if (!requiresExplicitExposureGrant(group)) groups.add(group);
    }
  }
  for (const group of groups) {
    try {
      // Retain the ordinary command key on retries, including groups discovered by both paths.
      await open({ group, key: `local-public-read:${group}` });
    } catch (cause) {
      throw new Error(
        `Local showcase opening ${group} failed: ${cause instanceof Error ? cause.message : String(cause)}. ` +
          'Resolve the native command failure, then rerun task dev:persona (or task seed:dev).',
        { cause },
      );
    }
  }
}

export async function provisionPersona(composition: Awaited<ReturnType<typeof assemble>>, directory = state) {
  if (ordinaryAuthWalk()) throw new Error('An ordinary Auth fixture does not provision the development persona');
  const { host, access, kernelPool, keys, kernel } = composition;
  const catalogueOnly = importCatalogueWalk();
  const firstPublicWeb = firstPublicWebWalk();
  const { bootstrapGovernance, bootstrapLocalReviewedPersonMerge, PLATFORM_RESOURCE } =
    await import('../../kernel/src/access/bootstrap-governance.ts');
  const { accessCommandAuthorization } = await import('../../kernel/src/request/access.ts');
  const { createExposureCommands, requiresExplicitExposureGrant } =
    await import('../../kernel/src/access/gates/catalogue.ts');
  const seededAccountId = await readLocalDeveloperAccountId(directory);
  const registration = seededAccountId
    ? (
        await composition.database.query<{
          account_id: string;
          handle: string;
          completed_at: Date | null;
          expired_at: Date | null;
          expires_at: Date;
        }>(
          `SELECT account_id,handle,completed_at,expired_at,expires_at
           FROM auth_registration_stage WHERE request_key=$1`,
          ['local-developer'],
        )
      ).rows[0]
    : undefined;
  const reusableAccountId = reusableCompletedExpiredPersonaId(registration, seededAccountId);
  let person: { accountId: string };
  let bearer: string;
  const bootstrap = async (accountId: string) => {
    await bootstrapGovernance(kernelPool, accountId);
    if (catalogueOnly && walkStackAdmitted(process.env, root))
      await bootstrapLocalReviewedPersonMerge(kernelPool, accountId);
  };
  if (reusableAccountId) {
    // A completed local registration may outlive its staging TTL. Reuse only the exact
    // seeded account after its existing importer key proves the live identity to Access.
    person = { accountId: reusableAccountId };
    const tokenProvider = await createAccountTokenProvider({
      accountKeyPath: resolve(directory, 'importer.jwk'),
      account: reusableAccountId,
      client: personaClient,
      authOrigin: origins.issuer,
      issuerOrigin: origins.issuer,
      scopes: personaScopes(),
      fetch: Object.assign(
        (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
          host.handler(new Request(input, init)),
        { preconnect: fetch.preconnect },
      ),
    });
    bearer = await tokenProvider(true);
    const actor = await access.authenticate(bearer, { pool: kernelPool, deadline: Date.now() + 30_000 });
    if (actor.kind !== 'account' || actor.accountId !== reusableAccountId)
      throw new Error('Existing local developer key did not authenticate its completed persona');
    await bootstrap(person.accountId);
  } else {
    person = await host.workflows.register({
      key: 'local-developer',
      handle: 'developer',
      email: 'developer@rezics.test',
      password: developmentRegistrationPassword(keys),
    });
    await bootstrap(person.accountId);
    const signIn = () =>
      host.handler(
        new Request(`${origins.issuer}/signin`, {
          method: 'POST',
          headers: { origin: origins.issuer, 'content-type': 'application/json' },
          body: JSON.stringify({
            email: 'developer@rezics.test',
            password: keys.password,
            client_id: personaClient,
            scope: personaScopes(),
          }),
        }),
      );
    let signin = await signIn();
    if (!signin.ok) throw new Error(`Local persona sign-in failed: ${signin.status} ${await signin.text()}`);
    let headers = new Headers({
      origin: origins.issuer,
      'content-type': 'application/json',
      cookie: signin.headers
        .getSetCookie()
        .map((cookie) => cookie.split(';')[0])
        .join('; '),
    });
    // Install the importer's public key through the ordinary fresh-human credential protocol.
    const key = `local-importer:${keys.importer.kid}`;
    if (
      !(
        await composition.database.query('SELECT 1 FROM auth_public_key WHERE account_id=$1 AND kid=$2', [
          person.accountId,
          keys.importer.kid,
        ])
      ).rowCount
    ) {
      const stage = await host.service.internal.stageCredentialEffect({
        key,
        subjectAccountId: person.accountId,
        headers,
        credential: { kind: 'key', kid: keys.importer.kid!, publicJwk: publicKey(keys.importer) },
      });
      const approved = await host.service.internal.approveCredentialEffect({
        key,
        subjectAccountId: person.accountId,
        headers,
        effectRef: stage.effectRef,
      });
      await host.service.internal.applyCredentialEffect({
        key,
        subjectAccountId: person.accountId,
        headers,
        effectRef: stage.effectRef,
        authorization: approved.reference,
      });
      // Credential installation raises the epoch; acquire a current session before issuing API credentials.
      signin = await signIn();
      if (!signin.ok) throw new Error(`Local persona sign-in failed: ${signin.status}`);
      headers = new Headers({
        origin: origins.issuer,
        'content-type': 'application/json',
        cookie: signin.headers
          .getSetCookie()
          .map((cookie) => cookie.split(';')[0])
          .join('; '),
      });
    }
    const token = await host.handler(new Request(`${origins.issuer}/token`, { method: 'POST', headers, body: '{}' }));
    if (!token.ok) throw new Error(`Local persona token failed: ${token.status}`);
    bearer = ((await token.json()) as { access_token: string }).access_token;
  }
  const context = { pool: kernelPool, deadline: Date.now() + 30_000 };
  const actor = await access.authenticate(bearer, context);
  if (actor.kind !== 'account' || actor.accountId !== person.accountId)
    throw new Error('Local persona authentication did not match its account');
  const exposure = createExposureCommands({ pool: kernelPool, clock: () => new Date() });
  await openLocalShowcase(
    kernel.routes,
    async (input) => {
      const authorization = await accessCommandAuthorization(
        access,
        actor,
        'exposure:open',
        PLATFORM_RESOURCE,
        context,
        () => new Error('Local public-read grant denied'),
      );
      await exposure.open({ ...context, actor }, { ...input, authorization });
    },
    requiresExplicitExposureGrant,
    firstPublicWeb ? 'first-public-web' : catalogueOnly,
  );
  await privateFile(
    resolve(directory, 'seed.env'),
    Object.entries({
      REZICS_DEV_PERSONA_ACCOUNT_KEY: resolve(directory, 'importer.jwk'),
      REZICS_DEV_PERSONA_ACCOUNT: person.accountId,
      REZICS_DEV_PERSONA_CLIENT: personaClient,
      ...(deviceAuthorizationWalk() && { REZICS_DEV_DEVICE_GRANTOR_CLIENT: localClientIds.deviceWalkGrantor }),
      ...(developmentShowcaseWalk() && {
        REZICS_DEV_SHOWCASE_ACCOUNT_KEY: resolve(directory, 'importer.jwk'),
        REZICS_DEV_SHOWCASE_CLIENT: showcaseClient,
      }),
      AUTH_ORIGIN: process.env.REZICS_WALK_STACK_SLOT ? origins.native : origins.issuer,
      KERNEL_ORIGIN: origins.kernel,
    })
      .map(([name, value]) => `${name}=${value}`)
      .join('\n') + '\n',
  );
  return person;
}

/** Prepare the Web fixture over a retained catalogue without launching another Auth or Work host. */
export async function prepareFirstPublicWebGrantor(checkout: string) {
  if (!importCatalogueWalk() || firstPublicWebWalk() || ordinaryAuthWalk())
    throw new Error('Grantor preparation requires the retained catalogue walk');
  const directory = resolve(checkout, '.temp/local-stack');
  const seed = parseEnv(await readFile(resolve(directory, 'seed.env'), 'utf8'));
  const account = seed.REZICS_DEV_PERSONA_ACCOUNT;
  const accountKeyPath = seed.REZICS_DEV_PERSONA_ACCOUNT_KEY;
  if (
    !account ||
    !accountKeyPath ||
    (seed.AUTH_ORIGIN !== origins.native && seed.AUTH_ORIGIN !== origins.issuer) ||
    seed.KERNEL_ORIGIN !== origins.kernel
  )
    throw new Error('Grantor preparation requires the retained seed and its native origins');
  const env = await kernelEnvironment(checkout);
  const keys = JSON.parse(await readFile(resolve(directory, 'keys.json'), 'utf8')) as DevelopmentKeys;
  const composition = await assemble({ env, authDatabaseUrl: authDatabaseUrl(env), keys, registrationOnly: true });
  try {
    const { PLATFORM_RESOURCE } = await import('../../kernel/src/access/bootstrap-governance.ts');
    const { accessCommandAuthorization } = await import('../../kernel/src/request/access.ts');
    const { createExposureCommands, readExposure } = await import('../../kernel/src/access/gates/catalogue.ts');
    const { host, access, kernelPool } = composition;
    const registration = firstPublicWebGrantorRegistration();
    await host.service.internal.registerClient(registration);
    const token = await createAccountTokenProvider({
      accountKeyPath,
      account,
      client: registration.clientId,
      authOrigin: origins.native,
      issuerOrigin: origins.issuer,
      scopes: ['access:grant', ...firstPublicWebExposureScopes],
    });
    const context = { pool: kernelPool, deadline: Date.now() + 30_000 };
    const actor = await access.authenticate(await token(), context);
    if (actor.kind !== 'account' || actor.accountId !== account || actor.clientId !== registration.clientId)
      throw new Error('Native Auth did not establish the retained development grantor');
    const exposure = createExposureCommands({ pool: kernelPool, clock: () => new Date() });
    for (const [group, operation] of [
      ['personal_library', 'close'],
      ['collections', 'open'],
    ] as const) {
      if ((await readExposure(kernelPool, group, new Date(), context.deadline)).open === (operation === 'open'))
        continue;
      const authorization = await accessCommandAuthorization(
        access,
        actor,
        `exposure:${operation}`,
        PLATFORM_RESOURCE,
        context,
        () => new Error(`Native exposure ${operation} denied for ${group}`),
      );
      await exposure[operation](
        { ...context, actor },
        { group, authorization, key: `first-public-web:${group}:${operation}` },
      );
    }
    return composition.website.WEBSITE_SCOPES;
  } finally {
    await composition.stop();
  }
}

function printPersona(keys: DevelopmentKeys, accountId: string) {
  console.log(`Local persona: developer@rezics.test\nPassword: ${keys.password}\nAccount: ${accountId}`);
}

/** Refuse a concrete misbinding before the local operator can obtain a publication credential. */
export function pageDataDefinitionsEnvironment(env: NodeJS.ProcessEnv, databaseUrl: string): void {
  const database = localDatabase(databaseUrl);
  if (
    env.NODE_ENV !== 'development' ||
    !/^rezics-pagecheck-[0-9a-f]{10}$/.test(env.KERNEL_DATABASE_CONTAINER ?? '') ||
    env.REZICS_PAGE_DATA_STACK !== env.KERNEL_DATABASE_CONTAINER ||
    database.port !== env.KERNEL_DATABASE_PORT
  )
    throw new Error('Definitions reconciliation requires the dedicated development page-data database');
}

/** Use only the native Definitions HTTP owner; the current-pointer path issues no writes or credentials. */
export async function reconcilePageDataDefinitions(options: {
  handle: (request: Request) => Response | Promise<Response>;
  activate: boolean;
  bearer: () => Promise<string>;
}): Promise<{ digest: string; head: number }> {
  const request = async (path: string, init?: RequestInit) => {
    const response = await options.handle(new Request(`${origins.kernel}/v1/definitions${path}`, init));
    if (!response.ok)
      throw new Error(`Page-data Definitions ${init?.method ?? 'GET'} ${path}: HTTP ${response.status}`);
    return response;
  };
  // These responses come from the mounted native owner, whose declared types are authoritative.
  const current = (await (await request('/active')).json()) as { digest: string; head: number };
  if (current.digest === bundledDigest) return current;
  if (!options.activate)
    throw new Error(
      `Page-data Definitions mismatch: active head=${current.head} digest=${current.digest}; intended=${bundledDigest}. ` +
        'Review the active head and intended digest, then run bun services/auth/scripts/dev-stack.ts page-data-definitions --activate in the dedicated page-data environment before resuming seed.',
    );
  const bearer = await options.bearer();
  const headers = (key: string) => ({
    authorization: `Bearer ${bearer}`,
    'content-type': 'application/json',
    'idempotency-key': JSON.stringify(key),
  });
  await request('/releases', {
    method: 'POST',
    headers: headers(`page-data:publish:${bundledDigest}`),
    body: JSON.stringify({ release: bundledRelease }),
  });
  await request(`/releases/${bundledDigest}:activate`, {
    method: 'POST',
    headers: headers(`page-data:activate:${bundledDigest}:${current.head}`),
    body: JSON.stringify({ expected_head: current.head }),
  });
  const active = (await (await request('/active')).json()) as { digest: string; head: number };
  if (active.digest !== bundledDigest)
    throw new Error(`Page-data Definitions changed after activation: head=${active.head} digest=${active.digest}`);
  return active;
}

async function pageDataDefinitions(activate: boolean) {
  const env = await kernelEnvironment();
  pageDataDefinitionsEnvironment(process.env, env.DATABASE_URL!);
  const composition = await assemble();
  try {
    const active = await reconcilePageDataDefinitions({
      handle: (request) => composition.kernel.fetch(request),
      activate,
      async bearer() {
        const account = await readLocalDeveloperAccountId(state);
        if (!account) throw new Error('Provision the dedicated page-data persona before reconciling Definitions');
        // A separate local operator client requests existing owner scopes. Importer clients and grants are unchanged.
        const client = 'rezics-page-data-definitions';
        const scopes = ['definitions:publish', 'definitions:activate'];
        await composition.host.service.internal.registerClient({ clientId: client, firstParty: true, scopes });
        const provider = await createAccountTokenProvider({
          accountKeyPath: resolve(state, 'importer.jwk'),
          account,
          client,
          authOrigin: origins.issuer,
          issuerOrigin: origins.issuer,
          scopes,
          fetch: Object.assign(
            (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
              composition.host.handler(new Request(input, init)),
            { preconnect: fetch.preconnect },
          ),
        });
        return provider(true);
      },
    });
    console.log(`Page-data Definitions current: head=${active.head} digest=${active.digest}`);
  } finally {
    await composition.stop();
  }
}

/** Native transport is private; Auth still validates requests at its public issuer. */
export function issuerRequest(request: Request): Request {
  const url = new URL(request.url);
  url.host = new URL(origins.issuer).host;
  return new Request(url, request);
}

function loopbackServe(
  port: number,
  fetch: (request: Request) => Response | Promise<Response>,
): ReturnType<typeof Bun.serve> {
  return Bun.serve({
    hostname: '127.0.0.1',
    port,
    fetch: async (request, server) => {
      if (request.method === 'POST' && new URL(request.url).pathname === '/v1/inference/run')
        server.timeout(request, 40);
      if (request.method === 'POST' && new URL(request.url).pathname === '/v1/presence/stream')
        server.timeout(request, 25);
      if (new URL(request.url).hostname !== '127.0.0.1') return new Response('Loopback only', { status: 403 });
      return fetch(request);
    },
  });
}

async function serveHost() {
  const ordinaryAuthFixture = ordinaryAuthWalk();
  if (
    (ordinaryAuthFixture || firstPublicWebWalk() || deviceAuthorizationWalk()) &&
    (!walkAcceptanceId(process.env, 'native') || !walkStackAdmitted(process.env, root))
  )
    throw new Error('This Auth fixture requires an admitted native walk');
  const composition = await assemble();
  let native: ReturnType<typeof loopbackServe> | undefined;
  let kernel: ReturnType<typeof loopbackServe> | undefined;
  let workerReady = false;
  let stopping: Promise<void> | undefined;
  const close = () =>
    (stopping ??= Promise.resolve().then(async () => {
      try {
        await native?.stop(true);
      } finally {
        try {
          await kernel?.stop(true);
        } finally {
          await composition.stop();
        }
      }
    }));
  const stop = () => {
    void close().then(
      () => process.exit(Number(process.exitCode) || 0),
      () => process.exit(1),
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    if (!ordinaryAuthFixture) {
      const person = await phase('auth-persona', provisionPersona(composition));
      if (!firstPublicWebWalk() && process.env.REZICS_ASPIRE_MANAGED !== '1')
        printPersona(composition.keys, person.accountId);
    }
    const observeRevocation = ordinaryAuthFixture
      ? (await import('../src/website.ts')).observeWebsiteRevocation
      : undefined;
    const mediaBindings = developmentMediaBindings(await kernelEnvironment(), composition.keys);
    const media = mediaBindings.LOCAL_MEDIA_TOKEN
      ? (await import('../../kernel/src/content/index.ts')).developmentMediaHandler(mediaBindings.LOCAL_MEDIA_TOKEN)
      : undefined;
    if (stopping) throw new Error('Native Auth/Work host stopped during startup');
    native = loopbackServe(localPort(origins.native), async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/_local/health' && request.method === 'GET')
        return new Response(null, { status: workerReady && !stopping ? 200 : 503 });
      if (pathname.startsWith('/_local/media/') && media) return media(request);
      if (pathname === '/local-turnstile.js')
        return new Response(widgetScript, { headers: { 'content-type': 'text/javascript' } });
      const upstream = issuerRequest(request);
      if (observeRevocation && request.method === 'POST' && pathname === '/revoke') {
        const { response, observation } = await observeRevocation(() => composition.host.handler(upstream));
        const headers = new Headers(response.headers);
        headers.set('x-rezics-dev-website-revocation', JSON.stringify(observation));
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      return composition.host.handler(upstream);
    });
    // Recovery uses the existing native JWKS transport. The private IPC capability
    // is installed before Work launches; no session-revocation HTTP route exists.
    const work = await phase('kernel-worker', composition.startWork);
    void work.failed.catch(() => {
      console.error('Auth-bound Kernel worker failed; stopping the native host');
      process.exitCode = 1;
      stop();
    });
    if (stopping) throw new Error('Native Auth/Work host stopped during startup');
    // Deferred account journeys share this Kernel HTTP composition and the same owned Work child.
    if (process.env.REZICS_WALK_DEFER_FRONTENDS === '1')
      kernel = loopbackServe(localPort(origins.kernel), (request) => composition.kernel.fetch(request));
    workerReady = true;
    console.info('Worker ready');
    console.log(`Native Auth: ${origins.native} (issuer ${origins.issuer})`);
    if (kernel) console.log(`Kernel: ${origins.kernel}`);
  } catch (error) {
    await close().catch(() => {});
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    throw error;
  }
}

export function webLaunchEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const child: NodeJS.ProcessEnv = {
    ...env,
    CLOUDFLARE_VITE_FORCE_LOCAL: 'true',
    CLOUDFLARE_CF_FETCH_ENABLED: 'false',
  };
  delete child.REZICS_TEST_RUNTIME;
  delete child.KERNEL_PRESENCE_REDIS_URL;
  delete child[catalogueLocaleModules];
  delete child[catalogueWebOutputEnv];
  return child;
}

type FrontendInputs = {
  environment: NodeJS.ProcessEnv;
  kernelEnvironment: Readonly<Record<string, string | undefined>>;
  website: Awaited<ReturnType<typeof developmentWebsiteConfiguration>>;
  keys: DevelopmentKeys;
};

function developmentFrontendBindings(
  action: 'pages' | 'web',
  { environment, website, keys, kernelEnvironment }: FrontendInputs,
) {
  return {
    ...frontendOriginBindings(),
    ...developmentWebsiteBindings(keys, website, {
      AUTH_MANAGEMENT_PAGE_ROUTES: environment.AUTH_MANAGEMENT_PAGE_ROUTES,
    }),
    ...developmentMediaBindings(kernelEnvironment, keys),
    ...(action === 'pages' ? developmentAuthPageBindings(website) : {}),
  };
}

function frontendOriginBindings() {
  return {
    AUTH_ORIGIN: origins.native,
    PUBLIC_ORIGIN: origins.web,
    TURNSTILE_SITE_KEY: 'local',
    TURNSTILE_SCRIPT_URL: `${origins.issuer}/local-turnstile.js`,
  };
}

function frontendProcess(
  action: 'pages' | 'web',
  args: readonly string[],
  environment: NodeJS.ProcessEnv,
  bindings: NodeJS.ProcessEnv,
): { command: string[]; environment: NodeJS.ProcessEnv } {
  const pages = action === 'pages';
  return {
    command: [
      'bun',
      'run',
      '--cwd',
      pages ? 'apps/auth' : 'apps/web',
      'dev',
      '--host',
      '127.0.0.1',
      '--port',
      String(localPort(pages ? origins.issuer : origins.web)),
      '--strictPort',
      ...args,
    ],
    environment: {
      ...(pages ? environment : webLaunchEnvironment(environment)),
      ...bindings,
    },
  };
}

/** Shared projection for the startup supervisor and the disposable post-seed preparer. */
export function developmentFrontendProcess(action: 'pages' | 'web', args: readonly string[], inputs: FrontendInputs) {
  return frontendProcess(action, args, inputs.environment, developmentFrontendBindings(action, inputs));
}

async function currentFrontendInputs(): Promise<FrontendInputs> {
  const kernel = await kernelEnvironment();
  return {
    environment: process.env,
    kernelEnvironment: kernel,
    website: await developmentWebsiteConfiguration(kernel),
    keys: await developmentKeys(),
  };
}

export async function managedFrontendBindings() {
  const inputs = await currentFrontendInputs();
  return {
    pages: developmentFrontendBindings('pages', inputs),
    web: developmentFrontendBindings('web', inputs),
  };
}

const maximumWebBindingReplyBytes = 64 * 1024;

async function sendAdmittedWebBindings(): Promise<void> {
  if (!process.send || !process.connected || !firstPublicWebWalk() || !walkStackAdmitted(process.env, root))
    throw new Error('Private Web binding preparer requires an admitted first-public Web walk');
  const parentGone = () => process.kill(process.pid, 'SIGTERM');
  process.once('disconnect', parentGone);
  try {
    const reply = JSON.stringify(developmentFrontendBindings('web', await currentFrontendInputs()));
    if (Buffer.byteLength(reply) > maximumWebBindingReplyBytes)
      throw new Error('Private Web binding reply exceeded its bound');
    await new Promise<void>((resolve, reject) => {
      process.send!(reply, (error) => (error ? reject(new Error('Private Web binding reply failed')) : resolve()));
    });
  } finally {
    process.off('disconnect', parentGone);
  }
  process.disconnect?.();
}

async function prepareAdmittedWebBindings(): Promise<NodeJS.ProcessEnv> {
  const lifetime = new StackFixtureLifetime(WALK_READY_DEADLINE_MS);
  let reply: string | undefined;
  let invalid = false;
  try {
    await lifetime.command('web-bindings', [process.execPath, import.meta.path, 'prepare-admitted-web'], {
      cwd: root,
      env: process.env,
      privateReply(message) {
        if (
          reply !== undefined ||
          typeof message !== 'string' ||
          Buffer.byteLength(message) > maximumWebBindingReplyBytes
        )
          invalid = true;
        else reply = message;
      },
    });
    if (invalid || reply === undefined)
      throw new Error('Private Web binding preparer did not return one bounded reply');
    const bindings: unknown = JSON.parse(reply);
    if (
      !bindings ||
      typeof bindings !== 'object' ||
      Array.isArray(bindings) ||
      !('WEBSITE_CLIENT_KEY' in bindings) ||
      !('WEBSITE_SCOPES' in bindings) ||
      Object.entries(bindings).some(([key, value]) => !/^[A-Z_]+$/.test(key) || typeof value !== 'string')
    )
      throw new Error('Invalid private Web binding reply');
    return bindings as NodeJS.ProcessEnv;
  } catch {
    throw new Error('Admitted Web binding preparation failed');
  } finally {
    await lifetime.close();
  }
}

const catalogueWebDigest = 'REZICS_WALK_WEB_BINDINGS_SHA256';

function webBindingsDigest(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** Replay can add physical schema objects. Web consumes the binding file from this admission's completed setup. */
async function catalogueWebProcess(
  args: readonly string[],
  environment: NodeJS.ProcessEnv,
  file = resolve(root, 'apps/web/.dev.vars'),
) {
  const text = await readFile(file, 'utf8');
  if (webBindingsDigest(text) !== environment[catalogueWebDigest])
    throw new Error('Catalogue Web bindings differ from walk setup');
  const bindings = parseEnv(text);
  if (
    bindings.AUTH_ISSUER !== origins.issuer ||
    bindings.KERNEL_ORIGIN !== origins.kernel ||
    bindings.SITE_ORIGINS !== origins.web
  )
    throw new Error('Catalogue Web bindings belong to another stack');
  const output = environment[catalogueWebOutputEnv];
  if (!output) throw new Error('Catalogue Web output was not prepared by this walk');
  websiteWorkerScopes(bindings);
  return frontendProcess('web', args, environment, {
    ...bindings,
    ...frontendOriginBindings(),
    [catalogueLocaleModules]: '1',
    [catalogueWebOutputEnv]: output,
  });
}

export async function resolveFrontendProcess(
  action: 'pages' | 'web',
  args: readonly string[],
  admitted: boolean,
  environment = process.env,
  setupFile?: string,
) {
  if (action === 'web' && importCatalogueWalk(environment)) {
    if (!admitted) throw new Error('Catalogue Web launch requires an admitted catalogue walk');
    return catalogueWebProcess(args, environment, setupFile);
  }
  if (admitted && action === 'web') {
    if (firstPublicWebWalk(environment))
      return frontendProcess(action, args, environment, await prepareAdmittedWebBindings());
  }
  return developmentFrontendProcess(action, args, await currentFrontendInputs());
}

async function launch(action: 'pages' | 'web', args: string[]) {
  const observe = action === 'web' && process.env[webStartupMemoryOptIn] === '1';
  const admitted =
    action === 'web' &&
    (importCatalogueWalk() || firstPublicWebWalk() || observe) &&
    walkStackAdmitted(process.env, root);
  if (args[0] === '--build-bundled' && (!admitted || !importCatalogueWalk()))
    throw new Error('Catalogue Web build requires an admitted catalogue walk');
  const memory = observe && admitted;
  if (memory) logWebStartupMemory('declarations-before', 'webPreparer');
  const managedBindings = process.env.REZICS_ASPIRE_FRONTEND_BINDINGS;
  const launch = managedBindings
    ? frontendProcess(action, args, process.env, JSON.parse(await readFile(managedBindings, 'utf8'))[action])
    : await resolveFrontendProcess(action, args, admitted);
  delete launch.environment[webStartupMemoryAdmitted];
  if (memory) {
    logWebStartupMemory('declarations-after', 'webPreparer');
    launch.environment[webStartupMemoryAdmitted] = '1';
  }
  await runDevelopmentProcess(launch.command, launch.environment);
}

async function runDevelopmentProcess(command: string[], env: NodeJS.ProcessEnv) {
  const child = Bun.spawn(command, {
    cwd: root,
    env,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const stop = () => child.kill('SIGTERM');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    process.exitCode = await child.exited;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

async function launchManagedKernel() {
  const env = { ...process.env, ...(await kernelEnvironment()), ...developmentKernelBindings() };
  Object.assign(env, await prepareDevelopmentNative(env));
  await runDevelopmentProcess(['bun', 'run', '--cwd', 'services/kernel', 'start'], env);
}

/** Walk stacks skip `--watch` and can omit Vite until the child starts mounted pages. */
export function stackProcessCommands(env: Record<string, string | undefined> = process.env): string[][] {
  const walk = env.REZICS_WALK_STACK_SLOT !== undefined;
  const frontends = !stackStartPlan(env, origins).deferPages && env.REZICS_WALK_DEFER_FRONTENDS !== '1';
  const composedKernel = env.REZICS_WALK_DEFER_FRONTENDS === '1';
  return [
    ['bun', 'services/auth/scripts/dev-stack.ts', 'host'],
    ...(frontends
      ? [
          ['bun', 'services/auth/scripts/dev-stack.ts', 'pages'],
          ['bun', 'services/auth/scripts/dev-stack.ts', 'web'],
        ]
      : []),
    ...(composedKernel ? [] : [['bun', 'run', '--cwd', 'services/kernel', walk ? 'start' : 'dev']]),
  ];
}

/** Deferred walks skip OpenSearch: account HTTP does not use catalogue search. */
export function walkSetupScripts(env: Record<string, string | undefined> = process.env): string[][] {
  return [
    ['services/kernel/scripts/database.ts', 'up'],
    ['services/kernel/scripts/presence-redis.ts', 'up'],
    ...(env.REZICS_WALK_DEFER_FRONTENDS === '1' ? [] : [['services/kernel/scripts/search.ts', 'up']]),
    ['services/auth/scripts/dev-stack.ts', 'setup'],
  ];
}

type DevelopmentService = 'identity' | 'kernel' | 'pages' | 'web';

/** Web compiles independently; readiness still requires the original native dependency order. */
export async function startDevelopmentServices<Child>(
  mode: 'complete' | 'walk' | 'native',
  host: {
    launch(service: DevelopmentService): Child;
    ready(service: DevelopmentService, children: Child[]): Promise<void>;
    stopping(): boolean;
  },
): Promise<void> {
  const children: Child[] = [];
  const launch = (service: DevelopmentService) => {
    const child = host.launch(service);
    children.push(child);
    return child;
  };
  // Each gate monitors every started child, including Web while native services are still booting.
  const ready = (service: DevelopmentService, child: Child) =>
    host.ready(service, [child, ...children.filter((other) => other !== child)]);
  const identity = launch('identity');
  // The mounted bindings have already been captured. Web does no native discovery during its cold compilation.
  const web = mode === 'complete' ? launch('web') : undefined;
  await ready('identity', identity);
  if (host.stopping() || mode === 'native') return;
  if (mode === 'walk') {
    const pages = launch('pages');
    await ready('pages', pages);
    if (host.stopping()) return;
  }
  const kernel = launch('kernel');
  await ready('kernel', kernel);
  if (host.stopping()) return;
  if (mode === 'complete') {
    const pages = launch('pages');
    await ready('pages', pages);
    if (host.stopping()) return;
    await ready('web', web!);
  }
}

/** Starts and owns the documented stack; deferred walks keep their existing smaller service set. */
async function start() {
  const kernelEnvironmentValues = await kernelEnvironment();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...kernelEnvironmentValues,
    ...developmentKernelBindings(),
  };
  if (importCatalogueWalk() && env.REZICS_WALK_STACK_SLOT && process.env.KERNEL_WRITE_RATE_OVERRIDES) {
    type Overrides = Record<string, Record<string, unknown>>;
    const stored = JSON.parse(kernelEnvironmentValues.KERNEL_WRITE_RATE_OVERRIDES ?? '{}') as Overrides;
    const supplied = JSON.parse(process.env.KERNEL_WRITE_RATE_OVERRIDES) as Overrides;
    for (const [rateClass, families] of Object.entries(supplied)) {
      stored[rateClass] = { ...stored[rateClass], ...families };
    }
    env.KERNEL_WRITE_RATE_OVERRIDES = JSON.stringify(stored);
  }
  // Walk fixture keys survive kernel .env, which can contain a developer's Stripe bindings.
  if (process.env.STRIPE_SECRET_KEY === 'sk_test_walk_commerce') {
    Object.assign(env, {
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
      STRIPE_API_HOST: process.env.STRIPE_API_HOST,
      STRIPE_WEBHOOK_SECRETS: process.env.STRIPE_WEBHOOK_SECRETS,
      STRIPE_MANAGED_PAYMENTS: process.env.STRIPE_MANAGED_PAYMENTS,
      CHECKOUT_SUCCESS_URL: process.env.CHECKOUT_SUCCESS_URL,
      CHECKOUT_CANCEL_URL: process.env.CHECKOUT_CANCEL_URL,
    });
  }
  const plan = stackStartPlan(env, origins);
  const identityLine = ownerProcessIdentity();
  console.info(stackPhaseLine('owner', identityLine));
  const children: ReturnType<typeof Bun.spawn>[] = [];
  const commands: string[][] = [];
  const environments: NodeJS.ProcessEnv[] = [];
  const spawnChild = (command: string[], environment: NodeJS.ProcessEnv, stdout: 'inherit' | 'pipe' = 'inherit') =>
    Bun.spawn(command, { cwd: root, env: environment, stdin: 'inherit', stdout, stderr: 'inherit' });
  const launch = (command: string[], stdout: 'inherit' | 'pipe' = 'inherit', environment = env) => {
    const child = spawnChild(command, environment, stdout);
    children.push(child);
    commands.push(command);
    environments.push(environment);
    return child;
  };
  let stopping = false;
  let resolveStop: (() => void) | undefined;
  const stopped = new Promise<void>((resolve) => {
    resolveStop = resolve;
  });
  const supervise = async (index: number) => {
    for (;;) {
      await children[index]!.exited;
      if (stopping) return;
      await Bun.sleep(1_000);
      if (stopping) return;
      console.error(`walk: ${commands[index]!.slice(-2).join(' ')} exited; restarting`);
      const child = spawnChild(commands[index]!, environments[index]!);
      children[index] = child;
      if (stopping) {
        await stopSpawned(child);
        return;
      }
    }
  };
  const stop = () => {
    stopping = true;
    resolveStop?.();
    void stopChildren(children);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    Object.assign(env, await phase('runtime-native-preparation', () => prepareDevelopmentNative(env)));
    if (stopping) return;
    // Native runtime startup creates physical schema objects. Capture the mounted declarations before that DDL;
    // pages and Web use these bindings throughout this owned run, including supervised restarts.
    const frontendInputs =
      env.REZICS_WALK_DEFER_FRONTENDS === '1'
        ? undefined
        : await phase('frontend-bindings', async () => ({
            environment: env,
            kernelEnvironment: kernelEnvironmentValues,
            website: await developmentWebsiteConfiguration(kernelEnvironmentValues),
            keys: await developmentKeys(),
          }));
    const launchFrontend = (action: 'pages' | 'web') => {
      const prepared = developmentFrontendProcess(action, [], frontendInputs!);
      return launch(prepared.command, 'inherit', prepared.environment);
    };
    if (stopping) return;
    const nativeOnly = env.REZICS_WALK_DEFER_FRONTENDS === '1';
    await startDevelopmentServices(nativeOnly ? 'native' : plan.deferPages ? 'walk' : 'complete', {
      stopping: () => stopping,
      launch(service) {
        switch (service) {
          case 'identity':
            return launch(['bun', 'services/auth/scripts/dev-stack.ts', 'host'], 'pipe');
          case 'kernel':
            return launch(plan.kernel);
          case 'pages':
            return launchFrontend('pages');
          case 'web': {
            const child = launchFrontend('web');
            console.info(stackPhaseLine('web-launched', `pid=${child.pid}`));
            return child;
          }
        }
      },
      async ready(service, children) {
        if (service === 'identity') {
          await phase(
            'worker',
            Promise.race([
              untilOutput(children[0]!, 'Worker ready'),
              ...children.slice(1).map(async (child) => {
                const code = await child.exited;
                throw new Error(`walk: process exited (${code}) before Worker readiness`);
              }),
            ]),
          );
        }
        const urls = {
          identity: nativeOnly ? [...plan.nativeReady, `${origins.kernel}/health`] : plan.nativeReady,
          kernel: plan.kernelReady,
          pages: [
            plan.deferPages ? issuerJwksUrl(origins.issuer) : `${origins.issuer}/.well-known/openid-configuration`,
          ],
          web: [`${origins.web}${SEEDED_WEB_READY_PATH}`],
        };
        await phase(service, untilReady(urls[service], children));
      },
    });
    if (stopping) return;
    await Promise.race([stopped, ...children.map((_, index) => supervise(index))]);
    process.exitCode = 0;
  } finally {
    stopping = true;
    await stopChildren(children);
    disposeDevelopmentNative();
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

/** Names the startup phase that failed, so the stack output says which dependency was missing. */
async function phase<T>(name: string, work: Promise<T> | (() => T | Promise<T>)): Promise<T> {
  return await nativePhase(name, () => (typeof work === 'function' ? work() : work));
}

/** Search the whole arriving chunk; retain only enough text to recognize a split marker. */
export function outputMarker(marker: string): (chunk: string) => boolean {
  let suffix = '';
  let seen = false;
  return (chunk) => {
    if (!seen) {
      const text = suffix + chunk;
      seen = text.includes(marker);
      suffix = text.slice(text.length - marker.length + 1);
    }
    return seen;
  };
}

/** Resolves once `child` prints `marker`; its output keeps flowing to this process's stdout for the child's lifetime. */
async function untilOutput(child: ReturnType<typeof Bun.spawn>, marker: string): Promise<void> {
  const decoder = new TextDecoder();
  const containsMarker = outputMarker(marker);
  let seen = false;
  const pump = (async () => {
    for await (const chunk of child.stdout as ReadableStream<Uint8Array>) {
      const text = decoder.decode(chunk, { stream: true });
      process.stdout.write(text);
      seen = containsMarker(text);
    }
  })();
  pump.catch(() => {});
  const deadline = Date.now() + 600_000;
  while (!seen) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(`walk: "${marker}" was not printed; the process exited (${child.exitCode ?? child.signalCode})`);
    if (Date.now() > deadline) throw new Error(`walk: "${marker}" was not printed within ten minutes`);
    await Bun.sleep(250);
  }
}

/** SIGTERM every running child, then SIGKILL any that outlive the grace period, so a stuck child cannot hold teardown. */
async function stopChildren(children: ReturnType<typeof Bun.spawn>[], graceMs = 30_000): Promise<void> {
  const running = () => children.filter((child) => child.exitCode === null && child.signalCode === null);
  for (const child of running()) child.kill('SIGTERM');
  const exits = Promise.all(children.map((child) => child.exited));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outlived = await Promise.race([
    exits.then(() => false),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(true), graceMs);
    }),
  ]);
  clearTimeout(timer);
  if (outlived) for (const child of running()) child.kill('SIGKILL');
  await exits;
}
const SIGNAL_NUMBERS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 } as const;

/** Cleanup passes its own bound: a probe timeout is too short to remove a busy container or volume. */
function dockerOutput(args: string[], timeoutMs?: number): string {
  return runDocker(args, timeoutMs === undefined ? {} : { timeout: timeoutMs });
}

/** Removes the task's containers and volumes that exist, so a partial start tears down completely. */
function removeWalkStack(names: WalkNames, required = true): void {
  try {
    for (const container of [names.database, names.search, names.presence]) {
      if (!dockerOutput(['ps', '-aq', '--filter', `name=^${container}$`])) continue;
      try {
        dockerOutput(['kill', container], 15_000);
      } catch {
        // Already stopped, Created, or removing.
      }
      try {
        dockerOutput(['rm', '-f', '-v', container], WALK_DOCKER_REMOVE_MS);
      } catch (error) {
        if (required) throw error;
        console.error(`walk: docker rm ${container} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const volume of [names.database, names.search]) {
      if (!dockerOutput(['volume', 'ls', '-q', '--filter', `name=^${volume}$`])) continue;
      try {
        dockerOutput(['volume', 'rm', volume], WALK_DOCKER_REMOVE_MS);
      } catch (error) {
        if (required) throw error;
        console.error(
          `walk: docker volume rm ${volume} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  } catch (error) {
    if (required) throw error;
    console.error(error);
  }
}

/** Resolves when every URL answers; fails when the stack exits first or the compile window elapses. */
async function untilReady(
  urls: string[],
  starting: ReturnType<typeof Bun.spawn> | readonly ReturnType<typeof Bun.spawn>[],
): Promise<void> {
  const processes = Array.isArray(starting) ? starting : [starting as ReturnType<typeof Bun.spawn>];
  await waitUntilWalkReady({ urls, children: processes });
}

export function startSeededFrontends(): Promise<{ stop(): Promise<void> }> {
  return startSeededWalkFrontends(root, origins);
}

/**
 * Runs `command` against one walk stack: admission, the stack `dev:infra` and `dev` start, then teardown when the
 * command ends or the attempt is signalled. The task must request native or browser acceptance.
 */
export async function runWalk(
  command: string[],
  portsAvailable: typeof walkStackPortsAvailable = walkStackPortsAvailable,
): Promise<number> {
  const task = walkAcceptanceId(process.env);
  if (!task) throw new Error('A walk requires GOAL_TASK_ID and native or browser scope in GOAL_ACCEPTANCE_REQUIRES');
  if (ordinaryAuthWalk() && !walkAcceptanceId(process.env, 'native'))
    throw new Error('An ordinary Auth fixture requires native acceptance');
  if (deviceAuthorizationWalk() && !walkAcceptanceId(process.env, 'native'))
    throw new Error('The device authorization fixture requires native acceptance');
  if (firstPublicWebWalk() && (!walkAcceptanceId(process.env, 'native') || !walkAcceptanceId(process.env, 'browser')))
    throw new Error('The first-public Web fixture requires native and browser acceptance');
  if ([ordinaryAuthWalk(), importCatalogueWalk(), firstPublicWebWalk()].filter(Boolean).length > 1)
    throw new Error('Select one fixture scope for the walk');
  if (command.length === 0)
    throw new Error(
      'Usage: bun services/auth/scripts/dev-stack.ts walk [--import-catalogue|--first-public-web] -- <command...>',
    );
  const prebuildCatalogueWeb = catalogueWalkNeedsWeb(command);
  const controller = new AbortController();
  let current: ReturnType<typeof Bun.spawn> | undefined;
  let interrupted: keyof typeof SIGNAL_NUMBERS | undefined;
  const handlers = (Object.keys(SIGNAL_NUMBERS) as (keyof typeof SIGNAL_NUMBERS)[]).map((signal) => {
    const handler = () => {
      interrupted ??= signal;
      controller.abort();
      current?.kill(signal);
    };
    process.on(signal, handler);
    return [signal, handler] as const;
  });
  let slot: StackSlot | undefined;
  let code = 0;
  const blocked = new Set<number>();
  const recordSetup = async (script: string[], env: Record<string, string>) => {
    const child = Bun.spawn([process.execPath, ...script], {
      cwd: root,
      env,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    });
    current = child;
    let stdout = '';
    let stderr = '';
    const pump = async (stream: ReadableStream<Uint8Array> | number | undefined, write: (text: string) => void) => {
      if (stream === undefined || typeof stream === 'number') return;
      for await (const chunk of stream) {
        const text = Buffer.from(chunk).toString();
        write(text);
      }
    };
    const [, , status] = await Promise.all([
      pump(child.stdout, (text) => {
        stdout += text;
        process.stdout.write(text);
      }),
      pump(child.stderr, (text) => {
        stderr += text;
        process.stderr.write(text);
      }),
      child.exited,
    ]);
    return { status, recorded: `${stdout}${stderr}` };
  };
  const kernelEnvFile = resolve(root, 'services/kernel/.env');
  const webVarsFile = resolve(root, 'apps/web/.dev.vars');
  const kernelEnvSnapshot = await snapshotPrivateFile(kernelEnvFile);
  const webVarsSnapshot = await snapshotPrivateFile(webVarsFile);
  try {
    while (true) {
      slot = await admitWalkStack(task, process.env, root, controller.signal, blocked, portsAvailable);
      const names = walkStackNames(task, slot.index!);
      const env = walkProcessEnvironment(task, slot.index!);
      delete env[catalogueWebDigest];
      delete env[catalogueWebOutputEnv];
      const ports = walkStackPorts(slot.index!);
      let starting: ReturnType<typeof Bun.spawn> | undefined;
      let walkFailure: unknown;
      let occupiedSlot: number | undefined;
      let webOutput: string | undefined;
      let stripe: { port: number; webhookSecret: string; stop(): void } | undefined;
      try {
        try {
          if (developmentShowcaseWalk()) {
            const { startFakeStripe } = await import('../../kernel/test/commerce/support/fake-stripe.ts');
            stripe = startFakeStripe();
            Object.assign(env, walkCommerceProviderEnvironment(stripe.port, stripe.webhookSecret));
          }
          removeWalkStack(names); // an interrupted attempt of this slot may have left its stack behind
          if (importCatalogueWalk()) {
            await privateFile(
              kernelEnvFile,
              updateEnvironmentText(kernelEnvSnapshot ?? '', {
                KERNEL_ROUTE_KEY: catalogueWalkRouteKey().toString('base64url'),
              }),
            );
          }
          for (const script of walkSetupScripts(env)) {
            // A setup step that fails once is retried: a busy host can time out a container start.
            let status = 1;
            for (let attempt = 0; attempt < 2 && status !== 0; attempt++) {
              const result = await recordSetup(script, env);
              status = result.status;
              const allocated = walkPublishedPortAllocated(status, result.recorded, slot.index!);
              if (allocated) {
                occupiedSlot = allocated.index;
                throw allocated;
              }
              if (status !== 0 && attempt === 0 && script[1] === 'up' && script[0]?.endsWith('database.ts'))
                removeWalkStack(names);
            }
            if (status !== 0) throw new Error(`walk: ${script.join(' ')} failed`);
          }
          if (prebuildCatalogueWeb) {
            controller.signal.throwIfAborted();
            env[catalogueWebDigest] = webBindingsDigest(await readFile(webVarsFile, 'utf8'));
            webOutput = await mkdtemp(resolve(root, '.temp/compiled-catalogue-web-'));
            env[catalogueWebOutputEnv] = webOutput;
            const lifetime = new StackFixtureLifetime(WALK_READY_DEADLINE_MS);
            const cancelBuild = () => lifetime.cancel(controller.signal.reason);
            controller.signal.addEventListener('abort', cancelBuild, { once: true });
            if (controller.signal.aborted) cancelBuild();
            try {
              await lifetime.command(
                'catalogue-web-build',
                [process.execPath, import.meta.path, 'web', '--build-bundled'],
                {
                  cwd: root,
                  env,
                  progress: true,
                },
              );
            } finally {
              controller.signal.removeEventListener('abort', cancelBuild);
              await lifetime.close();
            }
          }
          const log = walkStackLogPath(root, task);
          await mkdir(dirname(log), { recursive: true });
          // Every walk creates a new database, so retire old native identifiers even when slot URLs are reused.
          const kernelEnv = await kernelEnvironment();
          if (kernelEnv.DATABASE_URL) await resetWalkSeedJournals(root, kernelEnv.DATABASE_URL);
          controller.signal.throwIfAborted();
          // Both streams inherit one open file description. Separate Bun.file opens have independent offsets.
          const output = await open(log, 'w', 0o600);
          try {
            await output.chmod(0o600);
            starting = current = Bun.spawn([process.execPath, 'services/auth/scripts/dev-stack.ts', 'start'], {
              cwd: root,
              env,
              stdin: 'ignore',
              stdout: output.fd,
              stderr: output.fd,
            });
          } finally {
            await output.close();
          }
          // An admitted stack's frontends start after its journey seeds, so readiness is Auth JWKS and Kernel only.
          const plan = stackStartPlan(env, {
            web: `http://127.0.0.1:${ports.web}`,
            issuer: `http://127.0.0.1:${ports.issuer}`,
            native: `http://127.0.0.1:${ports.native}`,
            kernel: `http://127.0.0.1:${ports.kernel}`,
          });
          await untilReady(
            [
              ...plan.nativeReady,
              ...(env.REZICS_WALK_DEFER_FRONTENDS === '1'
                ? [`http://127.0.0.1:${ports.kernel}/health`]
                : plan.kernelReady),
            ],
            starting,
          );
          current = Bun.spawn(command, { env, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' });
          code = await current.exited;
          if (code !== 0 && importCatalogueWalk()) {
            // Full journeys retain the last producer observation and relay status from the private log.
            const recorded = Bun.file(log);
            const end = recorded.size;
            const tail = await recorded
              .slice(Math.max(0, end - 65_536), end)
              .text()
              .catch(() => '');
            const prefix = 'Semantic subject GET 503 reason=';
            const wait = tail
              .split('\n')
              .findLast(
                (line) => line.startsWith(prefix) && walkSubjectReadReason(line.slice(prefix.length)) !== undefined,
              );
            const relay = tail
              .match(
                /^Relay semantic_links (?:failed on partition \d+\b|stopped at partition \d+ position \d+: (?:gap|epoch|unknown_type|invalid_data)\b)/gm,
              )
              ?.at(-1);
            if (wait) console.error(wait);
            if (relay) console.error(relay);
            if (importCatalogueLinkTraceEnabled(env)) {
              try {
                const start = Math.max(0, end - 2_000_000);
                const trace = importCatalogueLinkTraceLines(await recorded.slice(start, end).text(), start !== 0);
                const directory = resolve(root, '.temp/imports-walk');
                await mkdir(directory, { recursive: true, mode: 0o700 });
                await privateFile(resolve(directory, 'links-relay-trace.log'), trace ? trace + '\n' : '');
              } catch {
                console.warn('walk: could not retain the private Importer link trace');
              }
            }
          }
        } catch (error) {
          walkFailure = error;
          throw error;
        } finally {
          stripe?.stop();
          try {
            try {
              if (starting) await stopSpawned(starting);
              removeWalkStack(names);
            } finally {
              if (webOutput) await rm(webOutput, { recursive: true, force: true });
            }
          } catch (cleanupError) {
            if (walkFailure) throw retainOriginalAndCleanupFailure(walkFailure, cleanupError, 'walk failed');
            throw cleanupError;
          }
        }
        break;
      } catch (error) {
        if (occupiedSlot !== undefined && interrupted === undefined) {
          blocked.add(occupiedSlot);
          await slot.release();
          slot = undefined;
          if (blocked.size < walkStackLimit(process.env)) {
            console.error(`walk: slot ${occupiedSlot} published port is already allocated; admitting another`);
            continue;
          }
        }
        throw error;
      }
    }
  } catch (error) {
    if (interrupted === undefined) throw error;
    console.error(firstRedactedDiagnostic(error instanceof Error ? error.message : String(error)));
  } finally {
    for (const [signal, handler] of handlers) process.off(signal, handler);
    const cleanup = await Promise.allSettled([
      restorePrivateFile(kernelEnvFile, kernelEnvSnapshot),
      restorePrivateFile(webVarsFile, webVarsSnapshot),
      slot?.release(),
    ]);
    const failures = cleanup.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
    if (failures.length) throw new AggregateError(failures, 'walk binding and slot cleanup failed');
  }
  return interrupted === undefined ? code : 128 + SIGNAL_NUMBERS[interrupted];
}

if (import.meta.main) {
  try {
    const action = process.argv[2];
    if (action === 'setup') await setup();
    else if (action === 'reset') {
      await resetLocalContentMedia();
      await retireDevelopmentSeedState();
      const keys = await developmentKeys();
      if (keys.bootstrapPassword) {
        delete keys.bootstrapPassword;
        await privateFile(resolve(state, 'keys.json'), JSON.stringify(keys));
      }
      await setup();
    } else if (action === 'page-data-definitions') {
      const mode = process.argv[3];
      if (mode !== '--check' && mode !== '--activate') throw new Error('Use page-data-definitions --check|--activate');
      await pageDataDefinitions(mode === '--activate');
    } else if (action === 'host') await serveHost();
    else if (action === 'persona') {
      const composition = await assemble();
      try {
        const person = await provisionPersona(composition);
        printPersona(composition.keys, person.accountId);
      } finally {
        await composition.stop();
      }
    } else if (action === 'prepare-admitted-web') {
      try {
        await sendAdmittedWebBindings();
      } catch {
        process.exitCode = 1;
      }
    } else if (action === 'pages' || action === 'web') await launch(action, process.argv.slice(3));
    else if (action === 'kernel') await launchManagedKernel();
    else if (action === 'start') await start();
    else if (action === 'walk') {
      const rest = process.argv.slice(3);
      if (rest[0] === '--import-catalogue') {
        process.env.REZICS_WALK_IMPORT_CATALOGUE = '1';
        rest.shift();
      } else if (rest[0] === '--first-public-web') {
        process.env.REZICS_WALK_FIRST_PUBLIC_WEB = '1';
        rest.shift();
      }
      // The walk has settled its resources before returning the child status.
      process.exit(await runWalk(rest[0] === '--' ? rest.slice(1) : rest));
    } else throw new Error('Use setup, start, host, kernel, pages, web, persona or walk');
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}
