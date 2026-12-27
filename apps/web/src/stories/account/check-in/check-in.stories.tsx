import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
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
    await expect(await global.findByText(m.checkin_complete())).toBeVisible();
    await expect(global.getByText(m.checkin_xp({ level: 1, xp: 0 }))).toBeVisible();
    await expect(global.getByRole('button', { name: m.checkin_claim() })).toBeDisabled();
    await userEvent.type(global.getByRole('combobox', { name: m.checkin_subject() }), `/subjects/${checkInSubject}`);
    await userEvent.click(
      await within(global.getByRole('combobox', { name: m.checkin_subject() }).ownerDocument.body).findByRole(
        'option',
        { name: /The Little Prince/ },
      ),
    );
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
    await expect(await global.findByText(m.checkin_complete())).toBeVisible();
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
    const back = history.getByRole('button', { name: m.rwchecklogs_return({ name: m.checkin_global() }) });
    back.focus();
    await userEvent.keyboard('{Enter}');
    await expect(global.getByRole('heading', { name: m.checkin_global() })).toHaveFocus();
    await expect(global.getByRole('button', { name: m.checkin_history() })).toHaveAttribute('aria-expanded', 'false');
  },
};

export const SameNameRealms: Story = {
  parameters: { admitted: ['checkin_global_xp', 'checkin_realm_xp'] },
  render: route(prepareCheckInFixture('namesakes'), `/check-in?realm=${interfaceRealmId}`),
};

export const SiteAndSpace: Story = {
  parameters: { admitted: ['checkin_global_xp', 'checkin_realm_xp'] },
  render: route(prepareCheckInFixture('site-and-realm')),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await userEvent.click(await global.findByRole('button', { name: m.checkin_history() }));
    await expect(await global.findByText(m.checkin_history_empty())).toBeVisible();

    await chooseSelectValue(await canvas.findByRole('combobox', { name: m.checkin_realm_label() }), interfaceRealmId);
    const space = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    await userEvent.click(await space.findByRole('button', { name: m.checkin_action() }));
    await expect(await space.findByText(m.checkin_complete())).toBeVisible();
    await expect(global.getByRole('button', { name: m.checkin_action() })).toBeEnabled();
    await userEvent.type(space.getByRole('combobox', { name: m.checkin_subject() }), ineligibleCheckInSubject);
    await userEvent.click(
      await within(space.getByRole('combobox', { name: m.checkin_subject() }).ownerDocument.body).findByRole('option', {
        name: /The Tale of Genji/,
      }),
    );
    await userEvent.click(space.getByRole('button', { name: m.checkin_claim() }));
    await expect(await space.findByText(m.checkin_ineligible())).toBeVisible();
    const subject = await space.findByRole('combobox', { name: m.checkin_subject() });
    await waitFor(() => expect(subject).toBeEnabled());
    await userEvent.clear(subject);
    await userEvent.type(subject, checkInSubject);
    await userEvent.click(await within(subject.ownerDocument.body).findByRole('option', { name: /The Little Prince/ }));
    await userEvent.click(space.getByRole('button', { name: m.checkin_claim() }));
    await expect(await space.findByText(m.checkin_task_complete())).toBeVisible();
    await userEvent.click(space.getByRole('button', { name: m.checkin_history() }));
    await expect(await space.findByText(xpDelta(25))).toBeVisible();
    await expect(global.getByRole('button', { name: m.checkin_history() })).toHaveAttribute('aria-expanded', 'false');
  },
};

export const Denied: Story = {
  render: route(prepareCheckInFixture('denied')),
  play: async ({ canvas }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByText(m.checkin_denied())).toBeVisible();
    await chooseSelectValue(await canvas.findByRole('combobox', { name: m.checkin_realm_label() }), interfaceRealmId);
    const space = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    await expect(await space.findByText(m.checkin_denied())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.checkin_action() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.checkin_history() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.checkin_retry() })).toBeNull();
  },
};

