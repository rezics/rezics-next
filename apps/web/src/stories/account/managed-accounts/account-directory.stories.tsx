import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within, waitFor } from 'storybook/test';
import {
  archive,
  automation,
  human,
  handlelessGroup,
  organization,
  readingGroup,
  selectManagementStory,
} from '../../../accounts/management/story-api';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { directoryLinkName, inspectChangeHelp, ready, reviewParameters } from './support';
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

async function findAccount(canvasElement: HTMLElement, query: string) {
  const canvas = within(canvasElement);
  const input = await canvas.findByRole('searchbox', { name: m.acctdirectory_query_id() });
  await userEvent.clear(input);
  await userEvent.type(input, query);
  await userEvent.keyboard('{Enter}');
}

export const LocateLoadedAccount: Story = {
  render: () => render('locate'),
  play: async (context) => {
    await ready(context);
    const { canvasElement } = context;
    const main = within(within(canvasElement).getByRole('main'));
    const finder = async () => within(await main.findByRole('region', { name: m.rwacclocate_scope() }));
    const operator = main.getByRole('link', { name: directoryLinkName(automation) });
    const pending = main.getByRole('heading', { name: archive.displayName }).closest('li')!;
    await findAccount(canvasElement, 'ATLAS');
    const results = await finder();
    await expect(results.getByRole('status')).toHaveTextContent(m.managed_organizations_title());
    await userEvent.click(results.getByRole('button', { name: m.reader_find_next() }));
    await expect(results.getByRole('status')).toHaveTextContent(m.managed_operated_title());
    await userEvent.click(results.getByRole('button', { name: m.rwacclocate_jump() }));
    await expect(operator).toHaveFocus();
    await findAccount(canvasElement, '@night-train');
    const night = await finder();
    await userEvent.click(night.getByRole('button', { name: m.reader_find_next() }));
    await expect(night.getByRole('status')).toHaveTextContent(m.managed_reconciling());
    await userEvent.click(night.getByRole('button', { name: m.rwacclocate_jump() }));
    await expect(pending).toHaveFocus();
    await expect(within(pending).queryByRole('link', { name: directoryLinkName(archive) })).toBeNull();
    await findAccount(canvasElement, '翻訳');
    const translation = await finder();
    await expect(translation.getByRole('status')).toHaveTextContent('Bibliothèque');
    await expect(translation.getByRole('status')).toHaveTextContent(
      shortenIdentifier('01a1a000-0000-7000-8000-000000000109'),
    );
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await findAccount(canvasElement, '@not-here');
    const missing = await finder();
    await expect(missing.getByRole('status')).toHaveTextContent(m.rw_access_no_matches());
    await expect(missing.queryByRole('button', { name: m.rwacclocate_jump() })).toBeNull();
    await expect(operator).toBeVisible();
    await userEvent.click(main.getByRole('button', { name: m.managed_refresh() }));
    await waitFor(() => expect(main.queryByRole('region', { name: m.rwacclocate_scope() })).toBeNull());
  },
};
export const IdentifyById: Story = {
  render: () => render('unnamed'),
  play: async (context) => {
    await ready(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const short = shortenIdentifier(handlelessGroup.id);
    const target = () => main.getByRole('link', { name: new RegExp(short) });
    await findAccount(context.canvasElement, short);
    await waitFor(() => expect(target()).toHaveFocus());
    await findAccount(context.canvasElement, handlelessGroup.id);
    await waitFor(() => expect(target()).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await main.findByRole('link', { name: m.managed_back() });
    await expect(
      main.getByRole('button', { name: (label) => label.startsWith(m.resource_id_copy()) && label.endsWith(short) }),
    ).toBeVisible();
    await userEvent.click(main.getByRole('link', { name: m.managed_back() }));
    await main.findByRole('link', { name: new RegExp(short) });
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
    await expect(main.getByRole('link', { name: m.agentclaim_title() })).toBeVisible();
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
      within(main.getByRole('region', { name })).getByRole('link', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), name].join(' · '),
      });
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
      await expect(section.getByRole('status', { name: m.library_window_number({ page: 2 }) })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(
        section.getByRole('link', {
          name: [m.search_window_previous(), m.library_window_number({ page: 1 }), name].join(' · '),
        }),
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
    await userEvent.click(
      main.getByRole('link', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), name].join(' · '),
      }),
    );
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
  await userEvent.click(
    await main.findByRole('link', {
      name: `${human.displayName} · ${m.acctdirectory_details({ handle: '@' + human.handle })}`,
    }),
  );
  await expect(await main.findByRole('link', { name: m.managed_delete_self() })).toBeVisible();
  await inspectChangeHelp(canvasElement);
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
