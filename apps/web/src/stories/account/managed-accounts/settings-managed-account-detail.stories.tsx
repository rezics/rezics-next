import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { env } from '../../../../.storybook/cloudflare-workers';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { ManagedAccountDetail } from '../../../settings/managed-account-detail';
import { sessionQuery } from '../../../session/query';
import { AppShell } from '../../../shell/shell';
import { expect, within, userEvent } from 'storybook/test';
import {
  automation,
  detailExample,
  publisher,
  human,
  organization,
  selectManagementStory,
} from '../../../accounts/management/story-api';
import { m } from '../../../paraglide/messages.js';
import { PageStory, PatternStory, pageReady } from '../../page';
import { settingsContent } from '../../../settings/adapters/presentation';

const meta = {
  title: 'Account/Managed Accounts/Settings Managed Account Detail',
  id: 'pages-account-settings-managed-account-detail',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({
  member = false,
  mode = 'populated',
  accountId = organization.id,
}: {
  member?: boolean;
  mode?: Parameters<typeof selectManagementStory>[0];
  accountId?: string;
}) {
  selectManagementStory(member ? 'member' : mode);
  return <PageStory visitor="Signed In" path={`/settings?managedAccount=${accountId}&view=accounts#account`} />;
}

export const Manager: Story = {
  render: () => <Example />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.managed_current());
    const back = canvas.getByRole('link', { name: m.managed_back() });
    await expect(back.getAttribute('href')).toMatch(/\/accounts\?view=accounts$/);
    await expect(canvas.getByRole('heading', { name: m.settings_heading(), level: 1 })).toBeVisible();
    for (const name of [human.displayName, publisher.displayName]) {
      const row = canvas.getByRole('heading', { level: 4, name }).closest('li')!;
      await expect(row).toHaveRole('listitem');
      await expect(within(row).queryByRole('link')).toBeNull();
      await expect(row.querySelector('[data-content-item-slot="title"]')).toHaveTextContent(name);
    }
  },
};

const namesake = { ...organization, displayName: human.displayName, handle: 'avery-reader-community-archives' };

// Two independent reads, each unavailable until its own deliberate retry. Never follow an Auth link.
function namesakeFixture() {
  const original = globalThis.fetch;
  const previous = Object.getOwnPropertyDescriptor(env, 'AUTH_MANAGEMENT_PAGE_ROUTES');
  Object.defineProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES', {
    configurable: true,
    value: '["/organizations/members","/organizations/delete"]',
  });
  let profileReads = 0;
  let detailReads = 0;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return original(input, init);
    const request = new Request(input, init);
    if (request.method === 'GET' && url.pathname === `/v1/accounts/${namesake.id}/management`) {
      const resource = { id: namesake.id, route: 0 };
      return Response.json({
        ...detailExample(namesake.id),
        account: namesake,
        authActions:
          ++detailReads === 1
            ? { state: 'unavailable' }
            : {
                state: 'ready',
                operations: [
                  { operationId: 'auth.organization.membership', action: 'organization:membership', resource },
                  { operationId: 'auth.organization.delete', action: 'account:delete', resource },
                ],
              },
      });
    }
    if (request.method === 'POST' && url.pathname === '/v1/viewerActions') {
      const target = { type: 'access.account', id: namesake.id };
      if (JSON.stringify(await request.clone().json()) === JSON.stringify({ resources: [target] })) {
        if (++profileReads === 1) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
        return Response.json({
          resources: [{ ...target, viewerActions: [{ action: 'account:update', operations: ['account.update'] }] }],
        });
      }
    }
    return original(request);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    if (previous) Object.defineProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES', previous);
    else Reflect.deleteProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES');
  };
}

export const SameNameRecovery: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={human.id}
      prepareSessionOnEntry
      prepareFixture={namesakeFixture}
      path={`/settings?managedAccount=${namesake.id}&view=accounts#account`}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.managed_actions_profile_unknown());
    const viewer = canvas.getByText(m.managed_signed_in_as());
    await expect(viewer).toHaveTextContent(`@${human.handle}`);
    const target = canvas.getByRole('region', { name: m.managed_target_title() });
    await expect(target).toHaveTextContent(`@${namesake.handle}`);
    await userEvent.click(canvas.getByRole('button', { name: m.managed_actions_retry() }));
    const profile = await canvas.findByRole('link', { name: m.managed_actions_profile() });
    await expect(profile.getAttribute('href')).toContain(`/accounts/${namesake.id}/profile`);
    await expect(canvas.getByText(m.managed_actions_rights_unknown())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.managed_actions_refresh_organization() }));
    const review = await canvas.findByRole('link', { name: new RegExp(namesake.handle) });
    await expect(review).toHaveAttribute(
      'href',
      `https://auth.example.test/organizations/delete?organizationId=${namesake.id}`,
    );
    await expect(review).toHaveAccessibleDescription(new RegExp(`@${human.handle}`));
    await expect(profile).toBeVisible();
  },
};

