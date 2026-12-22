import { VAULT_GATE_ACTION } from '@rezics/access';
import type { Pool } from 'pg';
import type { AuthenticationConfig } from '../src/access/authenticate.ts';
import { AuthenticationError } from '../src/access/contract/authentication.ts';
import { GrantDeniedError } from '../src/access/contract/errors.ts';
import { deadlineFor } from '../src/request/deadline.ts';
import { routeOf } from '../src/route/route.ts';
import { withGovernancePool } from './bootstrap-governance.ts';
import { withVaultGrantor } from './vault-grantor.ts';

export async function changeVaultGrant(
  pool: Pool,
  bearer: string,
  operation: 'grant' | 'revoke',
  accountId: string,
  key: string,
  auth?: AuthenticationConfig,
) {
  const { createAccess } = await import('../src/access/factory.ts');
  const { PLATFORM_RESOURCE } = await import('../src/access/governance-reach.ts');
  const { createGrantCommands } = await import('../src/access/grant-commands.ts');
  const access = createAccess({
    actions: new Map([['access:grant', { anonymous: false }]]),
    ...(auth ? { auth } : {}),
  });
  const deadline = deadlineFor(10_000);
  const actor = await access.authenticate(bearer, { pool, deadline });
  const commands = createGrantCommands({ pool, access, managementAction: 'access:grant' });
  const command = operation === 'grant' ? commands.create : commands.revoke;
  const { transactionId, replayed } = await command(
    { pool, actor, deadline },
    {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: accountId },
      actions: [VAULT_GATE_ACTION],
      valid: '(,)',
      key,
    },
  );
  return { operation, accountId, transactionId, replayed };
}

async function main() {
  const [operation, accountId, key, flag, governor, extra] = process.argv.slice(2);
  if (
    (operation !== 'grant' && operation !== 'revoke') ||
    !accountId ||
    routeOf(accountId) === null ||
    !key ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(key) ||
    (flag !== undefined && (flag !== '--governor' || !governor || routeOf(governor) === null)) ||
    extra !== undefined ||
    process.stdin.isTTY
  ) {
    console.error('Usage: bun services/kernel/scripts/vault-grant.ts grant|revoke <account-id> <key> [--governor <id>]');
    console.error('Pipe a password and optional TOTP on separate lines with --governor, or an Auth bearer without it.');
    process.exitCode = 1;
    return;
  }
  const input = await Bun.stdin.text();
  if (!input || input.length > 4096) throw new AuthenticationError(401, 'Bearer');
  const result = await withGovernancePool((pool) => {
    const run = (bearer: string) => changeVaultGrant(pool, bearer, operation, accountId, key);
    return governor ? withVaultGrantor(process.env.AUTH_ISSUER ?? '', governor, input, run) : run(input.trim());
  });
  console.info(JSON.stringify(result));
}

if (import.meta.main) {
  await main().catch((error: unknown) => {
    if (error instanceof AuthenticationError)
      console.error('Auth refused the request. Check the issuer, grantor client and any required authenticator code.');
    else if (error instanceof GrantDeniedError)
      console.error('Vault grant denied. Check authority, account and interval.');
    else console.error('Vault grant unconfirmed. Check deployment configuration and retry with the same key.');
    process.exitCode = 1;
  });
}
