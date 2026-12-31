import { useLayoutEffect, useState } from 'react';
import { ADMIN_FRESH_SECONDS, type AdminAccount, type AdminActivity, type AdminRequest } from '@rezics/auth-contract';
import { AccountHome } from '../../../account-home-view';
import { AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { PlatformAdminPage } from '../../../platform-admin';
import { button, fill, waitFor } from '../../support/auth-story';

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
      grants: {
        vault: i === 1,
        account_authenticator: true,
        device_authorization: false,
        realm_discussion_classification: i === 3,
        realm_book_labels: i === 2,
        economy: i === 2 || i === 3,
        platform_agent: i === 2,
        interactive_post_read: i === 1 || i === 3,
        interactive_post_run: i === 3,
        interactive_post_author: i === 3,
        interactive_post_review: false,
      },
      revision: 'a'.repeat(43),
    }),
  );
  const expiresAt = Date.now() + ADMIN_FRESH_SECONDS * 1000;
  const items: AdminActivity[] = Array.from({ length: 21 }, (_, i) => ({
    actorId: i === 2 ? '60000000-0000-4000-8001-000000000010' : viewerId,
    targetId: accounts[i === 0 || i === 3 ? 2 : 1]!.accountId,
    at: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
    action: i === 0 ? 'access.account.suspend' : i % 2 ? 'access.grant.create' : 'access.grant.revoke',
    permissions: i === 0 ? [] : ['gate:vault'],
    omitted: 0,
    result: i === 3 ? 'unchanged' : 'recorded',
  }));
  items[4] = {
    ...items[4]!,
    action: 'access.grant.change',
    targetId: 'active_accounts',
    permissions: [
      'gate:device_authorization',
      'gate:reading',
      'subject:read',
      'app_data:read',
      'rating:vote',
      'library_entry:list',
      'copy:list',
      'footprint:read',
    ],
    omitted: 2,
  };
  items[20] = {
    ...items[20]!,
    action: 'definition_catalogues.activate',
    targetId: 'sha256:' + 'd'.repeat(64),
    permissions: [],
    result: 'accepted',
  };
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
        'product' in input
          ? 'access.grant.' + (operation === 'grant' ? 'create' : 'revoke')
          : 'access.account.' + operation,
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
export const ReviewAccount = {
  parameters: {
    docs: {
      description: {
        story:
          'Find @mina-lee, who can read Interactive Posts. Allow execution, verify the receipt and remove execution again. Reading stays available. Authoring and review stay closed.',
      },
    },
  },
};

async function findReader(canvasElement: HTMLElement) {
  const input = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#admin-account'));
  fill(input, '@mina-lee');
  const find = await waitFor(() => button(canvasElement, m.auth_admin_lookup()));
  await waitFor(() => !find.disabled);
  find.click();
  return waitFor(() => button(canvasElement, m.auth_admin_account_log()));
}

export const RealmProductAccess = {
  parameters: {
    docs: {
      description: {
        story:
          'Allow Realm discussion classification or Realm book labels for @mina-lee. Review a removal, then compare the two direct grants and account activity.',
      },
    },
  },
  play: async ({ canvasElement, args }: { canvasElement: HTMLElement; args: Args }) => {
    if (args.scenario === 'verify' || args.scenario === 'denied') return;
    await findReader(canvasElement);
    canvasElement.querySelector('ul.platform-admin-rows')?.scrollIntoView({ block: 'center' });
  },
};

export const PlatformAgentAccess = {
  parameters: {
    docs: {
      description: {
        story:
          'Review Platform Agent for @mina-lee. Cancel and allow Economy separately, then return to the agent review. Remove the agent and check that Economy stays available.',
      },
    },
  },
  play: async ({ canvasElement, args }: { canvasElement: HTMLElement; args: Args }) => {
    if (args.scenario === 'verify' || args.scenario === 'denied') return;
    await findReader(canvasElement);
    const action = m.auth_admin_grant({ product: m.auth_admin_platform_agent() });
    const allow = await waitFor(() => button(canvasElement, action));
    allow.click();
    await waitFor(() => button(canvasElement, m.auth_admin_confirm()));
    if (!canvasElement.textContent?.includes(m.auth_admin_platform_agent_pending()))
      throw new Error('Review must distinguish the missing Economy grant.');
  },
};

export const IndependentRealmGrants = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await findReader(canvasElement);
    const discussions = m.auth_admin_realm_discussion_classification();
    const books = m.auth_admin_realm_book_labels();
    async function change(product: string, operation: 'grant' | 'revoke') {
      const action = (operation === 'grant' ? m.auth_admin_grant : m.auth_admin_revoke)({ product });
      const trigger = await waitFor(() => button(canvasElement, action));
      trigger.click();
      const confirm = await waitFor(() => button(canvasElement, m.auth_admin_confirm()));
      if (canvasElement.querySelector('#admin-change')?.textContent !== action)
        throw new Error('The review must name the selected action and product.');
      if (canvasElement.textContent?.includes(m.auth_admin_saved()))
        throw new Error('The previous receipt must stay out of a new confirmation.');
      if (operation === 'revoke' && !canvasElement.textContent?.includes(m.auth_admin_remove_direct()))
        throw new Error('Review the removal of the direct grant.');
      confirm.click();
      await waitFor(() => button(canvasElement, m.auth_admin_account_log()));
      const receipt = canvasElement.querySelector('.platform-admin-workspace [role="status"]')?.textContent;
      if (!receipt?.includes(product) || !receipt.includes(m.auth_admin_saved()))
        throw new Error('The receipt must identify which product changed.');
    }
    await change(discussions, 'grant');
    await change(books, 'grant');
    await change(books, 'revoke');
    if (
      !button(canvasElement, m.auth_admin_grant({ product: books })) ||
      !button(canvasElement, m.auth_admin_revoke({ product: discussions }))
    )
      throw new Error('Removing book labels must leave discussion classification available.');
  },
};

export const GrantActivity = {
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const activity = await findReader(canvasElement);
    activity.click();
    const records = await waitFor(() => {
      const rows = canvasElement.querySelectorAll('ol summary');
      return rows.length >= 2 && rows;
    });
    for (const [index, action] of [m.auth_admin_log_grant(), m.auth_admin_log_revoke()].entries()) {
      const text = records[index]!.textContent;
      if (!text?.includes(action) || !text.includes('@mina-lee') || text.includes('@mina_lee'))
        throw new Error('Each grant action must identify the selected account.');
    }
  },
};
