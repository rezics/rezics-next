import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { checkInSubject, ineligibleCheckInSubject, prepareCheckInFixture } from '../../../kernel/fake/check-in';
import { interfaceRealmTitle, interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, type PreparePageFixture } from '../../page';

const meta = {
  title: 'Account/Check-in',
  id: 'pages-account-check-in',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The signed-in Check-in page with synthetic Kernel responses. Attendance and the independent Global and Realm XP grants follow the installed page workflow.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function route(prepareFixture: PreparePageFixture, path = '/check-in') {
  const prepare = () => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseFixture = prepareFixture();
    return () => {
      releaseFixture?.();
      releaseRequests();
    };
  };
  return () => <PageStory visitor="Signed In" credentialMode="session" path={path} prepareFixture={prepare} />;
}

function xpDelta(value: number) {
  return m.checkin_history_delta({
    xp: new Intl.NumberFormat(getLocale(), { signDisplay: 'exceptZero' }).format(value),
  });
}

export const Eligible: Story = {
  render: route(prepareCheckInFixture('eligible')),
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: m.checkin_title() })).toBeVisible();
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    const attend = await global.findByRole('button', { name: m.checkin_action() });
    await expect(global.getByText(m.checkin_task_gate())).toBeVisible();
    await expect(global.queryByRole('button', { name: m.checkin_claim() })).toBeNull();

    await userEvent.click(attend);
    await expect(await global.findByRole('button', { name: m.checkin_complete() })).toBeDisabled();
    await expect(global.getByText(m.checkin_xp({ level: 1, xp: 0 }))).toBeVisible();
    await expect(global.getByRole('button', { name: m.checkin_claim() })).toBeDisabled();
    await userEvent.type(global.getByRole('textbox', { name: m.checkin_subject() }), `/subjects/${checkInSubject}`);
    await userEvent.click(global.getByRole('button', { name: m.checkin_claim() }));
    await expect(await global.findByText(m.checkin_task_complete())).toBeVisible();
    await expect(global.getByText(m.checkin_xp({ level: 1, xp: 25 }))).toBeVisible();
    await expect(global.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  },
};

export const CheckedIn: Story = {
  render: route(prepareCheckInFixture('checked-in')),
  play: async ({ canvas }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByRole('button', { name: m.checkin_complete() })).toBeDisabled();
    await expect(global.getByText(m.checkin_task_complete())).toBeVisible();
    await expect(global.queryByRole('button', { name: m.checkin_claim() })).toBeNull();
  },
};

export const RecentXpActivity: Story = {
  render: route(prepareCheckInFixture('history')),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await userEvent.click(await global.findByRole('button', { name: m.checkin_history() }));
    const history = within(await global.findByRole('region', { name: m.checkin_history() }));
    const rows = await history.findAllByRole('listitem');
    const withdrawn = within(rows[0]!);
    await expect(withdrawn.getByText(m.checkin_history_correction())).toBeVisible();
    await expect(withdrawn.getByText(m.checkin_history_source_withdrawn())).toBeVisible();
    await expect(withdrawn.getByText(xpDelta(-25))).toBeVisible();
    const award = within(rows[1]!);
    await expect(award.getByText(m.checkin_history_award())).toBeVisible();
    await expect(award.getByText(xpDelta(25))).toBeVisible();
    await expect(within(rows[2]!).getByText(m.checkin_history_eligibility_corrected())).toBeVisible();
  },
};

export const SiteAndSpace: Story = {
  parameters: { admitted: ['checkin_global_xp', 'checkin_realm_xp'] },
  render: route(prepareCheckInFixture('site-and-realm')),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await userEvent.click(await global.findByRole('button', { name: m.checkin_history() }));
    await expect(await global.findByText(m.checkin_history_empty())).toBeVisible();

    await userEvent.selectOptions(
      await canvas.findByRole('combobox', { name: m.checkin_realm_label() }),
      interfaceRealmId,
    );
    const space = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    await userEvent.click(await space.findByRole('button', { name: m.checkin_action() }));
    await expect(await space.findByRole('button', { name: m.checkin_complete() })).toBeDisabled();
    await expect(global.getByRole('button', { name: m.checkin_action() })).toBeEnabled();
    await userEvent.type(space.getByRole('textbox', { name: m.checkin_subject() }), ineligibleCheckInSubject);
    await userEvent.click(space.getByRole('button', { name: m.checkin_claim() }));
    await expect(await space.findByText(m.checkin_ineligible())).toBeVisible();
    const subject = await space.findByRole('textbox', { name: m.checkin_subject() });
    await waitFor(() => expect(subject).toBeEnabled());
    await userEvent.clear(subject);
    await userEvent.type(subject, checkInSubject);
    await userEvent.click(space.getByRole('button', { name: m.checkin_claim() }));
    await expect(await space.findByText(m.checkin_task_complete())).toBeVisible();
    await userEvent.click(space.getByRole('button', { name: m.checkin_history() }));
    await expect(await space.findByText(xpDelta(25))).toBeVisible();
    await expect(global.getByRole('button', { name: m.checkin_history() })).toHaveAttribute('aria-expanded', 'false');
  },
};

export const Denied: Story = {
  render: route(prepareCheckInFixture('denied')),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByText(m.checkin_denied())).toBeVisible();
    await userEvent.selectOptions(
      await canvas.findByRole('combobox', { name: m.checkin_realm_label() }),
      interfaceRealmId,
    );
    const space = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    await expect(await space.findByText(m.checkin_denied())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.checkin_action() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.checkin_history() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.checkin_retry() })).toBeNull();
  },
};

export const SpaceXpNotGranted: Story = {
  globals: { viewport: { value: 'phone390' } },
  parameters: { admitted: ['checkin_global_xp'] },
  render: route(prepareCheckInFixture('attendance-only'), `/check-in?realm=${interfaceRealmId}`),
  play: async ({ canvas }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByRole('button', { name: m.checkin_history() })).toBeVisible();
    const space = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    await expect(canvas.getByRole('combobox', { name: m.checkin_realm_label() })).toHaveValue(interfaceRealmId);
    await expect(await canvas.findByRole('button', { name: m.checkin_next_realms() })).toBeVisible();
    await expect(await space.findByRole('button', { name: m.checkin_action() })).toBeEnabled();
    await expect(space.getByRole('link', { name: m.my_realms_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${interfaceRealmId}`,
    );
    await expect(space.queryByRole('progressbar')).toBeNull();
    await expect(space.queryByText(m.checkin_xp({ level: 1, xp: 0 }))).toBeNull();
    await expect(space.queryByRole('button', { name: m.checkin_claim() })).toBeNull();
    await expect(space.queryByRole('button', { name: m.checkin_history() })).toBeNull();
  },
};

export const Retry: Story = {
  render: route(prepareCheckInFixture('retry')),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByText(m.checkin_unavailable())).toBeVisible();
    await userEvent.click(global.getByRole('button', { name: m.checkin_retry() }));
    await userEvent.click(await global.findByRole('button', { name: m.checkin_action() }));
    await expect(await global.findByText(m.checkin_unavailable())).toBeVisible();
    await expect(global.queryByRole('button', { name: m.checkin_complete() })).toBeNull();

    const retryAttendance = await global.findByRole('button', { name: m.checkin_action() });
    await waitFor(() => expect(retryAttendance).toBeEnabled());
    await userEvent.click(retryAttendance);
    await expect(await global.findByRole('button', { name: m.checkin_complete() })).toBeDisabled();
  },
};
