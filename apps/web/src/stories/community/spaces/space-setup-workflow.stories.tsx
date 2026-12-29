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
  discoverability: 'listed',
  joinPolicy: 'open',
  publicDescription: '',
  governanceReadOnly: false,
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
        return {
          kind: 'realm',
          realm: { ...recorded, address: null, title, summary, visibility, contextId: contextId ?? null },
        } as const;
      },
    };
    return render({ initial: emptySetup, transport });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole('textbox', { name: m.realm_setup_title() }), 'Reading Circle');
    await userEvent.click(canvas.getByText(m.setup_context_optional()));
    const search = await canvas.findByRole('searchbox', { name: m.realm_setup_context_label() });
    await userEvent.type(search, 'Reading');
    await userEvent.click(await canvas.findByRole('button', { name: /Reading/u }));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_setup_create_realm() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_setup_retry() }));
    await expect(await canvas.findByRole('link', { name: 'Reading Circle' })).toBeVisible();
  },
};

export const ConfigureLater: Story = {
  ...ConfiguredRealm,
  tags: ['interaction'],
  render: () => {
    const initial = { ...configured, realm: { ...recorded, contextId: null } };
    return render({
      initial,
      transport: {
        ...initialTransport,
        async command(command) {
          if (command.step !== 'settings' || command.contextId !== recorded.contextId || command.head !== recorded.head)
            return { kind: 'failure', reason: 'invalid', status: 400 };
          return { kind: 'realm', realm: { ...recorded, head: crypto.randomUUID() } };
        },
      },
    });
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const save = await view.findByRole('button', { name: m.realm_setup_save_settings() });
    const toggle = view.getByText(m.setup_context_optional());
    await userEvent.click(toggle);
    const reference = await view.findByRole('textbox', { name: m.realm_setup_reference() });
    await userEvent.type(reference, 'bad');
    await expect(save).toBeDisabled();
    await userEvent.clear(reference);
    await userEvent.click(toggle);
    await expect(save).toBeDisabled();
    await expect(view.getByText(m.setup_context_incomplete())).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.setup_context_discard() }));
    await expect(view.queryByText(m.setup_context_incomplete())).toBeNull();
    await expect(save).toBeDisabled();
    await userEvent.click(toggle);
    await userEvent.type(await view.findByRole('textbox', { name: m.realm_setup_reference() }), recorded.contextId);
    await userEvent.click(view.getByRole('button', { name: m.realm_setup_resolve() }));
    await view.findByText('Reading');
    await userEvent.click(save);
    await expect(await view.findByText(m.setup_context_configured())).toBeVisible();
    await expect(await view.findByText(m.realm_setup_saved_hint())).toBeVisible();
  },
};

// Another manager changes the description, name and privacy while the editor is open.
const protectedRealm = {
  ...recorded,
  title: 'Private reading circle',
  summary: 'Members only',
  visibility: 'protected',
  discoverability: 'hidden',
  joinPolicy: 'invite_only',
  head: '01a1a000-0000-7000-8000-000000000020',
} as const;

