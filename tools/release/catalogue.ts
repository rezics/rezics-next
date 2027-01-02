// Change a capability only when a shipped wire format changes. A candidate can supply both during rollout.
// Main needs both the recovery probe and the lifecycle row's mandatory attribution field.
const mainAuthority = 'main-authority:2';
export const targets = {
  'account-api': {
    product: 'account',
    provides: ['oidc:1', 'account-pages:1', 'account-admin:1', 'vault-session:1'],
    requires: [],
    port: 3100,
  },
  'account-web': {
    product: 'account',
    provides: ['account-ui:1'],
    requires: ['account-pages:1', 'account-admin:1'],
    worker: 'rezics-auth-pages',
  },
  platform: { product: 'platform', provides: ['vault-access:1', mainAuthority], requires: [], port: 0 },
  'vault-sync': {
    product: 'vault',
    provides: ['vault-sync:1', 'vault-objects:1'],
    requires: ['vault-access:1', 'vault-session:1'],
    port: 8080,
  },
  'vault-web': {
    product: 'vault',
    provides: [],
    requires: ['oidc:1', 'account-ui:1', 'vault-access:1', 'vault-sync:1', 'vault-session:1', 'vault-objects:1'],
    port: 8082,
  },
  'main-api': { product: 'main', provides: ['kernel:1'], requires: ['oidc:1', mainAuthority], port: 4100 },
  'main-worker': { product: 'main', provides: [], requires: ['oidc:1', mainAuthority], port: 0 },
  'main-web': { product: 'main', provides: [], requires: ['oidc:1', 'account-ui:1', 'kernel:1'], worker: 'rezics-web' },
} as const;
export type Target = keyof typeof targets;
export type Environment = 'staging' | 'production';
export const names = Object.keys(targets) as Target[];
export function target(value: string): Target {
  if (!Object.hasOwn(targets, value)) throw Error('Choose a component from ' + names.join(', '));
  return value as Target;
}

export type Candidate = {
  component: Target;
  revision: string;
  run: string;
  attempt: number;
  digest: string;
  provides: string[];
  requires: string[];
  // Change before enabling writes a previous deployment cannot read.
  dataFormat: number;
};
export function candidate(component: Target, revision: string, run: string, attempt: number, digest: string): Candidate {
  const { provides, requires } = targets[component];
  const dataFormat = component === 'vault-sync' || component === 'vault-web' ? 2 : 1;
  return { component, revision, run, attempt, digest, provides: [...provides], requires: [...requires], dataFormat };
}

export type Store = 'platform' | 'auth' | 'main';
export function migrationStores(name: Target): readonly Store[] {
  switch (name) {
    case 'account-api':
      return ['platform', 'auth'];
    case 'platform':
      return ['platform'];
    case 'main-api':
    case 'main-worker':
      return ['main'];
    default:
      return [];
  }
}
export type Installed = Partial<Record<Target, Candidate & { configRevision: string; bindingId?: string }>>;
// A rollback uses today's storage and credentials. The pre-split issuer would run
// Knowledge migrations against Platform. Old Vault clients ignore revoked sessions,
// and old Main processes bypass the authority decision and recovery barrier.
function supportsPlatform(c: Candidate) {
  switch (c.component) {
    case 'main-api':
    case 'main-worker':
      return c.requires.includes('oidc:1') && c.requires.includes(mainAuthority);
    case 'account-api':
      return c.provides.includes('vault-session:1') && c.provides.includes('account-admin:1');
    case 'account-web':
      return c.requires.includes('account-admin:1');
    case 'vault-sync':
      return c.requires.includes('vault-session:1') && c.provides.includes('vault-objects:1');
    case 'vault-web':
      return c.requires.includes('vault-session:1') && c.requires.includes('vault-objects:1');
    default:
      return true;
  }
}

function linked(a: Candidate, b: Candidate) {
  return a.requires.some((k) => b.provides.includes(k)) || a.provides.some((k) => b.requires.includes(k));
}

function incompatibility(current: Installed, next: Candidate, pending: Installed): string | undefined {
  if (!supportsPlatform(next))
    return 'Candidate predates Platform isolation, session revocation, encrypted attachment support or Main authority';
  const before = current[next.component];
  if (before && before.dataFormat !== next.dataFormat)
    return 'Persistent format changed. Qualify the data transition and recovery separately.';

  // An interrupted change may already be live. Include capabilities a rollback would remove.
  for (const other of Object.values(pending)) {
    if (other.component === next.component) continue;
    const peer = current[other.component];
    if ([next, before].some((c) => c && (linked(c, other) || (peer && linked(c, peer)))))
      return 'Resolve the interrupted deployment of ' + other.component + ' first';
  }
  const after = { ...current, [next.component]: next };
  // The native API and worker share one store. Neither may run beside a process that
  // can ignore a pending decision. Account and Vault remain independently deployable.
  if (targets[next.component].product === 'main' || next.component === 'platform') {
    for (const name of ['main-api', 'main-worker'] as const) {
      const active = after[name];
      const interrupted = name === next.component ? undefined : pending[name];
      if (interrupted && next.component === 'platform')
        return 'Resolve the interrupted deployment of ' + name + ' first';
      if ((active && !supportsPlatform(active)) || (interrupted && !supportsPlatform(interrupted)))
        return name + ' requires ' + mainAuthority;
    }
  }
  const capabilities = new Set(Object.values(after).flatMap((c) => c.provides));
  for (const c of Object.values(after)) {
    for (const requirement of c.requires) {
      const supplied =
        requirement === mainAuthority ? after.platform?.provides.includes(requirement) : capabilities.has(requirement);
      if (!supplied) return c.component + ' requires ' + requirement;
    }
  }
}

// The API and the recovery worker have different images. Their common input is the source commit.
// Installation and authorized reads can proceed during a staggered upgrade.
export function mainRecoveryIssue(current: Installed, next?: Candidate) {
  const api = next?.component === 'main-api' ? next : current['main-api'];
  const worker = next?.component === 'main-worker' ? next : current['main-worker'];
  const platform = next?.component === 'platform' ? next : current.platform;
  if ((api || worker) && !platform?.provides.includes(mainAuthority)) return 'Platform must provide ' + mainAuthority;
  if ((api && !supportsPlatform(api)) || (worker && !supportsPlatform(worker)))
    return 'Main requires ' + mainAuthority;
  if (!api) return;
  if (!worker) return 'No Main recovery worker installed for API revision ' + api.revision;
  if (api.revision !== worker.revision)
    return 'Main API revision ' + api.revision + ' differs from recovery worker revision ' + worker.revision;
}

export function plan(current: Installed, next: Candidate, pending: Installed = {}) {
  const issue = incompatibility(current, next, pending);
  if (issue) throw Error(issue);
  const before = current[next.component];
  return {
    product: targets[next.component].product,
    component: next.component,
    from: before ?? null,
    canFallback: !!before && !incompatibility(current, before, pending),
    to: next,
    unchanged: names.filter((n) => n !== next.component && current[n]),
    singleWriter: next.component === 'vault-sync',
    mainRecoveryIssue: mainRecoveryIssue(current, next),
  };
}
