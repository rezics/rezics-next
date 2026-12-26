import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { env } from '../../../../.storybook/cloudflare-workers';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { expect, userEvent, within } from 'storybook/test';
import {
  selectManagementStory,
  organization,
  human,
  handlelessGroup,
  detailExample,
} from '../../../accounts/management/story-api';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AccountManagementPage } from '../../../accounts/management/pages';
import { PageStory, PatternStory } from '../../page';
import { directoryLinkName, ready, reviewParameters } from '../managed-accounts/support';
const meta = {
  title: 'Account/Organizations/Organization Management',
  id: 'pages-account-management-organization',
  parameters: reviewParameters,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function render(mode: Parameters<typeof selectManagementStory>[0]) {
  selectManagementStory(mode);
  return (
    <PageStory
      visitor="Signed In"
      accountId={human.id}
      credentialMode="session"
      path={`/organizations/${organization.id}`}
    />
  );
}

// The real route projects this bounded management response through the deployment's page allowlist.
function membersFixture() {
  const original = globalThis.fetch;
  const previous = Object.getOwnPropertyDescriptor(env, 'AUTH_MANAGEMENT_PAGE_ROUTES');
  Object.defineProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES', {
    configurable: true,
    value: '["/organizations/members","/developers"]',
  });
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin || url.pathname !== `/v1/accounts/${organization.id}/management`)
      return original(input, init);
    const request = new Request(input, init);
    if (request.method !== 'GET' || !request.headers.has('authorization')) return new Response(null, { status: 403 });
    const value = detailExample(organization.id);
    const member = {
      ...human,
      id: '01a1a000-0000-7000-8000-000000000198',
      handle: 'mirachen',
      displayName: 'Mira Chen',
    };
    if (url.searchParams.has('membersCursor')) {
      const other = { ...human, id: '01a1a000-0000-7000-8000-000000000200', handle: 'noor', displayName: 'Noor Ali' };
      value.members.items = [{ accountId: other.id, account: other, role: 'owner' }];
    } else {
      value.members.next = 'more-members';
      value.members.items.push({ accountId: member.id, account: member, role: 'owner' });
      value.members.items.push({ accountId: '01a1a000-0000-7000-8000-000000000199', account: null, role: 'member' });
    }
    return Response.json({
      ...value,
      authActions: {
        state: 'ready',
        operations: [
          {
            operationId: 'auth.organization.apps',
            action: 'account:manage',
            resource: { id: organization.id, route: 0 },
          },
          {
            operationId: 'auth.organization.membership',
            action: 'organization:membership',
            resource: { id: organization.id, route: 0 },
          },
        ],
      },
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    if (previous) Object.defineProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES', previous);
    else Reflect.deleteProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES');
  };
}
function owner(next = false) {
  selectManagementStory('populated');
  return (
    <PageStory
      visitor="Signed In"
      accountId={human.id}
      credentialMode="session"
      path={`/organizations/${organization.id}?fromOrganizations=groups-2&fromOperators=operators-2${next ? '&membersCursor=more-members' : ''}`}
      prepareFixture={membersFixture}
    />
  );
}
async function inspectOptions(canvasElement: HTMLElement, role: 'owner' | 'member') {
  const main = within(within(canvasElement).getByRole('main'));
  const membership = main.getByText(m.acctdirectory_role());
  await expect(within(membership).getByText(role === 'owner' ? m.managed_owner() : m.managed_member())).toBeVisible();
  const summary = main.getByText(m.managed_changes_title(), { selector: 'summary' });
  const details = summary.closest('details')!;
  await expect(details.open).toBe(false);
  summary.focus();
  await expect(summary).toHaveFocus();
  // Synthetic key events do not run the browser's native summary activation.
  await userEvent.click(summary);
  await expect(details.open).toBe(true);
  await expect(within(details).getByText(m.managed_operation_status())).toBeVisible();
  await userEvent.click(summary);
  await expect(details.open).toBe(false);
  await expect(summary).toHaveFocus();
}

