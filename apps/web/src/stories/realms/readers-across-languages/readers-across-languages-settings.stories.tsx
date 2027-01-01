import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { answerPolicyFixture } from '../../../kernel/fake/answer-policy';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  interfaceRealmTitle,
} from '../../../kernel/fake/realm-home-interface';
import {
  realmBanOperatorId,
  realmReportsReaderId,
  realmSettingsOwnerId,
} from '../../../kernel/fake/realm-home-interface-settings';
import { appCopy } from '../../../community/realm-management/apps-messages';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady } from '../../page';
import { managementNavigation } from '../../support/realm-management';

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Management',
  id: 'realms-readers-across-languages-settings',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const publicPath = `/realms/by-address/${interfaceRealmAddress}`;
const manage = `/realms/${interfaceRealmId}/manage`;
function render(path: string, accountId?: string) {
  return () => <PageStory visitor="Signed In" accountId={accountId} credentialMode="session" path={path} />;
}
async function workspace(canvas: HTMLElement, title: string) {
  const main = await within(canvas).findByRole('main');
  const view = within(main);
  await expect(await view.findByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(view.getAllByText(interfaceRealmTitle, { exact: true })[0]!).toBeVisible();
  await expect(view.queryByRole('navigation', { name: m.realm_view_navigation() })).toBeNull();
  await expect(main.querySelector('[data-slot="realm-home-presentation"]')).toBeNull();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return view;
}

export const FromAbout: Story = {
  name: 'Manage Realm from About and return',
  render: render(`${publicPath}?view=about`, realmSettingsOwnerId),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const navigation = within(await view.findByRole('navigation', { name: m.realm_view_navigation() }));
    const entry = await view.findByRole('link', { name: m.rw_realm_manage() });
    await expect(navigation.queryByRole('link', { name: m.realm_view_settings() })).toBeNull();
    await expect(navigation.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
    await expect(entry).toHaveAttribute('href', expect.stringContaining(manage));
    await userEvent.click(entry);
    const overview = await workspace(context.canvasElement, m.rw_realm_overview());
    const back = overview.getByRole('link', { name: m.rw_realm_view() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}${publicPath}?view=about`);
    await expect(await overview.findByRole('link', { name: m.rw_realm_discussion_reports() })).toBeVisible();
    await expect(overview.getByText('The Little Prince · bilingual edition', { exact: false })).toBeVisible();
    await expect(overview.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
    await userEvent.click(back);
    await waitFor(() => {
      expect(view.getByRole('link', { name: m.realm_view_about() })).toHaveAttribute('aria-current', 'page');
      expect(view.getByRole('link', { name: m.rw_realm_manage() })).toHaveFocus();
    });
  },
};

export const Manager: Story = {
  name: 'Manager overview',
  render: render(manage, realmSettingsOwnerId),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.rw_realm_overview());
    await expect(await view.findByRole('link', { name: m.moderation_scope_realm_reports() })).toBeVisible();
    await expect(view.getByText(m.board_community_members({ count: 128 }))).toBeVisible();
    await expect(view.getByRole('heading', { name: m.rw_insights_title(), level: 2 })).toBeVisible();
    for (const [label, path] of [
      [m.rw_activity_title(), 'participation'],
      [m.rw_activity_reports(), 'realms'],
    ] as const) {
      await expect(view.getByRole('link', { name: label })).toHaveAttribute(
        'href',
        expect.stringContaining(`/insights/${path}/${interfaceRealmId}`),
      );
    }
    const followers = view.getByRole('link', { name: m.rwrealmcounts_followers() });
    await expect(followers).toHaveAttribute(
      'href',
      `/${getLocale()}/library/follow-counts?targetType=realm&targetId=${interfaceRealmId}`,
    );
    await expect(view.getByText(m.realm_appearance_no_rules())).toBeVisible();
  },
};

export const SectionMenu: Story = {
  name: 'Section menu, keyboard dismissal and focus',
  render: render(manage, realmSettingsOwnerId),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.rw_realm_overview());
    const body = within(canvasElement.ownerDocument.body);
    const name = `${m.rw_realm_manage()} · ${m.rw_realm_overview()}`;
    if (canvasElement.ownerDocument.defaultView!.matchMedia('(max-width: 767px)').matches) {
      const opener = await view.findByRole('button', { name });
      opener.focus();
      await userEvent.keyboard('{Enter}');
      const dialog = await body.findByRole('dialog', { name: m.shell_navigation() });
      await expect(await within(dialog).findByRole('region', { name: m.rw_realm_manage() })).toBeVisible();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => {
        expect(body.queryByRole('dialog', { name: m.shell_navigation() })).toBeNull();
        expect(opener).toHaveFocus();
      });
      await userEvent.click(opener);
    } else {
      await expect(view.queryByRole('button', { name })).toBeNull();
    }
    const nav = within(await body.findByRole('region', { name: m.rw_realm_manage() }));
    await expect(nav.getByRole('link', { name: m.rwrealmcounts_followers() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/follow-counts?targetType=realm&targetId=${interfaceRealmId}`,
    );
    await userEvent.click(nav.getByRole('link', { name: m.rw_realm_community() }));
    const heading = await view.findByRole('heading', { level: 1, name: m.rw_realm_community() });
    await waitFor(() => {
      expect(body.queryByRole('dialog', { name: m.shell_navigation() })).toBeNull();
      expect(heading).toHaveFocus();
    });
  },
};

export const Community: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={realmSettingsOwnerId}
      credentialMode="session"
      prepareFixture={answerPolicyFixture}
      path={`${manage}?section=community`}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.rw_realm_community());
    await expect(view.getByRole('link', { name: m.realm_members_heading() })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.access_heading() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
  },
};

