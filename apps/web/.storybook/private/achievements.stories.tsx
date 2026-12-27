import { useRef, useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  AchievementOperatorPage,
  AchievementsPage,
  AchievementUnlockNotices,
  ProfileAchievements,
  type AchievementDefinitionPin,
  type AchievementMemberRow,
  type AchievementOperatorDefinition,
} from '../../src/features/achievements';

import { m } from '../../src/paraglide/messages.js';
import { PageStory } from '../../src/stories/page';
import { prepareStoryServerRequests } from '../react-start';
import { prepareLargeAchievements, prepareSameDayAwards } from '../../src/kernel/fake/achievement-pages';

const earnedAt = '2026-11-29T04:00:00.000Z';
const sampleAccount = '019b37c0-182e-7000-8000-000000000001';
const memberRows: readonly AchievementMemberRow[] = [
  {
    key: 'first-approved-post',
    version: 1,
    title: 'First approved post',
    description: 'Contribute an approved post to a discussion.',
    state: 'earned',
    profile: false,
    inbox: false,
    hidden: false,
    canShowProfile: true,
    canShowInbox: true,
    earnedAt,
    evidence: [{ source: 'approved-post', reference: 'example-post-1', occurredAt: earnedAt }],
    requirements: [{ source: 'approved-post', count: 1, required: 1 }],
    corrections: [],
  },
  {
    key: 'community-and-catalogue',
    version: 2,
    title: 'Community and catalogue',
    description: 'Contribute to discussions and improve the catalogue.',
    state: 'in-progress',
    profile: false,
    inbox: false,
    hidden: false,
    canShowProfile: false,
    canShowInbox: false,
    requirements: [
      { source: 'approved-post', count: 2, required: 3 },
      { source: 'adopted-catalogue-correction', count: 1, required: 1 },
    ],
  },
  {
    key: 'catalogue-repair',
    version: 1,
    title: 'Catalogue repair',
    description: 'Complete a qualifying correction to a catalogue record.',
    state: 'revoked',
    profile: false,
    inbox: false,
    hidden: true,
    canShowProfile: false,
    canShowInbox: false,
    earnedAt,
    evidence: [{ source: 'adopted-catalogue-correction', reference: 'example-correction-1', occurredAt: earnedAt }],
    requirements: [{ source: 'adopted-catalogue-correction', count: 1, required: 1 }],
    corrections: [
      {
        status: 'revoked',
        reason: 'The catalogue correction was reassigned to its original contributor.',
        occurredAt: '2026-11-30T02:00:00.000Z',
      },
    ],
  },
];

function Fixture({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <p className="border-b border-border px-4 py-2 text-center text-xs text-muted-foreground">
        Storybook fixture data
      </p>
      {children}
    </main>
  );
}

function MemberFixture({ empty = false, retry = false }: { empty?: boolean; retry?: boolean }) {
  const [rows, setRows] = useState(empty ? [] : memberRows);
  const failNext = useRef(retry);
  return (
    <Fixture>
      <AchievementsPage
        rows={rows}
        onSetVisibility={async (visibility) => {
          if (failNext.current) {
            failNext.current = false;
            throw new Error('Fixture interrupted the first save');
          }
          setRows((current) => current.map((row) => (row.key === visibility.key ? { ...row, ...visibility } : row)));
        }}
      />
    </Fixture>
  );
}

const initialDefinitions: readonly AchievementOperatorDefinition[] = [
  {
    key: 'community-and-catalogue',
    version: 2,
    title: 'Community and catalogue',
    description: 'Contribute to discussions and improve the catalogue.',
    state: 'draft',
    hidden: false,
  },
  {
    key: 'first-approved-post',
    version: 1,
    title: 'First approved post',
    description: 'Contribute an approved post to a discussion.',
    state: 'published',
    hidden: false,
  },
];

function OperatorFixture({ retryCorrection = false }: { retryCorrection?: boolean }) {
  const [definitions, setDefinitions] = useState(initialDefinitions);
  const firstCorrection = useRef<string | null>(null);
  const transition = (pin: AchievementDefinitionPin, state: AchievementOperatorDefinition['state']) => {
    setDefinitions((current) =>
      current.map((row) => (row.key === pin.key && row.version === pin.version ? { ...row, state } : row)),
    );
  };
  return (
    <Fixture>
      <AchievementOperatorPage
        definitions={definitions}
        onPreview={async () => memberRows[1]!.requirements}
        onPublish={async (pin) => transition(pin, 'published')}
        onRetire={async (pin) => transition(pin, 'retired')}
        onCorrect={async ({ idempotencyKey }) => {
          if (!retryCorrection) return;
          if (!firstCorrection.current) {
            firstCorrection.current = idempotencyKey;
            throw new Error('Storybook fixture lost the response.');
          }
          if (idempotencyKey !== firstCorrection.current) throw new Error('Correction retry changed its identity.');
        }}
        onCreateDraft={async (input) => {
          setDefinitions((current) => [...current, { ...input, state: 'draft' }]);
        }}
      />
    </Fixture>
  );
}

