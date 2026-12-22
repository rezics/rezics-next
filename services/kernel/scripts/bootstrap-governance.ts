import type { Pool } from 'pg';
import { routeOf } from '../src/route/route.ts';

class BootstrapInputError extends Error {}

export function parseBootstrapGovernanceArgs(argv: readonly string[]): { accountId: string } {
  if (argv.length !== 2 || argv[0] !== '--account') {
    throw new BootstrapInputError('Usage: bun services/kernel/scripts/bootstrap-governance.ts --account <id>');
  }
  const accountId = argv[1]!;
  if (accountId.length !== 36 || routeOf(accountId) === null) {
    throw new BootstrapInputError('--account must be a canonical routed UUID');
  }
  return { accountId };
}

/** Deployment commands use the same native command guards and receipt keys as Account. */
export async function withGovernancePool<T>(run: (pool: Pool) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url?.trim()) throw new BootstrapInputError('DATABASE_URL is required');
  // Root Bun invocations do not load services/kernel/bunfig.toml. Register the
  // native SQL loader explicitly, then import the SQL-bearing module dynamically;
  // a static import would be linked before this runtime registration executes.
  await import('reylo/register');
  const { createPool } = await import('../src/database/pool.ts');
  const { installAccountCommands } = await import('../src/composition/account-runtime.ts');
  const pool = createPool(url);
  try {
    installAccountCommands(pool);
    return await run(pool);
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const { accountId } = parseBootstrapGovernanceArgs(process.argv.slice(2));
  await withGovernancePool(async (pool) => {
    const { bootstrapGovernance } = await import('../src/access/bootstrap-governance.ts');
    await bootstrapGovernance(pool, accountId);
  });
}

if (import.meta.main) {
  await main().catch((error: unknown) => {
    // Report only public command diagnostics. Driver causes can include connection strings.
    if (error instanceof BootstrapInputError) console.error(error.message);
    else if (error instanceof Error && error.name === 'BootstrapGovernanceUnavailableError') console.error(error.name);
    else console.error('Governance bootstrap failed. Verify the database and requested account.');
    process.exitCode = 1;
  });
}