export const AnswerConflict: Story = {
  name: 'Answer policy changed by a second manager',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={realmSettingsOwnerId}
      credentialMode="session"
      prepareFixture={() => {
        const dispose = prepareStoryServerRequests();
        const finish = answerPolicyFixture(true);
        return () => {
          finish();
          dispose();
        };
      }}
      path={`${manage}?section=community`}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const policy = await view.findByRole('combobox', { name: m.board_answer_setting() });
    await userEvent.click(policy);
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('option', { name: m.board_answer_questions() }),
    );
    await userEvent.click(view.getByRole('button', { name: m.board_answer_save() }));
    await expect(await view.findByText(m.access_review_current() + ' · ' + m.board_answer_all())).toBeVisible();
    await expect(view.getByRole('combobox', { name: m.board_answer_setting() })).toHaveTextContent(
      m.board_answer_questions(),
    );
    await expect(view.getByRole('button', { name: m.board_answer_save() })).toBeEnabled();
    await userEvent.click(view.getByRole('button', { name: m.action_cancel() }));
    await expect(view.getByRole('combobox', { name: m.board_answer_setting() })).toHaveTextContent(
      m.board_answer_all(),
    );
  },
};

export const ReportsOnly: Story = {
  name: 'Moderator with reports only',
  render: render(`/realms/${interfaceRealmId}`, realmReportsReaderId),
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    const moderation = await view.findByRole('link', { name: m.rw_realm_moderation() });
    await expect(view.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
    await userEvent.click(moderation);
    const current = await workspace(canvasElement, m.rw_realm_moderation());
    for (const label of [m.rw_realm_discussion_reports(), m.moderation_workbench_queue_appeals()]) {
      await expect(current.getByRole('link', { name: label })).toHaveAttribute(
        'href',
        expect.stringContaining(`place=${interfaceRealmId}`),
      );
    }
    const nav = await managementNavigation(canvasElement);
    await expect(nav.getByRole('link', { name: m.rw_realm_moderation() })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: m.rw_insights_title() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/insights/realms/${interfaceRealmId}`),
    );
    for (const label of [
      m.realm_view_settings(),
      m.realm_bans_heading(),
      m.rw_realm_community(),
      m.rwrealmcounts_followers(),
    ]) {
      await expect(nav.queryByRole('link', { name: label })).toBeNull();
    }
  },
};

export const BansOnly: Story = {
  name: 'Moderation limited to bans',
  render: render(publicPath, realmBanOperatorId),
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    const link = await view.findByRole('link', { name: m.realm_bans_heading() });
    await expect(view.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.rw_realm_moderation() })).toBeNull();
    await userEvent.click(link);
    const current = await workspace(canvasElement, m.realm_bans_heading());
    await expect(await current.findByText(m.realm_bans_empty())).toBeVisible();
  },
};

export const Member: Story = {
  name: 'Direct appearance link without a grant',
  render: render(`${manage}?section=appearance`),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.rw_realm_manage());
    await expect(await view.findByText(m.access_denied())).toBeVisible();
    await expect(view.queryByRole('region', { name: m.realm_appearance_heading() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.rw_activity_title() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.rw_activity_reports() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.rwrealmcounts_followers() })).toBeNull();
    await expect(view.getByRole('link', { name: m.rw_realm_view() })).toHaveAttribute(
      'href',
      `/${getLocale()}${publicPath}`,
    );
  },
};

export const Settings: Story = {
  name: 'Edit the address, choose appearance and manage app links',
  render: render(`${manage}?section=settings`, realmSettingsOwnerId),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.realm_view_settings());
    await expect(view.getByText(interfaceRealmAddress)).toBeVisible();
    const apps = within(view.getByRole('region', { name: appCopy().title }));
    await expect(apps.getByRole('button', { name: appCopy().browse })).toHaveAttribute('aria-expanded', 'false');
    await expect(await view.findByRole('link', { name: m.realm_setup_entry() })).toHaveAttribute(
      'href',
      expect.stringContaining(`realmId=${interfaceRealmId}`),
    );
    await expect(view.getByRole('link', { name: m.realm_appearance_heading() })).toHaveAttribute(
      'href',
      expect.stringContaining('section=appearance'),
    );
    await expect(view.queryByRole('button', { name: m.container_lifecycle_remove() })).toBeNull();
  },
};

export const Lifecycle: Story = {
  name: 'Lifecycle actions stay separate from routine editing',
  render: render(`${manage}?section=lifecycle`, realmSettingsOwnerId),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.container_lifecycle_realm());
    await expect(await view.findByRole('region', { name: m.container_lifecycle_realm() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.realm_setup_entry() })).toBeNull();
  },
};

export const Schedule: Story = {
  name: 'Keep a draft across section changes',
  render: render(`${manage}?section=schedule`, realmSettingsOwnerId),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.realm_reading_schedule_heading());
    const reading = view.getByRole('textbox', { name: m.realm_reading_schedule_reading() });
    await userEvent.clear(reading);
    await userEvent.type(reading, 'Bring two translations.');
    const nav = await managementNavigation(canvasElement);
    await userEvent.click(nav.getByRole('link', { name: m.rw_realm_publishing() }));
    await expect(await view.findByRole('link', { name: m.realm_question_management_link() })).toBeVisible();
    await expect(reading).toBeInTheDocument();
    await expect(reading).not.toBeVisible();
    await userEvent.click(view.getByRole('link', { name: m.realm_reading_schedule_heading() }));
    const restored = await view.findByRole('textbox', { name: m.realm_reading_schedule_reading() });
    await expect(restored).toBe(reading);
    await expect(restored).toHaveValue('Bring two translations.');
  },
};

export const LongAssignment: Story = {
  name: 'Shorten an assignment without losing the last edition',
  render: render(`${manage}?section=schedule`, realmSettingsOwnerId),
  play: async ({ canvasElement }) => {
    const view = await workspace(canvasElement, m.realm_reading_schedule_heading());
    const reading = view.getByRole('textbox', { name: m.realm_reading_schedule_reading() });
    const assignment = [
      'Bring both translations. Before the meeting, compare the end of the first part with the opening of the next.',
      'Bilingual edition · Finish the first section. Include the last illustration and the letter that follows it.',
      'Pocket edition · The first section ends earlier. Read into the next chapter and stop immediately after the letter.',
    ].join(' ');
    await userEvent.clear(reading);
    await userEvent.paste(assignment);
    await expect(reading).toHaveValue(assignment);
    await expect(view.getByRole('button', { name: m.realm_reading_schedule_save() })).toBeDisabled();
  },
};
