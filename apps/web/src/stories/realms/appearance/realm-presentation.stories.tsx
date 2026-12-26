import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { RealmAppearanceSettings } from '../../../community/realm-presentation-settings';
import type { RealmAppearanceAdapter, RealmAppearanceCommand } from '../../../community/realm-presentation';
import {
  available,
  configured,
  fixtureAdapter,
  imageLink,
  managerFixture,
  rulesLink,
  revisionId,
  readFixtureAppearance,
} from './presentation/fixtures';
import { PatternStory } from '../../page';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Realms/Appearance/Appearance Settings',
  id: 'patterns-community-realm-appearance-settings',
  component: RealmAppearanceSettings,
  tags: ['autodocs', 'api-owner'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The actual reusable management Pattern with explicit native DTO fixtures and the mounted source adapter. Review these IDs with the existing phone390/desktop1280, locale and theme globals. These examples do not establish native privacy, lifecycle, image availability or visual acceptance.',
      },
    },
  },
} satisfies Meta<typeof RealmAppearanceSettings>;
export default meta;
type Story = StoryObj<typeof meta>;
const render: NonNullable<Story['render']> = (args) => (
  <PatternStory visitor="Signed In" path={`/realms/${configured.realmId}`}>
    <div className="mx-auto max-w-5xl p-4 sm:p-8">
      <RealmAppearanceSettings {...args} />
    </div>
  </PatternStory>
);
const empty = {
  realmId: configured.realmId,
  initial: { kind: 'ready' as const, snapshot: configured },
  adapter: fixtureAdapter(),
};
export const Manage: Story = {
  args: {
    realmId: available.realmId,
    initial: { kind: 'ready', snapshot: available },
    adapter: fixtureAdapter(available),
  },
  loaders: [async () => ({ adapter: managerFixture() })],
  render: (args, context) => render({ ...args, adapter: context.loaded.adapter }, context),
};
export const Available: Story = {
  name: 'Choose a published revision',
  args: empty,
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_select_rules() }));
    await userEvent.type(view.getByRole('textbox', { name: m.realm_appearance_rules_link() }), rulesLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await view.findByText('A thoughtful reading room');
    const read = view.getByRole('link', { name: m.realm_appearance_open_revision() });
    await expect(read).toHaveAttribute('href', expect.stringContaining(rulesLink));
    const reference = view.getByText(m.rwrealmrevision_address(), { selector: 'summary' });
    await userEvent.click(reference);
    await expect(reference.closest('details')).toHaveAttribute('open');
    const address = view.getByRole('textbox', { name: m.rwrealmrevision_address() });
    await expect(address).toHaveValue(read.getAttribute('href'));
    await expect(address).toHaveAttribute('readonly');
    await userEvent.tab();
    await expect(address).toHaveFocus();
    await userEvent.tab({ shift: true });
    await userEvent.click(reference);
    await expect(reference.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_use_selection() }));
  },
};
export const Readonly: Story = {
  args: { ...Manage.args, initial: { kind: 'ready', snapshot: { ...available, canManage: false } } },
  render,
};
export const Cleared: Story = { args: empty, render };
export const Unavailable: Story = { args: { ...empty, initial: { kind: 'unavailable' } }, render };
export const OptionalUnavailable: Story = {
  args: {
    ...empty,
    initial: {
      kind: 'ready',
      snapshot: {
        ...configured,
        avatar: { state: 'unavailable', value: null },
        banner: { state: 'unavailable', value: null },
        rules: { state: 'unavailable', value: null },
      },
    },
  },
  render,
};
export const Uploading: Story = {
  args: { ...empty, adapter: { ...fixtureAdapter(), upload: () => new Promise(() => {}) } },
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.upload(
      view.getByLabelText(`${m.realm_appearance_icon()}: ${m.realm_appearance_upload()}`),
      new File(['image'], 'icon.png', { type: 'image/png' }),
    );
    await view.findByText(m.realm_appearance_uploading());
    await expect(view.getByRole('button', { name: m.realm_appearance_save() })).toBeDisabled();
  },
};
export const Conflict: Story = {
  args: { ...Manage.args, adapter: { ...fixtureAdapter(available), change: async () => ({ kind: 'conflict' }) } },
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const banner = within(view.getByRole('group', { name: m.realm_appearance_banner() }));
    await userEvent.click(banner.getByRole('button', { name: m.realm_appearance_clear() }));
    const confirm = within(view.getByRole('group', { name: m.realm_appearance_clear_confirm() }));
    await userEvent.click(confirm.getByRole('button', { name: m.realm_appearance_clear() }));
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_save() }));
    await view.findByText(m.realm_appearance_conflict());
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_refresh() }));
    await view.findByRole('button', { name: m.realm_appearance_review() });
  },
};
function RetryExample() {
  let first: RealmAppearanceCommand | null = null;
  const adapter: RealmAppearanceAdapter = {
    ...fixtureAdapter(),
    change: async (command: RealmAppearanceCommand) => {
      if (!first) {
        first = structuredClone(command);
        return { kind: 'unavailable' };
      }
      await expect(command).toEqual(first);
      return fixtureAdapter().change(command);
    },
  };
  return (
    <PatternStory visitor="Signed In" path={`/realms/${configured.realmId}`}>
      <div className="mx-auto max-w-5xl p-4 sm:p-8">
        <RealmAppearanceSettings
          realmId={configured.realmId}
          initial={{ kind: 'ready', snapshot: configured }}
          adapter={adapter}
        />
      </div>
    </PatternStory>
  );
}
export const UncertainRetry: Story = {
  args: empty,
  render: () => <RetryExample />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_select_rules() }));
    await userEvent.type(view.getByRole('textbox', { name: m.realm_appearance_rules_link() }), rulesLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await userEvent.click(await view.findByRole('button', { name: m.realm_appearance_use_selection() }));
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_save() }));
    await view.findByText(m.realm_appearance_uncertain());
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_retry() }));
    await view.findByText(m.realm_appearance_saved());
    await expect(view.getByText('A thoughtful reading room')).toBeVisible();
  },
};
export const SelectionCancelled: Story = {
  args: empty,
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const icon = within(view.getByRole('group', { name: m.realm_appearance_icon() }));
    const choose = icon.getByRole('button', { name: m.realm_appearance_from_link() });
    await userEvent.click(choose);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_appearance_image_link() }), imageLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await view.findByRole('button', { name: m.realm_appearance_use_selection() });
    await userEvent.click(view.getByRole('button', { name: m.editor_cancel() }));
    await expect(choose).toHaveFocus();
    await expect(view.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
  },
};