export const Owner: Story = {
  render: () => owner(),
  play: async (context) => {
    await ready(context);
    await expect(within(context.canvasElement).getByRole('heading', { name: m.acctdirectory_members() })).toBeVisible();
    await expect(within(context.canvasElement).getByRole('link', { name: m.managed_options() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings?managedAccount=${encodeURIComponent(organization.id)}#account`,
    );
    await inspectOptions(context.canvasElement, 'owner');
    const canvas = within(context.canvasElement);
    const apps = canvas.getByRole('link', { name: m.managed_actions_apps() });
    await expect(apps).toHaveAttribute(
      'href',
      `https://auth.example.test/developers?organization_id=${organization.id}`,
    );
    await expect(apps).toHaveAttribute('referrerpolicy', 'no-referrer');
    const back = canvas.getByRole('link', { name: m.managed_back() });
    await expect(back).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts?organizationsCursor=groups-2&operatorsCursor=operators-2`,
    );
    const create = canvas.getByRole('link', { name: m.managed_create_automation() });
    await expect(create).toHaveAttribute('href', 'https://auth.example.test/automated/new#operator=' + organization.id);
    await expect(create).toHaveAttribute('referrerpolicy', 'no-referrer');
    const roster = within(canvas.getByRole('region', { name: m.acctdirectory_members() }));
    const manage = roster.getByRole('link', { name: m.acctdirectory_manage_members() });
    await expect(canvas.getByRole('link', { name: '@' + organization.handle })).toBeVisible();
    await expect(canvas.queryByText(organization.id)).toBeNull();
    await expect(manage).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(manage).toHaveAttribute(
      'href',
      `https://auth.example.test/organizations/members?organizationId=${organization.id}`,
    );
    const filter = roster.getByRole('searchbox', { name: m.rw_access_filter_members() });
    await userEvent.type(filter, 'mira');
    await expect(roster.getByRole('link', { name: 'Mira Chen' })).toHaveAttribute('href', `/${getLocale()}/@mirachen`);
    await expect(roster.queryByRole('heading', { name: human.displayName })).toBeNull();
    await userEvent.type(filter, 'x');
    await expect(roster.getByText(m.rw_access_no_matches())).toBeVisible();
    await expect(canvas.getByRole('heading', { name: m.managed_operated_title() })).toBeVisible();
    await userEvent.clear(filter);
    await expect(filter).toHaveFocus();
    const holder = within(context.canvasElement)
      .getByRole('heading', { level: 3, name: human.displayName })
      .closest('li')!;
    await expect(within(holder).getByText(m.shell_you())).toBeVisible();
    await expect(roster.getAllByText(m.shell_you())).toHaveLength(1);
    await expect(holder).toHaveRole('listitem');
    await expect(within(holder).getByRole('link', { name: human.displayName })).toHaveAttribute(
      'href',
      `/${getLocale()}/@${human.handle}`,
    );
    await expect(holder.querySelector('[data-content-item-slot="metadata"]')).toHaveTextContent(`@${human.handle}`);
    await expect(holder.querySelector('[data-content-item-slot="state"]')).toHaveTextContent(m.managed_owner());

    back.focus();
    await expect(back).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const identity = await canvas.findByRole('region', { name: m.managed_your_account() });
    await expect(within(identity).getByRole('link', { name: directoryLinkName(human) })).toBeVisible();
    const directory = within(canvas.getByRole('region', { name: m.managed_organizations_title() }));
    const reopen = directory.getByRole('link', { name: directoryLinkName(organization) });
    await expect(reopen).toHaveAttribute(
      'href',
      `/${getLocale()}/organizations/${organization.id}?fromOrganizations=groups-2&fromOperators=operators-2`,
    );
    await userEvent.click(reopen);
    await expect(await canvas.findByRole('searchbox', { name: m.rw_access_filter_members() })).toHaveValue('');
  },
};
export const Member: Story = {
  render: () => render('member'),
  play: async (context) => {
    await ready(context);
    const view = within(context.canvasElement);
    await expect(view.getByText(m.managed_holders_denied())).toBeVisible();
    await expect(view.queryByRole('link', { name: m.acctdirectory_manage_members() })).toBeNull();
    await expect(view.queryByRole('searchbox', { name: m.rw_access_filter_members() })).toBeNull();
    await expect(within(context.canvasElement).queryByRole('heading', { name: m.managed_operated_title() })).toBeNull();
    await expect(
      within(context.canvasElement).queryByRole('heading', { level: 3, name: human.displayName }),
    ).toBeNull();
    await expect(within(context.canvasElement).queryByRole('link', { name: human.displayName })).toBeNull();
    await expect(within(context.canvasElement).getByRole('link', { name: m.managed_options() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings?managedAccount=${encodeURIComponent(organization.id)}#account`,
    );
    await expect(view.queryByRole('link', { name: m.managed_actions_apps() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.managed_create_automation() })).toBeNull();
    await inspectOptions(context.canvasElement, 'member');
    await expect(view.getByRole('link', { name: m.managed_back() })).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts`,
    );
  },
};
export const LongNames: Story = {
  render: () => render('long'),
  play: async (context) => {
    await ready(context);
    const view = within(context.canvasElement);
    await expect(view.getByText(m.rw_access_members_unavailable())).toBeVisible();
    await expect(view.queryByRole('link', { name: m.acctdirectory_manage_members() })).toBeNull();
    const main = view.getByRole('main');
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};
export const NoHandle: Story = {
  render: () => {
    selectManagementStory('unnamed');
    return (
      <PageStory
        visitor="Signed In"
        accountId={human.id}
        credentialMode="session"
        path={`/organizations/${handlelessGroup.id}`}
      />
    );
  },
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(
      main.getByRole('button', {
        name: (label) =>
          label.startsWith(m.resource_id_copy()) && label.endsWith(shortenIdentifier(handlelessGroup.id)),
      }),
    ).toBeVisible();
    await expect(main.queryByRole('link', { name: m.acctdirectory_manage_members() })).toBeNull();
  },
};

export const WrongTarget: Story = {
  render: () => {
    selectManagementStory('populated');
    return (
      <PageStory
        visitor="Signed In"
        accountId={human.id}
        credentialMode="session"
        path={`/organizations/${human.id}`}
      />
    );
  },
  play: async (context) => {
    await ready(context);
    const view = within(context.canvasElement);
    await expect(view.getByText(m.managed_missing_title())).toBeVisible();
    await expect(view.queryByRole('link', { name: m.managed_options() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.managed_delete_self() })).toBeNull();
  },
};
export const Empty: Story = { render: () => render('empty'), play: ready };
export const Denied: Story = {
  render: () => render('denied'),
  play: async (context) => {
    await ready(context);
    await expect(within(context.canvasElement).queryByRole('link', { name: m.managed_options() })).toBeNull();
  },
};
export const Unavailable: Story = { render: () => render('unavailable'), play: ready };

function suppliedHolders(sparse = false) {
  const value = detailExample(organization.id);
  value.members.items = sparse
    ? []
    : [
        {
          accountId: human.id,
          account: { ...human, displayName: 'Alexandria · 読書会 · Cercle de lecture · ' + 'HumanName'.repeat(14) },
          role: 'owner',
        },
        { accountId: '01a1a000-0000-7000-8000-000000000199', account: null, role: 'member' },
      ];
  value.members.next = 'members +/=?& continuation';
  value.responsibilities!.next = 'operators +/=?& continuation';
  return (
    <PatternStory visitor="Signed In" path={`/organizations/${organization.id}`}>
      <div dir="rtl" className="p-4">
        <AccountManagementPage
          organizationViewerId={human.id}
          page={{ state: 'ready', value, issuer: 'https://auth.example.test', organizationsAvailable: null }}
          cursors={{ organizationsCursor: 'kept-org', operatorsCursor: 'kept-operator', membersCursor: 'kept-member' }}
          retry={() => {}}
        />
      </div>
    </PatternStory>
  );
}
async function holdersGeometry({ canvasElement }: { canvasElement: HTMLElement }) {
  const article = canvasElement.querySelector('article')!;
  await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
  for (const control of article.querySelectorAll<HTMLElement>('a, button')) {
    const bounds = control.getBoundingClientRect();
    await expect(bounds.height).toBeGreaterThanOrEqual(44);
    await expect(bounds.left).toBeGreaterThanOrEqual(article.getBoundingClientRect().left - 1);
    await expect(bounds.right).toBeLessThanOrEqual(article.getBoundingClientRect().right + 1);
    await expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
  }
  const next = article.querySelector<HTMLAnchorElement>('a[rel="next"]')!;
  const query = new URL(next.href).searchParams;
  await expect(query.get('organizationsCursor')).toBe('kept-org');
  await expect(query.get('operatorsCursor')).toBe('kept-operator');
  await expect(query.get('membersCursor')).toBe('members +/=?& continuation');
}
export const LongHoldersRtl: Story = {
  render: () => suppliedHolders(),
  globals: { locale: 'de' },
  play: async (context) => {
    await holdersGeometry(context);
    const missing = within(context.canvasElement)
      .getAllByRole('heading', { level: 3, name: m.managed_missing_title() })[0]!
      .closest('li')!;
    await expect(within(missing).queryByRole('link')).toBeNull();
    await expect(within(missing).getByText(m.managed_member())).toBeVisible();
  },
};

export const EmptyCurrentHolderPage: Story = {
  ...LongHoldersRtl,
  render: () => suppliedHolders(true),
  play: async (context) => {
    await holdersGeometry(context);
    await expect(within(context.canvasElement).getByText(m.managed_no_holders())).toBeVisible();
    await expect(context.canvasElement.querySelector('a[rel="next"]')).toBeVisible();
  },
};

export const ViewerOnAnotherPage: Story = {
  render: () => owner(true),
  play: async ({ canvasElement }) => {
    const roster = within(await within(canvasElement).findByRole('region', { name: m.acctdirectory_members() }));
    await roster.findByText('Noor Ali', { selector: 'h3' });
    await expect(roster.getByText(m.managed_owner())).toBeVisible();
    await expect(roster.queryByText(m.shell_you())).toBeNull();
  },
};
