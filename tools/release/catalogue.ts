// Change a capability only when a shipped wire format changes. A candidate can supply both during rollout.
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
  platform: { product: 'platform', provides: ['vault-access:1'], requires: [], port: 0 },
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
  'main-api': { product: 'main', provides: ['kernel:1'], requires: ['oidc:1'], port: 4100 },
  'main-worker': { product: 'main', provides: [], requires: ['oidc:1'], port: 0 },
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
  digest: string;
  provides: string[];
  requires: string[];
  // Change before enabling writes a previous deployment cannot read.
  dataFormat: number;
};
export function candidate(component: Target, revision: string, run: string, digest: string): Candidate {
  const { provides, requires } = targets[component];
  const dataFormat = component === 'vault-sync' || component === 'vault-web' ? 2 : 1;
  return { component, revision, run, digest, provides: [...provides], requires: [...requires], dataFormat };
}

export const migrationTargets: readonly Target[] = ['account-api', 'platform', 'main-api', 'main-worker'];
export type Installed = Partial<Record<Target, Candidate & { configRevision: string; bindingId?: string }>>;
// A rollback uses today's storage and credentials. The pre-split issuer would run
// Knowledge migrations against Platform, and old Vault clients ignore revoked sessions.
export function supportsPlatform(c: Candidate) {
  switch (c.component) {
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

export function plan(current: Installed, next: Candidate) {
  if (!supportsPlatform(next))
    throw Error('Candidate predates Platform isolation, session revocation or encrypted attachment support');
  const before = current[next.component];
  if (before && before.dataFormat !== next.dataFormat)
    throw Error('Persistent format changed. Qualify the data transition and recovery separately.');
  const after = { ...current, [next.component]: next };
  const capabilities = new Set(Object.values(after).flatMap((c) => c.provides));
  for (const c of Object.values(after)) {
    for (const requirement of c.requires) {
      if (!capabilities.has(requirement)) throw Error(c.component + ' requires ' + requirement);
    }
  }
  return {
    product: targets[next.component].product,
    component: next.component,
    from: before ?? null,
    to: next,
    unchanged: names.filter((n) => n !== next.component && current[n]),
    singleWriter: next.component === 'vault-sync',
  };
}