export const SelectionReopened: Story = {
  args: empty,
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const open = view.getByRole('button', { name: m.realm_appearance_select_rules() });
    await userEvent.click(open);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_appearance_rules_link() }), rulesLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await view.findByText('A thoughtful reading room');
    await userEvent.click(view.getByRole('button', { name: m.editor_cancel() }));
    await userEvent.click(open);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_appearance_rules_link() }), rulesLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await view.findByText('A thoughtful reading room');
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_use_selection() }));
    await expect(view.getByRole('button', { name: m.realm_appearance_save() })).toBeEnabled();
  },
};

export const NativeSource: Story = {
  args: Manage.args,
  loaders: [async () => ({ initial: await readFixtureAppearance() })],
  render: (args, context) => render({ ...args, initial: context.loaded.initial }, context),
};
export const ProcessedImage: Story = {
  args: { ...empty, adapter: fixtureAdapter(configured, true) },
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const icon = within(view.getByRole('group', { name: m.realm_appearance_icon() }));
    const choose = icon.getByRole('button', { name: m.realm_appearance_from_link() });
    await userEvent.click(choose);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_appearance_image_link() }), imageLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await view.findByText(m.realm_appearance_reference_pending());
    await expect(view.getByRole('link', { name: m.realm_appearance_source_link() })).toHaveAttribute('href', imageLink);
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_use_selection() }));
    await view.findByText(m.realm_appearance_reference_pending());
    await expect(view.getByRole('button', { name: m.realm_appearance_save() })).toBeEnabled();
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_save() }));
    await view.findByText(m.realm_appearance_saved());
  },
};

/** The attached and selected posts have the same title. Only the exact revision changed. */
export const SameTitleRevision: Story = {
  args: {
    ...Manage.args,
    adapter: { ...fixtureAdapter(available), prepareRules: async () => ({ kind: 'denied' }) },
  },
  render,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const revision = '01a1a000-0000-7000-8000-000000000080';
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_select_rules() }));
    await userEvent.type(
      view.getByRole('textbox', { name: m.realm_appearance_rules_link() }),
      rulesLink.replace(revisionId, revision),
    );
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_preview() }));
    await userEvent.click(await view.findByRole('button', { name: m.realm_appearance_use_selection() }));
    const previous = await view.findByRole('region', { name: m.realm_rules_authoring_attached() });
    await expect(previous).toHaveTextContent(shortenIdentifier(revisionId, [revision]));
    await expect(view.getByRole('link', { name: m.realm_appearance_open_revision() })).toHaveAttribute(
      'href',
      expect.stringContaining(revision),
    );
    await expect(view.getByText(m.realm_rules_authoring_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-supporting-reading] summary')).toBeNull();
  },
};
