import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WEBSITE_ORIGIN_LIMIT, websiteOriginFields } from '../../packages/auth-contract/src/website-origins.ts';
import { exactHttpsOrigin } from '../../apps/web/src/product-entry-config.ts';
import { siteZoneBindings, type SiteZoneEnvironment } from '../../apps/web/src/zones/site-entry.ts';
import { migrationStores, targets, type Candidate, type Environment, type Store, type Target } from './catalogue.ts';
import {
  approvedProductOrigins,
  bindProductHosts,
  requireRegistration,
  websiteOrigins,
  type Hosting,
} from './product-hosts.ts';

export const repository = 'rezics/rezics-next';
export function run(args: string[], cwd?: string, visible = false) {
  const [cmd, ...rest] = args;
  try {
    return (
      execFileSync(cmd!, rest, {
        cwd,
        encoding: 'utf8',
        timeout: 600_000,
        stdio: visible ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
      })?.trim() ?? ''
    );
  } catch (error) {
    // Do not print subprocess arguments, environment, expanded Compose configuration or secret bindings.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ETIMEDOUT') throw Error(cmd + ' timed out after 600 seconds.');
    if (code === 'ENOENT') throw Error(cmd + ' could not start. Check the tool and working directory.');
    throw Error(cmd + ' failed. Check the current release step.');
  }
}
export function read(path: string) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw Error('Missing or invalid JSON file ' + path);
  }
}
export function digest(path: string) {
  return 'sha256:' + createHash('sha256').update(readFileSync(path)).digest('hex');
}

export type Profile = {
  environment: Environment;
  domain: string;
  context: string;
  root: string;
  configRevision: string;
  accountPort: number;
  dockerHost?: string;
  productOrigins?: string[];
  hosting?: Hosting;
};
export function profile(environment: Environment, root: string): Profile {
  const { domain, context, configRevision, accountPort = 3100, productOrigins } = read(join(root, 'config.json'));
  if (
    typeof domain !== 'string' ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ||
    typeof context !== 'string' ||
    !/^[\w.-]+$/.test(context) ||
    typeof configRevision !== 'string' ||
    !/^[\w.-]+$/.test(configRevision)
  )
    throw Error('Expected domain, Docker context and configRevision in config.json');
  if ((domain === 'rezics.com') !== (environment === 'production'))
    throw Error('Use separate production and staging domains');
  if (!Number.isSafeInteger(accountPort) || accountPort < 1024 || accountPort > 55535)
    throw Error('Expected a valid Account origin port');
  if ((context === 'rezics-production') !== (environment === 'production'))
    throw Error('Use separate production and staging contexts');
  return {
    environment,
    domain,
    context,
    root,
    configRevision,
    accountPort,
    productOrigins: approvedProductOrigins(domain, productOrigins),
  };
}
function project(p: Profile) {
  return 'rezics-' + p.environment;
}
const docker = (p: Profile) => (p.dockerHost ? ['docker', '--host', p.dockerHost] : ['docker', '--context', p.context]);
function image(c: Candidate) {
  return 'ghcr.io/' + repository + '/' + c.component + '@' + c.digest;
}
function url(p: Profile, name: Target) {
  return 'https://' + (name === 'account-web' ? 'auth.' : '') + p.domain;
}

