import type { Pool } from 'pg';

export const ACCOUNT_AGENT_PAGE_SIZE = 100;

type Cursor = Readonly<{ route: number; accountId: string }>;

/** Return a reusable exclusive cursor only after the entire page commits.
 * No names survive the scan checkout. Each command locks its current source.
 */
export async function ensureAccountAgentPage(pool: Pool, after?: Cursor) {
  const { withConnection } = await import('../src/database/pool.ts');
  const { default: pageActiveAccounts } = await import('../src/access/account-agent-active-page.sql');
  const { ensureAccountAgent } = await import('../src/semantic/account-agents.ts');
  const page = await withConnection(pool, (client) =>
    pageActiveAccounts.run(client, {
      after_route: after?.route ?? -1,
      after_account_id: after?.accountId ?? '00000000-0000-0000-0000-000000000000',
      page_size: ACCOUNT_AGENT_PAGE_SIZE,
    }),
  );
  for (const { accountId, revision, mainPosition } of page) {
    await ensureAccountAgent(pool, { account: accountId, projection: { revision, mainPosition } });
  }
  const last = page.at(-1);
  const next = last && page.length === ACCOUNT_AGENT_PAGE_SIZE ? { route: last.route, accountId: last.accountId } : null;
  return { ensured: page.length, next };
}

export async function ensureActiveAccountAgents(pool: Pool): Promise<number> {
  let after: Cursor | undefined;
  let ensured = 0;
  while (true) {
    const page = await ensureAccountAgentPage(pool, after);
    ensured += page.ensured;
    if (!page.next) return ensured;
    after = page.next;
  }
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl?.trim()) throw new Error('DATABASE_URL is required');
  await import('reylo/register');
  const { installNativeHistoryPreload } = await import('../src/composition/preload.ts');
  const { initializeEventTypes } = await import('../src/events/catalogue.ts');
  const { readMainConfig, connectMainAuthority } = await import('../src/composition/main-transport.ts');
  const { bindMainAuthority } = await import('../src/command/main-protocol.ts');
  const { createPool } = await import('../src/database/pool.ts');
  installNativeHistoryPreload();
  initializeEventTypes();
  const pool = createPool(databaseUrl);
  try {
    const main = readMainConfig(process.env);
    if (main) bindMainAuthority(pool, connectMainAuthority(main));
    const ensured = await ensureActiveAccountAgents(pool);
    console.info(`Ensured account agents for ${ensured} active accounts`);
  } finally {
    await pool.end();
  }
}
