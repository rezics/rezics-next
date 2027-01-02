import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PlayTogether } from '../../../messaging/play-together';
import { playLabels } from '../../../messaging/play-labels';
import { PlayReview } from '../../../threads/play-review';
import { WrittenRating } from '../../../threads/own-rating-reviews';
import { DiscussionAttribution } from '../../../feeds/page';
import { STANDARD_QUESTION_ID } from '../../../threads/review-vote';

const meta = {
  title: 'Account/Messaging/Play together',
  id: 'account-player-community',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const id = '01940000-0000-7000-8000-000000000123';

export const PrivateInvitation: Story = {
  render: () => (
    <div className="p-5">
      <PlayTogether
        locale={getLocale()}
        conversationId={id}
        membershipId={id}
        notify={() => {}}
        request={async (input) => ({
          kind: 'ready',
          data:
            input.kind === 'inspect'
              ? {
                  state: 'open',
                  host: false,
                  invitationId: id,
                  build: '1.6.2',
                  game: 'Harbour line',
                  mods: ['North Docks 2', 'Snowpack 3'],
                  slots: 2,
                  remainingMs: 295000,
                }
              : input.kind === 'join'
                ? { state: 'joined', server: 'harbour.invalid:1234' }
                : { state: 'ended' },
        })}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const labels = playLabels(getLocale());
    await userEvent.click(await within(canvasElement).findByRole('button', { name: labels.title }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.type(await dialog.findByLabelText(m.game_reader_external_version()), '1.6.2');
    await userEvent.type(dialog.getByLabelText(labels.mods), 'North Docks 2, Valley');
    await expect(dialog.getByRole('button', { name: labels.join })).toBeDisabled();
    await expect(dialog.queryByText('harbour.invalid:1234')).toBeNull();
  },
};

const invitationCalls: string[] = [];
export const InterruptedInvitation: Story = {
  beforeEach() {
    invitationCalls.length = 0;
  },
  render: () => (
    <main className="p-5">
      <PlayTogether
        locale={getLocale()}
        conversationId={id}
        membershipId={id}
        notify={() => {}}
        request={async (input) => {
          invitationCalls.push(input.kind);
          if (input.kind === 'join') return { kind: 'unavailable' };
          return {
            kind: 'ready',
            data: {
              state: 'open',
              host: false,
              invitationId: id,
              build: '1.6.2',
              game: 'Harbour line',
              mods: [],
              slots: 2,
              remainingMs: 295000,
            },
          };
        }}
      />
    </main>
  ),
  play: async ({ canvasElement }) => {
    const labels = playLabels(getLocale());
    const open = await within(canvasElement).findByRole('button', { name: labels.title });
    await userEvent.click(open);
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const build = await dialog.findByLabelText(m.game_reader_external_version());
    await userEvent.type(build, '1.6.2');
    const join = dialog.getByRole('button', { name: labels.join });
    await userEvent.click(join);
    await waitFor(() => expect(invitationCalls).toEqual(['inspect', 'join', 'inspect']));
    await expect(await dialog.findByText(labels.checked)).toBeVisible();
    await expect(join).toBeEnabled();
    await expect(build).toHaveValue('1.6.2');
    await expect(dialog.queryByLabelText(labels.server)).toBeNull();
  },
};

function Review() {
  const [query, apply] = useState('played=2026-12-02.. · linux · * · 1.6.2');
  const [draft, setDraft] = useState('');
  const locale = getLocale();
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5">
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Harbour line · 1.6.2</h2>
        <DiscussionAttribution
          source={{
            kind: 'subject',
            id,
            title: 'Harbour line',
            href: '/',
            publication: {
              author: 'Jun Park',
              place: 'Harbour line',
              realmId: id,
              approved: { choice: id, field: 'Patch notes' },
            },
          }}
        />
        <PlayReview key={query} locale={locale} mode="search" query={query} apply={apply} />
      </section>
      <section className="space-y-2 border-t pt-4">
        <h2 className="text-lg font-semibold">No more frame drops at North Docks</h2>
        <WrittenRating
          locale={locale}
          review={{
            id,
            placeId: id,
            title: 'North Docks',
            citations: [
              { questionId: STANDARD_QUESTION_ID, revision: 1, units: 16, currentLabel: null },
              { questionId: id, revision: 2, units: 7, currentLabel: 'Frame pacing' },
            ],
          }}
        />
        <PlayReview
          locale={locale}
          mode="insert"
          append={(blocks) => {
            setDraft(blocks[0]?.content?.[0]?.text ?? '');
            return true;
          }}
        />
        <p>{draft}</p>
      </section>
    </main>
  );
}
export const PlayerReports: Story = { render: () => <Review /> };
