import { useLayoutEffect, useState } from 'react';
import { ADMIN_FRESH_SECONDS, type AdminAccount, type AdminRequest } from '@rezics/auth-contract';
import { AccountHome } from '../../../account-home-view';
import { AuthShell } from '../../../frame';
import { PlatformAdminPage } from '../../../platform-admin';

const viewerId = '60000000-0000-4000-8000-000000000010';
const home = async () => ({
  kind: 'ready' as const,
  accountId: viewerId,
  governor: true as const,
  email: 'operator@example.test',
  unreviewed: false,
});
const scenarios = ['verified', 'verify', 'denied', 'stale', 'unknown'] as const;
type Args = { scenario: (typeof scenarios)[number] };

function fixture(scenario: Args['scenario']) {
  const accounts: AdminAccount[] = ['operator', 'mina-lee', 'mina_lee', null, 'reading_group_' + 'east'.repeat(12)].map(
    (handle, i) => ({
      accountId: viewerId.slice(0, -1) + i,
      handle,
      kind: i === 4 ? 'organization' : 'actor',
      state: i === 2 ? 'suspended' : 'active',
      fenced: i === 2,
      governor: i === 0,
      grants: { vault: i === 1, account_authenticator: true, device_authorization: false },
      revision: 'a'.repeat(43),
    }),
  );
  const expiresAt = Date.now() + ADMIN_FRESH_SECONDS * 1000;
  const items = Array.from({ length: 21 }, (_, i) => ({
    actorId: viewerId,
    targetId: accounts[i === 0 ? 2 : 1]!.accountId,
    at: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
    action: i === 0 ? 'account.suspend' : i % 2 ? 'access.grant.create' : 'access.grant.revoke',
    permissions: i === 0 ? [] : ['gate:vault'],
    omitted: 0,
    result: 'recorded',
  }));
  let stale = scenario === 'stale';
  return (input: AdminRequest) => {
    const { operation } = input;
    if (scenario === 'denied') return Response.json({}, { status: 403 });
    if (scenario === 'verify' || Date.now() >= expiresAt) return Response.json({}, { status: 401 });
    if (operation === 'session') return Response.json({ operation, viewerId, expiresAt });
    if (operation === 'lookup') {
      const account = accounts.find(
        (a) => a.accountId === input.identity || a.handle === input.identity.replace(/^@/, '').toLowerCase(),
      );
      return Response.json({ operation, viewerId, account: account ?? null });
    }
    if (operation === 'audit') {
      const rows = items
        .filter((row) => !input.targetId || row.targetId === input.targetId)
        .slice(Number(input.cursor));
      return Response.json({
        operation,
        viewerId,
        items: rows.slice(0, 20),
        next: rows.length > 20 ? String(Number(input.cursor) + 20) : null,
      });
    }
    if (operation === 'discover') return Response.json({}, { status: 403 });
    const account = accounts.find((a) => a.accountId === input.accountId);
    if (!account || stale) {
      if (account) account.handle = 'renamed-reader';
      stale = false;
      return Response.json({}, { status: 409 });
    }
    if (scenario === 'unknown') return Response.json({}, { status: 503 });
    if ('product' in input) account.grants[input.product] = operation === 'grant';
    else {
      account.fenced = operation === 'suspend';
      account.state = account.fenced ? 'suspended' : 'active';
    }
    items.unshift({
      actorId: viewerId,
      targetId: account.accountId,
      at: new Date().toISOString(),
      action:
        'product' in input ? 'access.grant.' + (operation === 'grant' ? 'create' : 'revoke') : 'account.' + operation,
      permissions: 'product' in input ? ['gate:' + input.product] : [],
      omitted: 0,
      result: 'recorded',
    });
    return Response.json({
      operation: 'changed',
      viewerId,
      accountId: account.accountId,
      transactionId: crypto.randomUUID(),
    });
  };
}

function Example({ scenario }: Args) {
  const [admin, setAdmin] = useState(true);
  useLayoutEffect(() => {
    const original = globalThis.fetch;
    const reply = fixture(scenario);
    globalThis.fetch = async (url, init) => {
      if (url === '/signin/passkey/options') return Response.json({}, { status: 503 });
      if (url === '/platform-admin') return reply(JSON.parse(String(init?.body)));
      return original(url, init);
    };
    return () => {
      globalThis.fetch = original;
    };
  }, [scenario]);
  return (
    <div
      onClick={(event) => {
        const href = (event.target as Element).closest('a')?.getAttribute('href');
        if (href === '/' || href === '/admin') {
          event.preventDefault();
          setAdmin(href === '/admin');
          window.scrollTo(0, 0);
        }
      }}
    >
      <AuthShell>{admin ? <PlatformAdminPage /> : <AccountHome source={home} />}</AuthShell>
    </div>
  );
}

export default {
  title: 'Account/Account Site/Platform administration',
  render: ({ scenario }: Args) => <Example key={scenario} scenario={scenario} />,
  args: { scenario: 'verified' },
  argTypes: {
    scenario: {
      control: 'select',
      options: scenarios,
      description:
        'Try @mina-lee and @mina_lee. Stale rejects the first confirmation. Passkey prompts are unavailable.',
    },
  },
  parameters: {
    docs: {
      story: { inline: false },
      description: {
        component:
          'Compare @mina-lee with @mina_lee, or replace the last digit of the governor ID with 3 for a missing handle and 4 for a long one. Check activity, cancel a change and return to Account Home. All activity is fictional.',
      },
    },
  },
};
export const ReviewAccount = {};