export const MemberRestricted: Story = {
  render: () => <Example member />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.managed_holders_denied());
    await expect(canvas.getByText(m.settings_managed_responsibilities_unavailable())).toBeVisible();
    await expect(canvas.queryByText(m.managed_no_responsibilities())).toBeNull();
    await expect(canvas.queryByRole('heading', { level: 4 })).toBeNull();
  },
};

function RecoveringDetail() {
  const client = useQueryClient();
  const [original] = useState(() => {
    selectManagementStory('populated');
    const session = { state: 'signed-in' as const, subject: human.id, csrfToken: 'story-csrf-token' };
    client.setQueryData(sessionQuery.queryKey, session);
    return session;
  });
  return (
    <AppShell>
      <div className="flex gap-2">
        <Button
          onClick={() =>
            client
              .getQueryCache()
              .find({ queryKey: sessionQuery.queryKey, exact: true })
              ?.setState({ status: 'error', error: new Error('Session unavailable') })
          }
        >
          Session unavailable
        </Button>
        <Button onClick={() => client.setQueryData(sessionQuery.queryKey, original)}>Restore session</Button>
      </div>
      <ManagedAccountDetail
        accountId={organization.id}
        backHref="/settings#account"
        initials={settingsContent.initials}
        mediaFailure={settingsContent.mediaFailure}
      />
    </AppShell>
  );
}

/** The current management GET and action catalogue are reread after recovery; no old feed is reused. UNRUN. */
export const SessionRecovery: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={`/settings?managedAccount=${organization.id}#account`}>
      <RecoveringDetail />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(organization.displayName);
    await canvas.findByText(m.managed_current());
    await userEvent.click(canvas.getByRole('button', { name: 'Session unavailable' }));
    await expect(canvas.queryByText(organization.displayName)).toBeNull();
    await expect(canvas.queryByText(m.managed_current())).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Restore session' }));
    await canvas.findByText(organization.displayName);
    await canvas.findByText(m.managed_current());
  },
};

// Connected settings examples retain the actual read boundary and independently owned action catalogue.
export const LongIdentity: Story = {
  render: () => <Example mode="long" />,
  globals: { locale: 'de' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const target = await canvas.findByRole('region', { name: m.managed_target_title() });
    await expect(within(target).queryByText(organization.id)).toBeNull();
    const details = await openResourceDetails(target, m.lifecycle_identity_details());
    await expect(details.getByText(organization.id)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    const card = canvasElementCard(context.canvasElement);
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
    const back = canvas.getByRole('link', { name: m.managed_back() });
    await expect(back.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(back);
    await canvas.findByRole('link', { name: /^The International Association/ });
  },
};

function canvasElementCard(canvasElement: HTMLElement) {
  return canvasElement
    .querySelector<HTMLElement>('#settings-account-heading')!
    .closest<HTMLElement>('[data-slot="content-section"]')!;
}

export const UnnamedAccount: Story = {
  render: () => <Example mode="handleless" />,
  play: async (context) => {
    await pageReady(context);
    const target = within(await within(context.canvasElement).findByRole('region', { name: m.managed_target_title() }));
    await expect(target.getByText(m.managed_unnamed())).toBeVisible();
    await expect(target.queryByRole('heading', { name: organization.id })).toBeNull();
  },
};

export const OperatedAccount: Story = {
  render: () => <Example accountId={automation.id} />,
  play: async (context) => {
    await pageReady(context);
    const target = within(await within(context.canvasElement).findByRole('region', { name: m.managed_target_title() }));
    await expect(target.getByText(automation.displayName)).toBeVisible();
    const operator = within(context.canvasElement).getByRole('region', { name: m.managed_operator_title() });
    await expect(within(operator).getByText(human.displayName)).toBeVisible();
  },
};

export const InitialReadRecovery: Story = {
  render: () => <Example mode="unavailable" />,
  globals: { locale: 'fr' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('alert');
    selectManagementStory('populated');
    const retry = canvas.getByRole('button', { name: m.settings_retry() });
    retry.focus();
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(organization.displayName);
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};
