import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { RealmSetupForm, emptySetup, type SetupTransport } from '../../../community/realm-setup-form';
import { type SetupCommand, type SetupSnapshot } from '../../../community/realm-setup';
import realmRecording from '../../../kernel/recorded/realm.json';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const render = (args: Parameters<typeof RealmSetupForm>[0]) => (
  <PatternStory visitor="Signed In" path="/realms/new">
    <div className="mx-auto max-w-5xl p-4 sm:p-8">
      <RealmSetupForm {...args} />
    </div>
  </PatternStory>
);

const meta = {
  title: 'Community/Realms/Realm Setup Workflow',
  id: 'patterns-community-space-setup',
  component: RealmSetupForm,
  parameters: { layout: 'fullscreen' },
  render,
} satisfies Meta<typeof RealmSetupForm>;
export default meta;
type Story = StoryObj<typeof meta>;

const recorded = {
  id: realmRecording.realm.realmId,
  head: realmRecording.realm.headRevisionId,
  title: realmRecording.realm.title,
  summary: realmRecording.realm.summary,
  visibility: 'public',
  contextId: realmRecording.realm.contextId,
  address: realmRecording.realm.address,
} as const;
const configured: SetupSnapshot = {
  kind: 'ready',
  realm: recorded,
  permitted: { address: true, settings: true },
};
const initialTransport: SetupTransport = {
  async command() {
    return { kind: 'failure', status: 503, reason: 'unavailable' };
  },
  async read() {
    return emptySetup;
  },
  async choice(_kind, id) {
    return id === recorded.contextId ? { id, label: 'Reading' } : { kind: 'failure', status: 404, reason: 'denied' };
  },
  contexts: {
    async search() {
      return { contexts: [{ id: recorded.contextId, label: 'Reading' }], next: null };
    },
    async resolve(id) {
      return id === recorded.contextId ? { id, label: 'Reading' } : null;
    },
  },
};

export const Rest: Story = { args: { initial: emptySetup, transport: initialTransport } };
export const ConfiguredRealm: Story = {
  args: {
    initial: configured,
    transport: {
      ...initialTransport,
      async read() {
        return configured;
      },
    },
  },
};
export const RetryPreservesWork: Story = {
  ...Rest,
  tags: ['interaction'],
  render: () => {
    let previous: SetupCommand | undefined;
    const transport = {
      ...initialTransport,
      async command(command: SetupCommand) {
        if (!previous) {
          previous = command;
          return { kind: 'failure', status: 503, reason: 'unavailable' } as const;
        }
        await expect(command).toEqual(previous);
        if (command.step !== 'realm') return { kind: 'failure', status: 400, reason: 'invalid' } as const;
        const { title, summary, visibility, contextId } = command;
        return { kind: 'realm', realm: { ...recorded, address: null, title, summary, visibility, contextId } } as const;
      },
    };
    return render({ initial: emptySetup, transport });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole('textbox', { name: m.realm_setup_title() }), 'Reading Circle');
    const search = canvas.getByRole('searchbox', { name: m.realm_setup_context_label() });
    await userEvent.type(search, 'Reading');
    await userEvent.click(await canvas.findByRole('button', { name: /Reading/u }));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_setup_create_realm() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_setup_retry() }));
    await expect(await canvas.findByRole('link', { name: m.realm_setup_home() })).toBeVisible();
  },
};
