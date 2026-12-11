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
import { prepareLargeAchievements } from '../../src/kernel/fake/achievement-pages';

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

function MemberFixture({ empty = false }: { empty?: boolean }) {
  const [rows, setRows] = useState(empty ? [] : memberRows);
  return (
    <Fixture>
      <AchievementsPage
        rows={rows}
        onSetVisibility={async (visibility) => {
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
    await userEvent.click(canvas.getByText('Display settings'));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Show on my profile' }));
    await userEvent.click(canvas.getByRole('button', { name: m.rw_personal_undo() }));
    await expect(canvas.getByRole('checkbox', { name: 'Show on my profile' })).not.toBeChecked();
    await userEvent.click(canvas.getAllByText('Evidence and history')[0]!);
    await expect(canvas.getByText('example-post-1')).toBeVisible();
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Show on my profile' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Show in my inbox' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save display settings' }));
    await expect(await canvas.findByRole('status')).toHaveTextContent('Display settings saved.');
    await userEvent.click(canvas.getAllByText('Evidence and history')[1]!);
    await expect(
      canvas.getByText('The catalogue correction was reassigned to its original contributor.'),
    ).toBeVisible();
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

export const MemberLarge: Story = {
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: /Community contributor 001 across/ })).toBeVisible();
    await expect(canvas.queryByText('Display settings')).toBeNull();
    await userEvent.click(canvas.getAllByText('Evidence and history')[0]!);
    await expect(canvas.getByText('fixture-post-8')).toBeVisible();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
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