export const PagedRealmHistory: Story = {
  parameters: { admitted: ['checkin_global_xp', 'checkin_realm_xp'] },
  render: route(prepareCheckInFixture('paged-history')),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    const draft = await global.findByRole('combobox', { name: m.checkin_subject() });
    await userEvent.type(draft, ineligibleCheckInSubject);
    await userEvent.click(await within(draft.ownerDocument.body).findByRole('option', { name: /The Tale of Genji/ }));
    const draftTitle = (draft as HTMLInputElement).value;
    await expect(draftTitle).not.toBe(ineligibleCheckInSubject);
    const picker = within(await canvas.findByRole('region', { name: m.checkin_realm() }));
    await expect(await picker.findByText(m.rwchecklogs_empty_page())).toBeVisible();
    await expect(picker.queryByText(m.checkin_no_realms())).toBeNull();
    picker.getByRole('button', { name: m.checkin_next_realms() }).focus();
    await userEvent.keyboard('{Enter}');
    const select = await picker.findByRole('combobox', { name: m.checkin_realm_label() });
    await waitFor(() => expect(select).toHaveFocus());
    await chooseSelectValue(select, interfaceRealmId);
    const realm = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    const attend = await realm.findByRole('button', { name: m.checkin_action() });
    await expect(attend).toBeEnabled();
    await expect(draft).toHaveValue(draftTitle);
    await expect(picker.getByRole('button', { name: m.checkin_previous_realms() })).toBeVisible();
    attend.focus();
    await userEvent.keyboard('{Enter}');
    const input = await realm.findByRole('combobox', { name: m.checkin_subject() });
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, checkInSubject);
    await userEvent.click(await within(input.ownerDocument.body).findByRole('option', { name: /The Little Prince/ }));
    const realmTitle = (input as HTMLInputElement).value;
    await expect(realmTitle).not.toBe(checkInSubject);
    await userEvent.click(picker.getByRole('button', { name: m.checkin_previous_realms() }));
    await expect(await picker.findByText(m.rwchecklogs_empty_page())).toBeVisible();
    await expectSelectValue(select, interfaceRealmId);
    await expect(input).toHaveValue(realmTitle);
    const activity = realm.getByRole('button', { name: m.checkin_history() });
    await expect(activity).toHaveAccessibleDescription(interfaceRealmTitle);
    await userEvent.click(activity);
    await expect(await realm.findByText(m.checkin_history_empty())).toBeVisible();
    await userEvent.click(realm.getByRole('button', { name: m.checkin_claim() }));
    await expect(await realm.findByText(m.checkin_task_complete())).toBeVisible();
    const history = within(await realm.findByRole('region', { name: m.checkin_history() }));
    await expect(await history.findByText(m.checkin_history_unavailable())).toBeVisible();
    await expect(history.queryByText(m.checkin_history_empty())).toBeNull();
    await expect(history.queryByRole('listitem')).toBeNull();
    await userEvent.click(history.getByRole('button', { name: m.checkin_retry() }));
    await expect(await history.findByText(xpDelta(25))).toBeVisible();
    await expect(global.queryByText(xpDelta(25))).toBeNull();
    await userEvent.click(history.getByRole('button', { name: m.rwchecklogs_return({ name: interfaceRealmTitle }) }));
    await expect(realm.getByRole('heading', { name: interfaceRealmTitle })).toHaveFocus();
    await expect(activity).toHaveAttribute('aria-expanded', 'false');
    await expectSelectValue(select, interfaceRealmId);
    await expect(draft).toHaveValue(draftTitle);
    await chooseSelectValue(select, '');
    await waitFor(() => expect(canvas.queryByRole('region', { name: interfaceRealmTitle })).toBeNull());
    await expect(draft).toBeVisible();
    await expect(draft).toHaveValue(draftTitle);
  },
};

export const SpaceXpNotGranted: Story = {
  parameters: { admitted: ['checkin_global_xp'] },
  render: route(prepareCheckInFixture('attendance-only'), `/check-in?realm=${interfaceRealmId}`),
  play: async ({ canvas, userEvent }) => {
    const global = within(await canvas.findByRole('region', { name: m.checkin_global() }));
    await expect(await global.findByRole('button', { name: m.checkin_history() })).toBeVisible();
    const space = within(await canvas.findByRole('region', { name: interfaceRealmTitle }));
    await expectSelectValue(canvas.getByRole('combobox', { name: m.checkin_realm_label() }), interfaceRealmId);
    await expect(await canvas.findByRole('button', { name: m.checkin_next_realms() })).toBeVisible();
    await expect(await space.findByRole('button', { name: m.checkin_action() })).toBeEnabled();
    await expect(space.getByRole('link', { name: interfaceRealmTitle })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${interfaceRealmId}`,
    );
    await expect(space.queryByRole('progressbar')).toBeNull();
    await expect(space.queryByText(m.checkin_xp({ level: 1, xp: 0 }))).toBeNull();
    await expect(space.queryByRole('button', { name: m.checkin_claim() })).toBeNull();
    await expect(space.queryByRole('button', { name: m.checkin_history() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.checkin_next_realms() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.checkin_previous_realms() })).toBeEnabled());
    await expectSelectValue(canvas.getByRole('combobox', { name: m.checkin_realm_label() }), interfaceRealmId);
    await expect(space.getByRole('button', { name: m.checkin_action() })).toBeEnabled();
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
    await expect(global.queryByText(m.checkin_complete())).toBeNull();

    const retryAttendance = await global.findByRole('button', { name: m.checkin_action() });
    await waitFor(() => expect(retryAttendance).toBeEnabled());
    await userEvent.click(retryAttendance);
    await expect(await global.findByText(m.checkin_complete())).toBeVisible();
  },
};