const meta = {
  title: 'Account/Achievements',
  id: 'account-achievements',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Member: Story = {
  render: () => <MemberFixture />,
  globals: { viewport: { value: 'desktop1280' } },
};

export const MemberPhone: Story = {
  render: () => <MemberFixture />,
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(m.rwearned_settings()));
    await userEvent.click(canvas.getByRole('checkbox', { name: m.rwearned_profile() }));
    await userEvent.click(canvas.getByRole('button', { name: m.rw_personal_undo() }));
    await expect(canvas.getByRole('checkbox', { name: m.rwearned_profile() })).not.toBeChecked();
    await userEvent.click(canvas.getAllByText(m.rwearned_history())[0]!);
    await expect(canvas.getByText('example-post-1')).toBeVisible();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.rwearned_profile() }));
    await userEvent.click(canvas.getByRole('checkbox', { name: m.rwearned_inbox() }));
    await userEvent.click(canvas.getByRole('button', { name: m.rwearned_save() }));
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.rwearned_saved());
    await userEvent.click(canvas.getAllByText(m.rwearned_history())[1]!);
    await expect(
      canvas.getByText('The catalogue correction was reassigned to its original contributor.'),
    ).toBeVisible();
  },
};

export const MemberRecovery: Story = {
  render: () => <MemberFixture retry />,
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvas, canvasElement }) => {
    const title = memberRows[0]!.title;
    const award = canvas.getByRole('listitem', { name: title });
    const entry = within(award);
    const settings = entry.getByText(m.rwearned_settings()).closest('summary')!;
    settings.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(entry.getByRole('checkbox', { name: m.rwearned_inbox() }));
    await userEvent.click(entry.getByRole('button', { name: m.rwearned_save() }));
    await expect(await entry.findByRole('alert')).toHaveTextContent(m.rwearned_failed());
    await userEvent.click(settings);
    await expect(entry.getByText(m.rwearned_current({ audience: m.settings_privacy_private() }))).toBeVisible();
    await expect(entry.getByText(m.rwearned_draft({ audience: m.nav_inbox() }))).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rwearned_corrections() }));
    await expect(award).not.toBeVisible();
    const corrected = within(canvas.getByRole('listitem', { name: memberRows[2]!.title }));
    await expect(corrected.queryByText(m.rwearned_settings())).toBeNull();
    await userEvent.click(corrected.getByText(m.rwearned_history()));
    await expect(corrected.getByRole('heading', { name: m.rwearned_corrections() })).toBeVisible();
    await userEvent.click(corrected.getByRole('button', { name: m.rwearned_back() }));
    await expect(canvas.getByRole('searchbox')).toHaveFocus();
    const resume = canvas.getByRole('button', { name: m.rwearned_resume({ title }) });
    resume.focus();
    await userEvent.keyboard('{Enter}');
    await expect(settings).toHaveFocus();
    await expect(award).toBe(canvas.getByRole('listitem', { name: title }));
    await expect(entry.getByRole('checkbox', { name: m.rwearned_inbox() })).toBeChecked();
    await expect(entry.getByRole('checkbox', { name: m.rwearned_profile() })).not.toBeChecked();
    await expect(entry.getByRole('alert')).toHaveTextContent(m.rwearned_failed());
    await userEvent.click(entry.getByRole('button', { name: m.rwearned_save() }));
    await expect(await entry.findByText(m.rwearned_saved())).toBeVisible();
    await expect(entry.getByText(m.rwearned_current({ audience: m.nav_inbox() }))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.rwearned_resume({ title }) })).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

export const Empty: Story = { render: () => <MemberFixture empty /> };

export const ProfileAndInbox: Story = {
  render: () => {
    const { key, version, title, description } = memberRows[0]!;
    const badge = { key, title, description, earnedAt };
    return (
      <Fixture>
        <div className="mx-auto grid max-w-3xl gap-6 p-4 sm:p-8">
          <h1 className="sr-only">Achievement display previews</h1>
          <ProfileAchievements badges={[badge]} />
          <AchievementUnlockNotices
            renderProofLink={({ key, title, version, proofId }) => (
              <a href={`/achievements?${new URLSearchParams({ key, version: String(version), proofId })}`}>
                {title}
              </a>
            )}
            notices={[{ ...badge, id: 'example-notice-1', version, proofId: 'a'.repeat(64) }]}
          />
        </div>
      </Fixture>
    );
  },
};

