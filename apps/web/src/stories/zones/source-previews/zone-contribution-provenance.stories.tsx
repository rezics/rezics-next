import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import {
  ContributionProvenance,
  type RealmExplanationOwnerView,
} from '../../../features/zones/contribution-preview/provenance';
import { zoneRouteHref } from '../../../zones/destinations';
import { SecondaryNavigation } from '../../../shell/secondary-navigation';

const locale = 'en';
const zoneId = '01940000-0000-7000-8000-000000000010';
const realmId = '01940000-0000-7000-8000-000000000020';
const subjectId = '01940000-0000-7000-8000-000000000030';
const ownerView: RealmExplanationOwnerView = {
  realmId,
  subjectId,
  manage: 'admitted',
  visibility: 'protected',
  discussion: {
    state: 'ready',
    context: {
      subjectId,
      subjectLabel: null,
      place: { kind: 'realm', id: realmId, title: 'Reading club', visibility: 'protected' },
    },
    request: {
      kind: 'subjectThreads',
      id: subjectId,
      place: realmId,
      threadKind: 'discussion',
      limit: 5,
    },
    entry: { state: 'current', action: 'allowed', policy: { title: 'Member discussion', revision: '1' } },
  },
  note: {
    realmId,
    subjectId,
    postId: '01940000-0000-7000-8000-000000000050',
    revisionId: '01940000-0000-7000-8000-000000000060',
    text: 'Start the meeting with the annotated edition and keep the final chapter for next week.',
  },
};

function Preview({ owner }: { owner?: RealmExplanationOwnerView }) {
  const [corrected, setCorrected] = useState(false);
  const returnTo = zoneRouteHref(locale, zoneId, 'guide/meeting');
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4">
      <SecondaryNavigation
        menu={{
          label: 'Reading guide navigation',
          home: { label: 'Reading guide', href: zoneRouteHref(locale, zoneId, 'guide') },
          destinations: [{ label: 'Meeting', href: returnTo, current: true }],
        }}
        trail={[]}
      >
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
      </SecondaryNavigation>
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
    const navigation = within(await canvas.findByRole('navigation', { name: 'Reading guide navigation' }));
    const trigger = navigation.queryByRole('button', { name: 'Reading guide navigation' });
    if (trigger) await userEvent.click(trigger);
    const order = await within(canvasElement.ownerDocument.body).findByRole('link', { name: 'Meeting' });
    await expect(order).toHaveAttribute('aria-current', 'page');
    const destination = order.getAttribute('href');
    if (trigger) await userEvent.keyboard('{Escape}');
    const explanation = within(canvas.getByRole('region', { name: 'Realm explanation' }));
    await expect(explanation.getByRole('link', { name: 'Open Realm discussion composer' })).toHaveAttribute(
      'href',
      `/${locale}/subjects/${subjectId}/publish/${realmId}/discussion`,
    );
    const note = explanation.getByText(ownerView.note!.text);
    const revision = explanation.getByRole('link', { name: 'Open explanation revision' });
    const revisionHref = revision.getAttribute('href');
    await expect(revisionHref).toBeTruthy();
    await userEvent.click(canvas.getByRole('button', { name: 'Show corrected public title' }));
    await expect(canvas.getByRole('link', { name: 'The Lantern Atlas' })).toBeVisible();
    if (trigger) await userEvent.click(trigger);
    const current = await within(canvasElement.ownerDocument.body).findByRole('link', { name: 'Meeting' });
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect(current).toHaveAttribute('href', destination);
    await expect(note).toBeVisible();
    await expect(revision.getAttribute('href')).toBe(revisionHref);
  },
};
