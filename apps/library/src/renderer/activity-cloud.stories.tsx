import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { ActivityChoice, ActivityItem, ActivityReview } from '../shared/activity-cloud';
import { CloudWorkspace } from './cloud-workspace';
import { withDesktop } from './stories/desktop';
import { nightTrain } from './stories/library';

const accountId = '018943aa-abcd-4abc-9abc-0123456789ab';
const sessionId = '018943aa-abcd-4abc-9abc-0123456789ac';
const progress: ActivityReview = {
  kind: 'progress',
  review: 'fixture',
  more: false,
  sessions: [
    {
      id: sessionId,
      state: 'active',
      startedAt: '2026-10-01T00:00:00Z',
      mode: 'scalar_amount',
      unit: 'minute',
      measures: [
        { unit: 'minute', amount: '120', total: null },
        { unit: 'percent', amount: '35', total: null },
      ],
      versionSubjectId: null,
      revision: 3,
    },
  ],
};

function ConnectedLibrary() {
  return (
    <main className="content">
      <CloudWorkspace
        api={window.library}
        accountId={accountId}
        instances={[nightTrain]}
        initialId={nightTrain.id}
        reviewAgent
        openGame={() => {}}
        refresh={() => {}}
      />
    </main>
  );
}

const meta = {
  title: 'Library/Game activity',
  component: ConnectedLibrary,
  beforeEach: withDesktop('single', () => {
    let items: ActivityItem[] = [];
    return {
      async runCloudCommand(_account, command, args) {
        switch (command) {
          case 'readAgentReview':
            return { history: [] };
          case 'pendingActivity':
            return items;
          case 'reviewActivity':
            if (args[3] === 'progress') return progress;
            break;
          case 'queueActivity': {
            const choice = args[2] as ActivityChoice;
            if (choice.kind !== 'record' && choice.kind !== 'start') break;
            items = [
              {
                key: 'fixture',
                instanceId: nightTrain.id,
                subjectId: nightTrain.subjectId!,
                reference: choice.kind === 'record' ? choice.sessionId : 'fixture',
                summary:
                  choice.kind === 'record'
                    ? 'Record ' + choice.amount + (choice.unit === 'percent' ? '%' : ' min')
                    : 'Start progress session · ' +
                      choice.units.map((unit) => (unit === 'minute' ? 'minutes' : 'percent')).join(' and '),
                status: 'queued',
              },
            ];
            return items;
          }
          case 'resolveActivity':
            if (args[2] !== 'discard') break;
            items = [];
            return items;
        }
        throw new Error('This example covers progress review and local queueing.');
      },
    };
  }),
} satisfies Meta<typeof ConnectedLibrary>;
export default meta;
type Story = StoryObj<typeof meta>;

export const IndependentMeasures: Story = {
  name: 'Minutes and percent on one playthrough',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Activity' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Progress' }));
    await canvas.findByText('120 min · 35%');
    const session = within(canvas.getByRole('radiogroup', { name: /Update session/ }));
    await userEvent.click(session.getByRole('radio', { name: 'Percent' }));
    const input = canvas.getByRole('spinbutton', { name: /New percent/ });
    await userEvent.type(input, '36.25');
    await userEvent.click(canvas.getByRole('button', { name: 'Queue percent' }));
    await canvas.findByText('Record 36.25%');
    await userEvent.click(canvas.getByRole('button', { name: 'Discard' }));
    await expect(await canvas.findByText('120 min · 35%')).toBeVisible();
    await expect(await canvas.findByRole('spinbutton', { name: /New minute/ })).toHaveValue(null);
  },
};