export const UnreadableSavedContext: Story = {
  ...ConfiguredRealm,
  tags: ['interaction'],
  render: () => {
    let reads = 0;
    return render({
      initial: configured,
      transport: {
        ...initialTransport,
        contexts: {
          async resolve() {
            reads++;
            return null;
          },
          async search() {
            throw new Error('Unexpected directory read');
          },
        },
        async command(command) {
          if (
            command.step !== 'settings' ||
            'contextId' in command ||
            'visibility' in command ||
            'summary' in command ||
            !command.title ||
            command.title === recorded.title ||
            reads < 1
          )
            return { kind: 'failure', reason: 'invalid', status: 400 };
          if (command.head === recorded.head) return { kind: 'failure', reason: 'conflict', status: 412 };
          if (command.head !== protectedRealm.head || reads !== 2)
            return { kind: 'failure', reason: 'invalid', status: 400 };
          return { kind: 'realm', realm: { ...protectedRealm, head: crypto.randomUUID(), title: command.title } };
        },
        async read() {
          return { ...configured, realm: protectedRealm };
        },
      },
    });
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.type(await view.findByRole('textbox', { name: m.realm_setup_title() }), ' club');
    await userEvent.click(view.getByText(m.setup_context_configured()));
    await view.findByText(m.setup_context_denied());
    const save = view.getByRole('button', { name: m.realm_setup_save_settings() });
    await expect(save).toBeEnabled();
    await userEvent.click(save);
    await userEvent.click(await view.findByRole('button', { name: m.realm_setup_refresh() }));
    await expect(view.getByRole('textbox', { name: m.realm_setup_title() })).toHaveValue(recorded.title + ' club');
    await expect(view.getByRole('textbox', { name: m.realm_setup_summary() })).toHaveValue(protectedRealm.summary);
    await expect(view.getByRole('combobox', { name: m.realm_policy_mode() })).toHaveTextContent(
      m.realm_policy_preset_hidden(),
    );
    await view.findByText(m.setup_context_denied());
    await userEvent.click(save);
    await expect(await view.findByText(m.realm_setup_saved_hint())).toBeVisible();
    await expect(view.getByText(m.setup_context_configured())).toBeVisible();
  },
};

const globalContext = '00000000-0000-8000-8000-000000000000';

export const CatalogueConflict: Story = {
  ...ConfiguredRealm,
  tags: ['interaction'],
  render: () => {
    const initial = { ...configured, realm: { ...recorded, contextId: null } };
    const latest = { ...protectedRealm, contextId: null };
    let firstKey: string | undefined;
    let retry: SetupCommand | undefined;
    return render({
      initial,
      transport: {
        ...initialTransport,
        contexts: {
          async search() {
            return { contexts: [], next: null };
          },
          async resolve(id) {
            return id === globalContext ? { id, label: 'Global' } : null;
          },
        },
        async read() {
          return { ...configured, realm: latest };
        },
        async command(command) {
          if (
            command.step !== 'settings' ||
            command.contextId !== globalContext ||
            'title' in command ||
            'summary' in command ||
            'visibility' in command
          )
            return { kind: 'failure', reason: 'invalid', status: 400 };
          if (command.head === recorded.head) {
            firstKey = command.key;
            return { kind: 'failure', reason: 'conflict', status: 412 };
          }
          if (command.head !== latest.head || command.key === firstKey)
            return { kind: 'failure', reason: 'invalid', status: 400 };
          if (!retry) {
            retry = command;
            return { kind: 'failure', reason: 'unavailable', status: 503 };
          }
          if (command !== retry || !Object.isFrozen(command))
            return { kind: 'failure', reason: 'invalid', status: 400 };
          return { kind: 'realm', realm: { ...latest, contextId: globalContext, head: crypto.randomUUID() } };
        },
      },
    });
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.setup_context_optional()));
    await userEvent.type(await view.findByRole('textbox', { name: m.realm_setup_reference() }), globalContext);
    await userEvent.click(view.getByRole('button', { name: m.realm_setup_resolve() }));
    await view.findByText('Global');
    const save = view.getByRole('button', { name: m.realm_setup_save_settings() });
    await userEvent.click(save);
    await userEvent.click(await view.findByRole('button', { name: m.realm_setup_refresh() }));
    await expect(view.getByRole('textbox', { name: m.realm_setup_title() })).toHaveValue(protectedRealm.title);
    await expect(view.getByRole('textbox', { name: m.realm_setup_summary() })).toHaveValue(protectedRealm.summary);
    await expect(view.getByRole('combobox', { name: m.realm_policy_mode() })).toHaveTextContent(
      m.realm_policy_preset_hidden(),
    );
    await expect(view.getByText('Global')).toBeVisible();
    await userEvent.click(save);
    await userEvent.click(await view.findByRole('button', { name: m.realm_setup_retry() }));
    await expect(await view.findByText(m.realm_setup_saved_hint())).toBeVisible();
    await expect(view.getByRole('combobox', { name: m.realm_policy_mode() })).toHaveTextContent(
      m.realm_policy_preset_hidden(),
    );
  },
};
