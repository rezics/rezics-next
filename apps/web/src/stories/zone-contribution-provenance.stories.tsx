import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import {
  ContributionProvenance,
  type RealmExplanationOwnerView,
} from '../features/zones/contribution-preview/provenance';
import { zoneRouteHref } from '../zones/destinations';
import { ZoneRouteNavigation } from '../zones/navigation';

const locale = 'en';
const zone = {
  id: '01940000-0000-7000-8000-000000000010',
  navigation: [{ route: 'guide' }, { route: 'guide/meeting' }],
};
const realmId = '01940000-0000-7000-8000-000000000020';
const subjectId = '01940000-0000-7000-8000-000000000030';
const board = {
  id: '01940000-0000-7000-8000-000000000040',
  purpose: 'discussion',
  visibility: 'protected',
} as const;
const ownerView: RealmExplanationOwnerView = {
  realmId,
  subjectId,
  manage: 'admitted',
  board,
  discussion: {
    state: 'ready',
    context: { subjectId, subjectLabel: null, place: { kind: 'realm', id: realmId, title: 'Reading club' } },
    request: {
      kind: 'subjectThreads',
      id: subjectId,
      place: realmId,
      board: board.id,
      threadKind: 'discussion',
      limit: 5,
    },
    entry: { state: 'current', action: 'allowed', board: { id: board.id, title: 'Member discussion' } },
  },
  note: {
    realmId,
    boardId: board.id,
    subjectId,
    postId: '01940000-0000-7000-8000-000000000050',
    revisionId: '01940000-0000-7000-8000-000000000060',
    text: 'Start the meeting with the annotated edition and keep the final chapter for next week.',
  },
};

function Preview({ owner }: { owner?: RealmExplanationOwnerView }) {
  const [corrected, setCorrected] = useState(false);
  const returnTo = zoneRouteHref(locale, zone.id, 'guide/meeting');
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4">
      <ZoneRouteNavigation
        zone={zone}
        locale={locale}
        current="guide/meeting"
        name="Reading guide"
        label={(route) => (route === 'meeting' ? 'Meeting' : 'Guide')}
      />
      <button
        type="button"
        className="rounded-md border px-3 py-2 text-sm"
        onClick={() => setCorrected((shown) => !shown)}
      >
        {corrected ? 'Show previous public title' : 'Show corrected public title'}
      </button>
      <ContributionProvenance
        correction={{
          subjectId,
          title: corrected ? 'The Lantern Atlas' : 'Lantern Atlas',
          source: 'Title recorded from the publisher’s catalogue.',
        }}
        {...(owner ? { owner } : {})}
        locale={locale}
        returnTo={returnTo}
      />
    </div>
  );
}

const meta = { title: 'Zones/Source Previews/Contribution provenance', component: Preview } satisfies Meta<
  typeof Preview
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Visitor: Story = {
  render: () => <Preview />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show corrected public title' }));
    await expect(canvas.getByRole('link', { name: 'The Lantern Atlas' })).toBeVisible();
    await expect(canvas.queryByRole('region', { name: 'Realm explanation' })).not.toBeInTheDocument();
  },
};

export const RealmOwner: Story = {
  render: () => <Preview owner={ownerView} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const order = canvas.getByRole('link', { name: 'Meeting' });
    const explanation = within(canvas.getByRole('region', { name: 'Realm explanation' }));
    const note = explanation.getByText(ownerView.note!.text);
    const revision = explanation.getByRole('link', { name: 'Open explanation revision' });
    const revisionHref = revision.getAttribute('href');
    await expect(revisionHref).toBeTruthy();
    await userEvent.click(canvas.getByRole('button', { name: 'Show corrected public title' }));
    await expect(canvas.getByRole('link', { name: 'The Lantern Atlas' })).toBeVisible();
    await expect(order).toHaveAttribute('aria-current', 'page');
    await expect(note).toBeVisible();
    await expect(revision.getAttribute('href')).toBe(revisionHref);
  },
};