export const Operator: Story = {
  render: () => <OperatorFixture />,
  globals: { viewport: { value: 'desktop1280' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('textbox', { name: 'Account ID for preview or correction' }), sampleAccount);
    await userEvent.click(canvas.getByRole('button', { name: 'Preview Community and catalogue version 2' }));
    await expect(await canvas.findByRole('heading', { name: 'Qualification preview' })).toBeVisible();
    await expect(canvas.getByRole('progressbar', { name: 'Approved post' })).toHaveAttribute('aria-valuenow', '2');
    await userEvent.click(canvas.getByRole('button', { name: 'Publish Community and catalogue version 2' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Retire Community and catalogue version 2' }));
    await expect(await canvas.findByText('Retired')).toBeVisible();

    await userEvent.type(canvas.getByRole('textbox', { name: 'Achievement key' }), 'fixture-steward');
    await userEvent.type(canvas.getByRole('textbox', { name: 'Title' }), 'Fixture steward');
    await userEvent.type(canvas.getByRole('textbox', { name: 'Description' }), 'Recognize an approved post.');
    const posts = canvas.getByRole('spinbutton', { name: 'Approved post' });
    await userEvent.clear(posts);
    await userEvent.type(posts, '1');
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Allow profile display' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Hide until earned' }));
    await expect(canvas.getByRole('checkbox', { name: 'Allow profile display' })).toBeDisabled();
    await expect(canvas.getByRole('checkbox', { name: 'Allow profile display' })).not.toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'Save draft' }));
    await expect(await canvas.findByRole('heading', { name: 'Fixture steward' })).toBeVisible();
  },
};

export const OperatorPhone: Story = {
  render: () => <OperatorFixture retryCorrection />,
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('textbox', { name: 'Account ID for preview or correction' }), sampleAccount);
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Achievement' }), 'first-approved-post');
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Reason shown to the recipient' }),
      'Reviewed the source.',
    );
    const record = canvas.getByRole('button', { name: 'Record correction' });
    await userEvent.click(record);
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Couldn’t record the correction.');
    await userEvent.click(record);
    await expect(await canvas.findByRole('status')).toHaveTextContent('Correction recorded.');
  },
};

function prepareAwardHistory() {
  const requests = prepareStoryServerRequests();
  const awards = prepareSameDayAwards();
  return () => {
    awards();
    requests();
  };
}

export const SameDayAwards: Story = {
  parameters: { admitted: ['achievements'] },
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/achievements" prepareFixture={prepareAwardHistory} />
  ),
};

export const MemberLarge: Story = {
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: /Community contributor 001 across/ })).toBeVisible();
    await expect(canvas.queryByText(m.rwearned_settings())).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.rwearned_earned() }));
    const search = canvas.getByRole('searchbox', { name: m.rwearned_search() });
    await userEvent.type(search, '009');
    const title = 'Community contributor 009 across several writing and catalogue projects';
    const row = canvas.getByRole('listitem', { name: title });
    const history = within(row).getByText(m.rwearned_history()).closest('summary')!;
    await userEvent.click(history);
    await expect(canvas.getByText('fixture-post-8')).toBeVisible();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await userEvent.click(within(row).getByRole('button', { name: m.rwearned_back() }));
    await expect(search).toHaveFocus();
    await userEvent.clear(search);
    await userEvent.type(search, 'fixture-post-8');
    await expect(canvas.getByText(m.rwearned_no_match())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rwearned_return({ title }) }));
    await expect(history).toHaveFocus();
    await expect(canvas.getByText('fixture-post-8')).toBeVisible();
  },
  render: () => <PageStory visitor="Signed In" path="/achievements" prepareFixture={prepareLargeAchievements} />,
};

export const OperatorLarge: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/platform/achievements" prepareFixture={prepareLargeAchievements} />
  ),
};

export const MemberPagination: Story = {
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed In" path="/achievements" prepareFixture={prepareLargeAchievements} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = /Community contributor 001/;
    await expect(await canvas.findByRole('heading', { name: first })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Next page' }));
    await expect(await canvas.findByRole('heading', { name: /Community contributor 026/ })).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: first })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Previous page' }));
    await expect(await canvas.findByRole('heading', { name: first })).toBeVisible();
  },
};