export async function live(
  p: Profile,
  c: Candidate & { configRevision?: string; bindingId?: string },
  confirmAttempt = false,
) {
  if ('worker' in targets[c.component]) {
    if (confirmAttempt && !c.bindingId) return false;
    const response = await fetch(url(p, c.component) + '/.well-known/rezics-build', {
      signal: AbortSignal.timeout(6000),
      redirect: 'error',
      cache: 'no-store',
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { revision?: string; digest?: string; bindingId?: string };
    return (
      result.revision === c.revision &&
      result.digest === c.digest &&
      (c.bindingId === undefined || result.bindingId === c.bindingId)
    );
  }
  const main = c.component === 'main-api' || c.component === 'main-worker';
  if (main && !/^[a-f0-9]{40}$/.test(c.revision)) return false;
  // Compare inside Docker. No environment bindings are returned to the release tool.
  const revision = main
    ? `{{range .Config.Env}}{{if eq . "MAIN_AUTHORITY_REVISION=${c.revision}"}} matched{{end}}{{end}}`
    : '';
  const attempt = confirmAttempt
    ? ' {{index .Config.Labels "com.rezics.run"}} {{index .Config.Labels "com.rezics.attempt"}}'
    : '';
  const result = run([
    ...docker(p),
    'inspect',
    '--format',
    '{{.Config.Image}} {{.State.Status}} {{.State.Health.Status}} {{index .Config.Labels "com.rezics.config"}}' +
      revision +
      attempt,
    project(p) + '-' + c.component,
  ]);
  const expected = image(c) + ' running healthy ' + (c.configRevision ?? p.configRevision) + (main ? ' matched' : '');
  return result === expected + (confirmAttempt ? ' ' + c.run + ' ' + c.attempt : '');
}

function projection(p: Profile, account: Candidate) {
  return join(p.root, 'catalogue-' + account.digest.slice(7) + '.json');
}

export function containers(p: Profile, c: Candidate, dir: string) {
  const name = c.component;
  const entry = targets[name];
  if (!('port' in entry)) throw Error('Expected Docker component');
  const network = project(p);
  const env = join(p.root, name + '.env');
  if (!existsSync(env)) throw Error('Missing ' + env);
  const worker = name === 'main-worker';
  const port = (n: number) => '127.0.0.1:' + (p.environment === 'production' ? n : n + 10000);
  const ports = entry.port ? [port(name === 'account-api' ? p.accountPort : entry.port) + ':8080'] : [];
  if (name === 'account-api') ports.push(port(3101) + ':8081');
  const journal = name === 'vault-sync';
  const compose = {
    services: {
      [name]: {
        image: image(c),
        container_name: network + '-' + name,
        restart: 'unless-stopped',
        env_file: [{ path: env, format: 'raw' }],
        ports,
        stop_grace_period: '120s',
        labels: {
          'com.rezics.config': p.configRevision,
          'com.rezics.run': c.run,
          'com.rezics.attempt': String(c.attempt),
        },
        ...(journal
          ? {
              volumes: ['erasures:/var/lib/rezics'],
              environment: {
                VAULT_REQUIRE_HOSTED: 'true',
                VAULT_RECOVER: '0',
                VAULT_HOST: '0.0.0.0',
                PORT: '8080',
                VAULT_JOURNAL: '/var/lib/rezics/journal',
              },
            }
          : {}),
        ...(worker || name === 'main-api'
          ? {
              ...(worker && { tmpfs: ['/tmp'] }),
              environment: {
                MAIN_AUTHORITY_REVISION: c.revision,
                ...(worker && { REZICS_WORKER_STATUS_FILE: '/tmp/worker-status' }),
              },
            }
          : {}),
        healthcheck: {
          test: worker
            ? ['CMD', 'bun', 'src/composition/worker-health.ts']
            : ['CMD', 'bun', '-e', "process.exit((await fetch('http://127.0.0.1:8080/health')).ok?0:1)"],
          interval: '5s',
          timeout: '4s',
          start_period: '120s',
          retries: 5,
        },
      },
    },
    networks: { default: { external: true, name: network } },
    ...(journal ? { volumes: { erasures: { external: true, name: network + '-erasures' } } } : {}),
  };
  const file = join(dir, 'compose.json');
  writeFileSync(file, JSON.stringify(compose));
  const command = [...docker(p), 'compose', '--project-name', network + '-' + name, '--file', file];
  run([...command, 'config', '--quiet']);
  run([...docker(p), 'network', 'inspect', network, '--format', '{{.Name}}']);
  if (journal) run([...docker(p), 'volume', 'inspect', network + '-erasures', '--format', '{{.Name}}']);
  const jobCommand = [...command, 'run', '--rm', '--no-deps', '--pull', 'never', '-T'];
  const once = [...jobCommand, name, 'bun'];
  function registration() {
    const { AUTH_SECURITY_SCOPE_CONFIGURATION, WEBSITE_SCOPES, SITE_ORIGINS } = JSON.parse(
      run([...once, 'services/auth/scripts/production.ts', 'bindings']),
    );
    if (typeof AUTH_SECURITY_SCOPE_CONFIGURATION !== 'string' || typeof WEBSITE_SCOPES !== 'string')
      throw Error('Missing registered binding inputs');
    if (p.hosting?.routes?.length) {
      const origins = websiteOrigins(url(p, 'main-web'), SITE_ORIGINS);
      if (!origins.length) throw Error('Active product hosts require a Website registration projection');
      requireRegistration(p.hosting.routes, origins);
    }
    return { AUTH_SECURITY_SCOPE_CONFIGURATION, WEBSITE_SCOPES, SITE_ORIGINS };
  }
  let checked: ReturnType<typeof registration> | undefined;
  return {
    ledger(store: Store) {
      if (!migrationStores(name).includes(store)) throw Error('Unexpected migration store');
      const script = name === 'account-api' ? 'services/auth/scripts/production.ts' : 'scripts/migrations.ts';
      const row = JSON.parse(run([...once, script, 'ledger', store]));
      const { applied, expected } = row;
      if (
        row.store !== store ||
        !Number.isSafeInteger(applied) ||
        !Number.isSafeInteger(expected) ||
        expected < 1 ||
        applied < 0 ||
        applied > expected
      )
        throw Error('Invalid migration ledger response');
      return { store, applied: Number(applied), expected: Number(expected) };
    },
    migrate(store: Store) {
      if (!migrationStores(name).includes(store)) throw Error('Unexpected migration store');
      const job =
        name === 'account-api'
          ? ['services/auth/scripts/production.ts', 'migrate', store]
          : ['scripts/migrations.ts', store];
      // An interrupted Docker client can leave the old installer running on the host.
      run([...jobCommand, '--name', network + '-migrate-' + store, name, 'bun', ...job]);
    },
    pull() {
      try {
        run([...docker(p), 'image', 'inspect', image(c), '--format', '{{.Id}}']);
      } catch {
        run([...docker(p), 'pull', image(c)], undefined, true);
      }
      if (
        run([
          ...docker(p),
          'image',
          'inspect',
          image(c),
          '--format',
          '{{index .Config.Labels "org.opencontainers.image.revision"}}',
        ]) !== c.revision
      )
        throw Error('Image revision mismatch');
      // Check both images before recording a pending change that would block Main withdrawal.
      if (name === 'account-api' && p.hosting?.routes?.length) checked = registration();
    },
    activate() {
      if (name === 'account-api') {
        // Publish by digest. Workers select only the last verified Account deployment.
        const file = projection(p, c);
        writeFileSync(file + '.tmp', JSON.stringify(checked ?? registration()));
        renameSync(file + '.tmp', file);
      }
      // One service per project. Compose stops the old writer before its replacement can acquire the journal lock.
      run([...command, 'up', '--wait', '--wait-timeout', '240', '--no-deps', '--pull', 'never', name], undefined, true);
    },
  };
}

const zoneSettings = [
  'BOOKS_ZONE_ID',
  'ASSETS_ZONE_ID',
  'CATALOGUE_ZONE_ID',
  'ZONES_DIRECTORY_ZONE_ID',
  'REALMS_DIRECTORY_ZONE_ID',
  'GUEST_SIDEBAR_ZONE_IDS',
] as const satisfies readonly (keyof SiteZoneEnvironment)[];

function bindSiteZones(version: unknown, env: Record<string, unknown>, values: Record<string, unknown>) {
  const selected: SiteZoneEnvironment = {};
  for (const key of zoneSettings) {
    delete env[key];
    if (!Object.hasOwn(values, key)) continue;
    selected[key] = values[key];
    delete values[key];
  }
  if (!Object.keys(selected).length) return;
  if (version !== 1) throw Error('This Main Web archive does not support Zone settings');

  const { targets, guest } = siteZoneBindings(selected);
  if ([...targets.values()].some((target) => target.kind === 'unavailable'))
    throw Error('Expected distinct native Zone IDs for Main Web shortcuts');
  const extras = selected.GUEST_SIDEBAR_ZONE_IDS;
  if (extras !== undefined) {
    // Web skips malformed, duplicate and excess rows. A release must account for every selected ID.
    const fixed = siteZoneBindings({ ...selected, GUEST_SIDEBAR_ZONE_IDS: undefined }).guest;
    const added = guest.length - fixed.length;
    if (typeof extras !== 'string' || !added || added !== extras.split(',').length)
      throw Error('Expected distinct GUEST_SIDEBAR_ZONE_IDS that fit the guest sidebar');
  }
  for (const [key, value] of Object.entries(selected)) env[key] = { type: 'text', value };
}

// Bind a copy of the Build Output config. Never rebuild, edit Worker modules or put credentials into the archive.
export function prepareWorker(p: Profile, c: Candidate, archive: string, dir: string, account: Candidate | undefined) {
  const entry = targets[c.component];
  if (!('worker' in entry) || digest(archive) !== c.digest) throw Error('Worker digest mismatch');
  run(['tar', '-xf', archive, '--no-same-owner'], dir);
  const path = join(dir, '.cloudflare/output/v1/workers/default/worker.config.json');
  const config = read(path);
  if (config.name !== entry.worker || config.env?.BUILD_ID?.value !== c.revision)
    throw Error('Worker name or source mismatch');
  const bindings = join(p.root, c.component + '.json');
  const values = read(bindings);
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error('Expected Worker bindings');
  const main = c.component === 'main-web';
  if (!account) throw Error('Deploy Account API before publishing a Worker');
  const catalogue = read(projection(p, account));
  // Both Workers used to reject the entire list above eight. A rollback reuses today's registrations.
  const sites = main ? values.SITE_ORIGINS : catalogue.SITE_ORIGINS;
  if (typeof sites === 'string') {
    const fields = websiteOriginFields(sites);
    if (!fields) throw Error('Invalid SITE_ORIGINS capacity');
    if (fields.length > 8) {
      const capacity = join(dir, '.cloudflare/website-origins.json');
      if (!existsSync(capacity) || read(capacity).limit !== WEBSITE_ORIGIN_LIMIT)
        throw Error('This Worker archive cannot serve more than eight Website origins');
    }
  }
  let hosting: Hosting = p.hosting ?? {};
  let bindingId: string | undefined;
  delete config.env.RELEASE_BINDING_ID;
  if (main) {
    const contract = join(dir, '.cloudflare/site-zones.json');
    const support = existsSync(contract) ? read(contract) : undefined;
    bindSiteZones(support?.version, config.env, values);
    const slot = config.env.INTERACTIVE_RENDERER_ORIGIN;
    if (slot !== undefined && (slot?.type !== 'text' || slot.value !== ''))
      throw Error('Expected an empty interactive renderer slot');
    if (Object.hasOwn(values, 'INTERACTIVE_RENDERER_ORIGIN')) {
      if (!slot) throw Error('This Main Web archive does not support interactive rendering');
      const origin = values.INTERACTIVE_RENDERER_ORIGIN;
      if (!exactHttpsOrigin(origin)) throw Error('Expected an exact HTTPS INTERACTIVE_RENDERER_ORIGIN');
      // Web and the isolated Worker also check the registrable domain against every site at runtime.
      const host = new URL(origin).hostname;
      if (host === p.domain || host.endsWith('.' + p.domain) || p.domain.endsWith('.' + host))
        throw Error('Expected a separate interactive renderer domain');
      slot.value = origin;
      delete values.INTERACTIVE_RENDERER_ORIGIN;
    }
    const compatible = support?.productHosts === 1;
    hosting = bindProductHosts(config, values, compatible, p.productOrigins ?? [], catalogue.SITE_ORIGINS, hosting);
    if (compatible) bindingId = randomUUID();
    values.WEBSITE_SCOPES = catalogue.WEBSITE_SCOPES;
  } else {
    const slot = config.env.SITE_ORIGINS;
    if (slot && (slot.type !== 'text' || slot.value !== '')) throw Error('Expected an empty Account Web origins slot');
    const accountPages = slot ? websiteOrigins(url(p, 'main-web'), catalogue.SITE_ORIGINS) : [];
    requireRegistration(hosting.routes, accountPages);
    hosting = { ...hosting, accountPages };
    if (slot) {
      config.env.SITE_ORIGINS = { type: 'text', value: accountPages.join(',') };
      bindingId = randomUUID();
    }
    values.AUTH_SECURITY_SCOPE_CONFIGURATION = catalogue.AUTH_SECURITY_SCOPE_CONFIGURATION;
  }
  const keys = main
    ? [
        'AUTH_ISSUER',
        'API_RESOURCE',
        'WEBSITE_SCOPES',
        'WEBSITE_CLIENT_ID',
        'WEBSITE_CLIENT_KEY',
        'SITE_ORIGINS',
        'PUBLIC_ORIGIN',
        'KERNEL_ORIGIN',
        'TURNSTILE_SITE_KEY',
      ]
    : ['KERNEL_ORIGIN', 'AUTH_SECURITY_SCOPE_CONFIGURATION', 'PRIVACY_CONTACT_URL', 'TURNSTILE_SITE_KEY'];
  if (
    Object.keys(values).length !== keys.length ||
    keys.some((key) => !config.env[key] || typeof values[key] !== 'string' || !values[key])
  )
    throw Error('Expected exactly these Worker bindings in ' + bindings + ': ' + keys.join(', '));
  if (
    main &&
    (values.PUBLIC_ORIGIN !== url(p, c.component) ||
      values.AUTH_ISSUER !== url(p, 'account-web') ||
      values.WEBSITE_CLIENT_ID !== 'rezics-website')
  )
    throw Error('Wrong Website registration');
  for (const key of keys) config.env[key] = { type: 'secret' };
  config.env.RELEASE_DIGEST = { type: 'text', value: c.digest };
  if (bindingId) config.env.RELEASE_BINDING_ID = { type: 'text', value: bindingId };
  if (main) {
    config.triggers.push({ type: 'fetch', pattern: p.domain + '/*' });
  } else {
    for (const trigger of config.triggers)
      trigger.pattern = trigger.pattern.replace(/^auth\.rezics\.com\//, 'auth.' + p.domain + '/');
  }
  // Wildcard SSL for SaaS requires explicit zone ownership for every production route.
  if (p.environment === 'production') {
    for (const trigger of config.triggers) {
      if (trigger.type === 'fetch') trigger.zone = p.domain;
    }
  }
  if (p.environment === 'staging') {
    config.name += '-staging';
    if (main) {
      config.env.SESSIONS.worker = config.name;
      config.env.SITEMAP_EXPORT.worker = config.name;
      for (const key of ['SITEMAP_EXPORT', 'MEDIA', 'SITEMAPS']) config.env[key].name += '-staging';
      config.env.READS_10S.namespace = '2001';
      config.env.READS_60S.namespace = '2002';
    }
  }
  writeFileSync(path, JSON.stringify(config));
  const secrets = join(dir, 'bindings.json');
  writeFileSync(secrets, JSON.stringify(values), { mode: 0o600 });
  return { secrets, hosting, bindingId };
}

export function worker(p: Profile, c: Candidate, archive: string, dir: string, account: Candidate | undefined) {
  const { secrets, hosting, bindingId } = prepareWorker(p, c, archive, dir, account);
  const cf =
    p.environment === 'production' ? cloudflare : (args: string[], cwd: string) => run(['node', cli, ...args], cwd);
  const args = ['deploy', '--prebuilt', '--secrets-file', secrets, '--tag', c.revision.slice(0, 16)];
  cf([...args, '--dry-run'], dir);
  return {
    hosting,
    bindingId,
    pull() {},
    activate() {
      cf(args, dir);
    },
  };
}

const cli = join(import.meta.dir, '../../node_modules/.bin/cf');
// Only the pinned cf process receives the operator's Cloudflare credentials.
export function cloudflare(args: string[], cwd: string) {
  const privateRoot = process.env.REZICS_SECRETS;
  if (!privateRoot) throw Error('Missing production operator profile');
  const token = read(join(privateRoot, 'rezics-token.json')).token;
  const account = read(join(privateRoot, 'secret.json')).cloudflare.tunnel.accountId;
  if (!token || !account) throw Error('Missing production Cloudflare identity');
  const result = spawnSync('node', [cli, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 600000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      CLOUDFLARE_API_TOKEN: token,
      CLOUDFLARE_ACCOUNT_ID: account,
    },
  });
  if (result.status !== 0)
    throw Error('Production Cloudflare command failed. Check operator access and the selected artifact.');
}
