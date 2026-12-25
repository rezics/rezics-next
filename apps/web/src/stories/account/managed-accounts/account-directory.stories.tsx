import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ManagedAccountsPage } from '../../../accounts/management/pages';
import {
  archive,
  automation,
  human,
  handlelessGroup,
  inventoryExample,
  organization,
  readingGroup,
  selectManagementStory,
} from '../../../accounts/management/story-api';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory } from '../../page';
import { directoryLinkName, ready, reviewParameters } from './support';
const meta = {
  title: 'Account/Managed Accounts/Account Directory',
  id: 'pages-account-management-accounts',
  parameters: reviewParameters,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function render(mode: Parameters<typeof selectManagementStory>[0]) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={human.id}
      path="/accounts"
      prepareFixture={() => {
        selectManagementStory(mode);
        return () => selectManagementStory('populated');
      }}
    />
  );
}
export const Current: Story = {
  render: () => render('populated'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(await main.findByText(m.acctdirectory_operated_by_you())).toBeVisible();
    await expect(main.queryByRole('searchbox', { name: m.rwacclocate_scope() })).toBeNull();
    await expect(await main.findByText(m.managed_reconciling())).toBeVisible();
    await expect(main.getByRole('link', { name: m.managed_create_organization() })).toHaveAttribute(
      'href',
      'https://auth.example.test/organizations/new',
    );
    const membership = main.getByRole('heading', { level: 3, name: organization.displayName }).closest('li')!;
    await expect(membership).toHaveRole('listitem');
    const row = within(membership);
    await expect(row.getByRole('link', { name: directoryLinkName(organization) })).toHaveAttribute(
      'href',
      `/${getLocale()}/organizations/${organization.id}`,
    );
    const profile = row.getByRole('link', { name: `${m.acctdirectory_profile()} · @${organization.handle}` });
    await expect(profile).toHaveAttribute('href', `/${getLocale()}/@${organization.handle}`);
    expect(profile.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(membership.querySelector('[data-content-item-slot="metadata"]')).toHaveTextContent(
      `@${organization.handle}`,
    );
    await expect(membership.querySelector('[data-content-item-slot="state"]')).toHaveTextContent(m.managed_owner());
    await expect(main.getByRole('heading', { level: 3, name: automation.displayName })).toBeVisible();
    await expect(main.getByRole('link', { name: directoryLinkName(automation) })).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts/${automation.id}`,
    );
    const missing = main.getByRole('heading', { level: 3, name: m.managed_missing_title() }).closest('li')!;
    await expect(within(missing).queryByRole('link')).toBeNull();
    await expect(within(missing).getByText(m.rw_account_pending())).toBeVisible();
    await expect(missing.querySelector('[data-content-item-slot="state"]')).toHaveTextContent(m.managed_reconciling());
  },
};

function loadedDirectory() {
  const inventory = inventoryExample();
  inventory.organizations.next = 'groups-2';
  inventory.organizations.items.push(
    { account: readingGroup, role: 'member', navigation: { state: 'unavailable' } },
    {
      account: {
        ...organization,
        id: '01a1a000-0000-7000-8000-000000000109',
        displayName: 'Bibliothèque des traductions indépendantes · 国際翻訳読書会',
        handle: null,
      },
      role: 'owner',
      navigation: { state: 'admitted' },
    },
  );
  inventory.organizations.items.push({ account: handlelessGroup, role: 'owner', navigation: { state: 'admitted' } });
  inventory.responsibilities.next = 'operators-2';
  inventory.responsibilities.items.push({
    account: archive,
    accountId: archive.id,
    reservationId: '01a1a000-0000-7000-8000-000000000110',
    state: 'reconciling',
    navigation: { state: 'unavailable' },
  });
  return inventory;
}

function DirectoryExample() {
  const [value, replace] = useState(loadedDirectory);
  return (
    <PatternStory visitor="Signed In" path="/accounts">
      <main className="mx-auto max-w-5xl p-4">
        <ManagedAccountsPage
          page={{ state: 'ready', value, issuer: null, organizationsAvailable: false }}
          retry={() => replace(loadedDirectory())}
        />
      </main>
    </PatternStory>
  );
}

export const LocateLoadedAccount: Story = {
  render: () => <DirectoryExample />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const finder = within(main.getByRole('search', { name: m.rwacclocate_scope() }));
    const input = finder.getByRole('searchbox');
    const operator = main.getByRole('link', { name: directoryLinkName(automation) });
    const pending = main.getByRole('heading', { name: archive.displayName }).closest('li')!;
    await userEvent.type(input, 'ATLAS');
    await expect(finder.getByRole('status')).toHaveTextContent(m.managed_organizations_title());
    await userEvent.keyboard('{ArrowDown}');
    await expect(finder.getByRole('status')).toHaveTextContent(m.managed_operated_title());
    await userEvent.keyboard('{Enter}');
    await expect(operator).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, '@night-train');
    await userEvent.click(finder.getByRole('button', { name: m.reader_find_next() }));
    await expect(finder.getByRole('status')).toHaveTextContent(m.managed_reconciling());
    await userEvent.click(finder.getByRole('button', { name: m.rwacclocate_jump() }));
    await expect(pending).toHaveFocus();
    await expect(within(pending).queryByRole('link', { name: directoryLinkName(archive) })).toBeNull();
    await userEvent.click(finder.getByRole('button', { name: m.profile_activity_search_clear() }));
    await expect(input).toHaveFocus();
    await userEvent.type(input, '翻訳');
    await expect(finder.getByRole('status')).toHaveTextContent('Bibliothèque');
    await expect(finder.getByRole('status')).toHaveTextContent('01a1a000-0000-7000-8000-000000000109');
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.keyboard('{Escape}');
    await userEvent.type(input, '@not-here');
    await expect(finder.getByRole('status')).toHaveTextContent(m.rw_access_no_matches());
    await expect(finder.queryByRole('button', { name: m.rwacclocate_jump() })).toBeNull();
    await expect(operator).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: m.managed_refresh() }));
    await expect(main.getByRole('searchbox')).toHaveValue('');
  },
};
export const IdentifyById: Story = {
  render: () => render('unnamed'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const input = main.getByRole('searchbox', { name: m.rwacclocate_scope() });
    const short = shortenIdentifier(handlelessGroup.id);
    const target = () => main.getByRole('link', { name: new RegExp(short) });
    await userEvent.type(input, short);
    await userEvent.keyboard('{Enter}');
    await expect(target()).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, handlelessGroup.id);
    await userEvent.keyboard('{Enter}');
    await expect(target()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await main.findByRole('link', { name: m.managed_back() });
    await userEvent.click(main.getByTitle(m.resource_id_inspect()));
    await expect(main.getByText(handlelessGroup.id)).toBeVisible();
    await userEvent.click(main.getByRole('link', { name: m.managed_back() }));
    await main.findByRole('searchbox', { name: m.rwacclocate_scope() });
    await expect(target()).toHaveFocus();
  },
};
export const Empty: Story = {
  parameters: { admitted: [] },
  render: () => render('empty'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(main.getByRole('link', { name: m.settings_heading() })).toBeVisible();
    await expect(main.getByRole('link', { name: m.av_my_verification() })).toBeVisible();
    await expect(main.getByText(m.managed_no_organizations())).toBeVisible();
    await expect(main.getByText(m.managed_no_responsibilities())).toBeVisible();
    await expect(main.queryByRole('link', { name: m.managed_create_organization() })).toBeNull();
  },
};
export const Member: Story = {
  render: () => render('member'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const group = main.getByRole('heading', { name: readingGroup.displayName }).closest('li')!;
    await expect(within(group).getByText(m.managed_member())).toBeVisible();
    await expect(within(group).queryByRole('link', { name: directoryLinkName(readingGroup) })).toBeNull();
    const profile = within(group).getByRole('link');
    await expect(profile).toBeVisible();
    await expect(profile).toHaveAccessibleName(`${m.acctdirectory_profile()} · @${readingGroup.handle}`);
    await expect(profile).toHaveAttribute('href', `/${getLocale()}/@${readingGroup.handle}`);
  },
};
export const PendingTransfer: Story = {
  render: () => render('transfer'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const row = within(main.getByRole('heading', { name: archive.displayName }).closest('li')!);
    await expect(row.getByText(m.rw_account_pending())).toBeVisible();
    await expect(row.getByText(m.managed_reconciling())).toBeVisible();
    await expect(row.queryByRole('link', { name: directoryLinkName(archive) })).toBeNull();
    const profile = row.getByRole('link');
    await expect(profile).toBeVisible();
    await expect(profile).toHaveAccessibleName(`${m.acctdirectory_profile()} · @${archive.handle}`);
    await expect(profile).toHaveAttribute('href', `/${getLocale()}/@${archive.handle}`);
  },
};
export const ReturnToSecondPage: Story = {
  render: () => render('paged'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const next = (name: string) =>
      within(main.getByRole('region', { name })).getByRole('link', { name: `${m.managed_next()} · ${name}` });
    await userEvent.click(next(m.managed_organizations_title()));
    await main.findByRole('link', { name: directoryLinkName(readingGroup) });
    await expect(main.getByText(automation.displayName, { selector: 'h3' })).toBeVisible();
    await userEvent.click(next(m.managed_operated_title()));
    await main.findByRole('link', { name: directoryLinkName(archive) });
    const group = main.getByRole('link', { name: directoryLinkName(readingGroup) });
    group.focus();
    await expect(group).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await main.findByText(m.managed_holders_denied())).toBeVisible();
    await userEvent.click(main.getByRole('link', { name: m.managed_back() }));
    const returned = await main.findByRole('link', { name: directoryLinkName(readingGroup) });
    await expect(returned).toBeVisible();
    await expect(returned).toHaveFocus();
    const operated = main.getByRole('link', { name: directoryLinkName(archive) });
    await expect(operated).toBeVisible();
    for (const name of [m.managed_organizations_title(), m.managed_operated_title()]) {
      const section = within(main.getByRole('region', { name }));
      await expect(section.queryByRole('link', { name: `${m.prq_previous()} · ${name}` })).toBeNull();
      await expect(
        section.getByRole('link', { name: `${m.settings_managed_start_first_page()} · ${name}` }),
      ).toBeVisible();
    }
    await userEvent.click(operated);
    await expect(await main.findByRole('heading', { name: m.managed_operator_title() })).toBeVisible();
    await expect(main.getByRole('link', { name: human.displayName })).toHaveAttribute(
      'href',
      `/${getLocale()}/@${human.handle}`,
    );
    const back = main.getByRole('link', { name: m.managed_back() });
    await expect(back).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts?organizationsCursor=groups-2&operatorsCursor=operators-2`,
    );
    back.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await main.findByRole('link', { name: directoryLinkName(archive) })).toHaveFocus();
    await expect(main.getByRole('link', { name: directoryLinkName(readingGroup) })).toBeVisible();
  },
};
export const ReturnDuringTransfer: Story = {
  tags: ['interaction', '!dev'],
  render: () => render('paged'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const name = m.managed_operated_title();
    await userEvent.click(main.getByRole('link', { name: `${m.managed_next()} · ${name}` }));
    await userEvent.click(await main.findByRole('link', { name: directoryLinkName(archive) }));
    await main.findByRole('heading', { name: m.managed_operator_title() });
    selectManagementStory('transfer');
    await userEvent.click(main.getByRole('link', { name: m.managed_back() }));
    const section = await main.findByRole('region', { name });
    await expect(section).toHaveFocus();
    await expect(within(section).getByText(m.managed_reconciling())).toBeVisible();
    await expect(within(section).queryByRole('link', { name: directoryLinkName(archive) })).toBeNull();
    const profile = within(section).getByRole('link', { name: `${m.acctdirectory_profile()} · @${archive.handle}` });
    await expect(profile).toHaveAttribute('href', `/${getLocale()}/@${archive.handle}`);
  },
};
export const Preparing: Story = {
  render: () => render('preparing'),
  play: async (context) => {
    await ready(context);
    await expect(within(context.canvasElement).getByText(m.managed_preparing_text())).toBeVisible();
    await expect(within(context.canvasElement).queryByText(m.managed_no_organizations())).toBeNull();
  },
};
export const LongNames: Story = { render: () => render('long'), play: ready };
export const Denied: Story = { render: () => render('denied'), play: ready };
export const UnavailableRetry: Story = {
  render: () => render('unavailable'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(main.getByText(m.managed_unavailable_title())).toBeVisible();
    selectManagementStory('empty');
    await userEvent.click(main.getByRole('button', { name: m.managed_refresh() }));
    await expect(await main.findByText(m.managed_no_organizations())).toBeVisible();
  },
};

