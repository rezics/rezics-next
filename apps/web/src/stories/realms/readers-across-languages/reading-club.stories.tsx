import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { realmClubLabels } from '../../../community/realm-club-labels';
import { realmReadingMeetingAnchor, realmReadingScheduleHeading } from '../../../community/realm-reading-return';
import { exactCollectionShare } from '../../../kernel/fake/collection-exact-share';
import { prepareReadingClub, readingClubPollId } from '../../../kernel/fake/realm-club';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  participationAccountId,
} from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { newThreadReady, PageStory } from '../../page';
import { prepareRealmMemberRoster } from '../../support/realm-member-roster';
import { threadLocation } from '../../../threads/thread-href';
import { clubLabels } from '../../../library/collections/club-labels';

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Reading club',
  id: 'realms-reading-club',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const home = `/realms/by-address/${interfaceRealmAddress}#${realmReadingScheduleHeading}`;
const secondMeeting = realmReadingMeetingAnchor('01a1a800-0000-7000-8000-000000000114');

function prepareManager() {
  const releaseClub = prepareReadingClub();
  const releaseRoster = prepareRealmMemberRoster();
  return () => {
    releaseRoster();
    releaseClub();
  };
}

function visit(path: string, accountId = realmSettingsOwnerId) {
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      credentialMode="session"
      path={path}
      prepareFixture={accountId === realmSettingsOwnerId ? prepareManager : prepareReadingClub}
    />
  );
}

export const Schedule: Story = {
  name: 'Schedule with repeated editions',
  render: visit(home),
  play: async ({ canvasElement }) => {
    const controls = within(
      await within(canvasElement).findByRole('region', { name: m.realm_reading_schedule_heading() }),
    );
    const labels = realmClubLabels();
    await expect(controls.getByRole('link', { name: labels.create })).toHaveAttribute(
      'href',
      expect.stringContaining('bookPoll=next'),
    );
    await expect(controls.getByRole('link', { name: m.realm_members_heading() })).toBeVisible();
    const entries = controls.getAllByText(labels.guide, { exact: false });
    await expect(entries[1]).toHaveAttribute('href', expect.stringContaining(exactCollectionShare.duplicate.id));
  },
};

export const Member: Story = {
  name: 'Member view without roster access',
  render: visit(home, participationAccountId),
  play: async ({ canvasElement }) => {
    const controls = within(
      await within(canvasElement).findByRole('region', { name: m.realm_reading_schedule_heading() }),
    );
    await expect(controls.queryByRole('link', { name: m.realm_members_heading() })).toBeNull();
    await expect(controls.getByText(realmClubLabels().vote, { exact: false })).toHaveAttribute(
      'href',
      expect.stringContaining(readingClubPollId),
    );
  },
};

export const Poll: Story = {
  name: 'Propose the next book',
  render: visit(`/discussions/new/${interfaceRealmId}?bookPoll=next`),
  play: async (context) => {
    await newThreadReady(context);
    const composer = within(context.canvasElement);
    await expect(composer.getByRole('textbox', { name: m.thread_poll_question() })).toHaveValue(
      realmClubLabels().question,
    );
    await expect(composer.getByRole('link', { name: m.realm_reading_schedule_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${interfaceRealmId}#${realmReadingScheduleHeading}`,
    );
    await expect(composer.queryByText(m.thread_poll_option({ number: 3 }))).toBeNull();
  },
};

export const Edit: Story = {
  name: 'Attach a reading guide and poll',
  render: visit(`/realms/${interfaceRealmId}/manage?section=schedule`),
};

export const Vote: Story = {
  name: 'Vote and return to the selected meeting',
  render: () => {
    const locale = getLocale();
    const href = threadLocation(
      locale,
      { id: readingClubPollId },
      undefined,
      undefined,
      undefined,
      `/${locale}/realms/${interfaceRealmId}#${secondMeeting}`,
    );
    return visit(href.slice(locale.length + 1), participationAccountId)();
  },
};

export const FromScheduleToPoll: Story = {
  tags: ['interaction'],
  render: visit(home, participationAccountId),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(realmClubLabels().vote, { exact: false }));
    const option = await view.findByRole('radio', { name: 'The Little Prince · bilingual edition' });
    await userEvent.click(option);
    await userEvent.click(view.getByRole('button', { name: m.thread_poll_vote() }));
    await expect(await view.findByText(m.thread_poll_your_vote())).toBeVisible();
    const destination = `/${getLocale()}/realms/${interfaceRealmId}#${secondMeeting}`;
    const back = view.getAllByRole('link').find((link) => link.getAttribute('href') === destination);
    if (!back) throw new Error('Missing return to the second meeting.');
    await userEvent.click(back);
    await expect((await view.findByText(m.realm_reading_schedule_selected())).closest('li')).toHaveAttribute(
      'id',
      secondMeeting,
    );
  },
};

export const FromScheduleToGuide: Story = {
  tags: ['interaction'],
  render: visit(home, participationAccountId),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const links = await view.findAllByText(realmClubLabels().guide, { exact: false });
    await userEvent.click(links[0]!);
    const labels = clubLabels();
    await expect(await view.findByText(`${labels.club} · ${labels.rule} 2`)).toBeVisible();
  },
};

export const FromScheduleToMembers: Story = {
  tags: ['interaction'],
  render: visit(home),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
    await expect(
      await view.findByRole('button', { name: m.realm_members_inspect_account({ account: 'mina-books' }) }),
    ).toBeVisible();
  },
};