// Connected route examples are illustrative responses, not native or visual acceptance evidence.
async function directoryJourney({ canvasElement }: { canvasElement: HTMLElement }) {
  await ready({ canvasElement });
  const main = within(within(canvasElement).getByRole('main'));
  const inspect = async () => {
    const article = canvasElement.querySelector('main article')!;
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
    for (const control of article.querySelectorAll<HTMLElement>('a, button')) {
      const bounds = control.getBoundingClientRect();
      await expect(bounds.height).toBeGreaterThanOrEqual(44);
      await expect(bounds.left).toBeGreaterThanOrEqual(article.getBoundingClientRect().left - 1);
      await expect(bounds.right).toBeLessThanOrEqual(article.getBoundingClientRect().right + 1);
      await expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
    }
  };
  await inspect();
  await userEvent.click(main.getByRole('link', { name: directoryLinkName(organization) }));
  await expect(await main.findByRole('heading', { level: 2, name: m.acctdirectory_members() })).toBeVisible();
  await inspect();
  await expect(main.getByRole('link', { name: m.managed_options() })).toHaveAttribute(
    'href',
    `/${getLocale()}/settings?managedAccount=${organization.id}#account`,
  );
  await userEvent.click(main.getByRole('link', { name: m.managed_back() }));
  await userEvent.click(await main.findByRole('link', { name: directoryLinkName(human) }));
  await expect(await main.findByRole('link', { name: m.managed_delete_self() })).toBeVisible();
  await userEvent.click(main.getByText(m.managed_changes_title(), { selector: 'summary' }));
  await expect(main.getByText(m.managed_operation_status())).toBeVisible();
  await inspect();
  await userEvent.click(main.getByRole('link', { name: m.managed_back() }));
  await userEvent.click(await main.findByRole('link', { name: directoryLinkName(automation) }));
  await expect(await main.findByText(m.managed_transfer_unavailable())).toBeVisible();
  selectManagementStory('unavailable');
  await userEvent.click(main.getByRole('button', { name: m.managed_refresh() }));
  await expect(await main.findByText(m.managed_unavailable_title())).toBeVisible();
  await expect(main.queryByRole('link', { name: m.managed_options() })).toBeNull();
  await inspect();
  selectManagementStory('populated');
  const refresh = main.getByRole('button', { name: m.managed_refresh() });
  await userEvent.keyboard('{Tab}');
  refresh.focus();
  await expect(refresh).toHaveFocus();
  await expect(refresh.matches(':focus-visible')).toBe(true);
  await userEvent.keyboard('{Enter}');
  await expect(await main.findByText(m.managed_transfer_unavailable())).toBeVisible();
}
export const CompleteJourney: Story = {
  render: () => render('populated'),
  globals: { locale: 'de' },
  play: directoryJourney,
};

export const CompleteRtlJourney: Story = {
  ...CompleteJourney,
  render: () => <div dir="rtl">{render('populated')}</div>,
};
