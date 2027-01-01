import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Scenario } from './zone-management-fixtures';
import { starterChoices } from '../../../features/zones/manage/starters';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { configuredStaticZoneHomeFake } from '../../../kernel/fixtures/static-zones';
import { RoutedSettings } from '../settings/routed-settings';
import { ZoneOwnerStory } from './owner-visit';

function WorkspaceStory({ scenario = 'list' }: { scenario?: Scenario | 'loading' | 'signed-out' }) {
  const deleted = scenario === 'trash' || scenario === 'expired';
  return <ZoneOwnerStory path={`/my/zones?deleted=${deleted}`} scenario={scenario} />;
}

const meta = {
  title: 'Zones/Owner Workspace/Owner Workspace',
  id: 'pages-zones-owner-workspace',
  component: WorkspaceStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Compare private sites by their paths, duplicate a saved layout or recover a site from Trash. Retry a later page to open Tideglass Atlas in the routed editor and reader. All responses are local to the example.',
      },
    },
  },
} satisfies Meta<typeof WorkspaceStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const List: Story = { name: 'Choose between sites with the same name' };
export const KeyboardActions: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: m.zones_owner_active() });
    const row = within(within(list).getAllByRole('listitem')[0]!);
    const primary = row.getByRole('link', { name: /editions/ });
    expect(primary).toHaveAttribute('href', expect.stringContaining('/edit'));
    primary.focus();
    await userEvent.tab();
    expect(row.getByRole('link', { name: m.zones_owner_open() })).toHaveFocus();
    await userEvent.tab();
    expect(row.getByRole('button', { name: m.zones_duplicate_layout() })).toHaveFocus();
    await userEvent.tab();
    expect(row.getByRole('button', { name: m.zones_owner_trash_action() })).toHaveFocus();
    await expect(
      row.getByText(m.rw_curation_visible_pages({ count: new Intl.NumberFormat(getLocale()).format(2) })),
    ).toBeVisible();
  },
};

export const EditFromLaterPage: Story = {
  name: 'Retry a later page, edit a site and return',
  render: () => (
    <RoutedSettings
      path="/my/zones?deleted=false&cursor=atlas%2Bnext"
      fixture={{ id: configuredStaticZoneHomeFake.zone.id, ownerPageCursor: 'atlas+next' }}
    />
  ),
};

export const SparseWorkspace: Story = {
  name: 'Find the next visible site and retry its exact address',
  tags: ['!dev', 'interaction'],
  render: () => (
    <RoutedSettings
      path="/my/zones?deleted=false"
      fixture={{ id: configuredStaticZoneHomeFake.zone.id, ownerPageCursor: 'atlas+next' }}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.zones_owner_retry() }));
    await waitFor(() => expect(canvasElement.querySelector('a[href*="listCursor=atlas%2Bnext"]')).toBeVisible());
  },
};

export const DirectoryReturn: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const canvas = within(await within(canvasElement).findByRole('main'));
    const locale = getLocale();
    const directory = `/${locale}/my/zones`;
    await canvas.findByText(m.zones_owner_empty());
    const create = canvas.getByRole('link', { name: m.zones_owner_create() });
    await expect(create).toHaveAttribute('href', `${directory}/new`);
    await expect(create).not.toHaveAttribute('aria-current');
    create.focus();
    await userEvent.keyboard('{Enter}');

    await canvas.findByRole('heading', { name: m.zones_create_choose() });
    const back = canvas.getByRole('link', { name: m.zones_owner_title() });
    await expect(back).toHaveAttribute('href', directory);
    const book = starterChoices.find((choice) => choice.id === 'book')!;
    await userEvent.click(canvas.getByRole('button', { name: pickText(book.labels, locale).text }));
    const title = 'Night Train · Translations';
    await userEvent.type(canvas.getByRole('textbox', { name: m.zone_name_primary() }), title);
    back.focus();
    await userEvent.keyboard('{Enter}');
    const stay = await canvas.findByRole('button', { name: m.zone_editor_stay() });
    await waitFor(() => expect(stay).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(back).toHaveFocus());
    await expect(canvas.getByRole('textbox', { name: m.zone_name_primary() })).toHaveValue(title);
    await expect(canvas.getByText('/editions')).toBeVisible();

    await userEvent.click(back);
    await userEvent.click(await canvas.findByRole('button', { name: m.zone_editor_discard() }));
    await expect(await canvas.findByText(m.zones_owner_empty())).toBeVisible();
    const again = canvas.getByRole('link', { name: m.zones_owner_create() });
    await expect(again).toHaveAttribute('href', `${directory}/new`);
    await expect(canvas.queryByRole('heading', { name: m.zones_create_choose() })).toBeNull();

    await userEvent.click(again);
    const fresh = await canvas.findByRole('heading', { name: m.zones_create_choose() });
    await expect(fresh).toHaveTextContent(m.zones_create_choose());
    await expect(canvas.queryByRole('textbox', { name: m.zone_name_primary() })).toBeNull();
    await expect(canvas.queryByText('/editions')).toBeNull();
    await userEvent.click(canvas.getByRole('link', { name: m.zones_owner_title() }));
    await expect(await canvas.findByText(m.zones_owner_empty())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.zone_editor_stay() })).toBeNull();
  },
};

export const DuplicateLayout: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [duplicate] = await canvas.findAllByRole('button', { name: m.zones_duplicate_layout() });
    duplicate!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: m.zones_duplicate_layout() })).toHaveFocus();
    await expect(canvas.queryByRole('heading', { name: m.zones_create_choose() })).toBeNull();
    const field = canvas.getByRole('textbox', { name: m.zone_name_primary() });
    await expect(field).toHaveValue('');
    await userEvent.type(field, 'Night Train · Translation workshop');
    await userEvent.click(canvas.getByRole('button', { name: m.zones_create_submit() }));
    await expect(await canvas.findByRole('link', { name: m.zones_owner_configure() })).toHaveAttribute(
      'href',
      `/${getLocale()}/my/zones/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e88/edit`,
    );
  },
};
export const SessionEnded: Story = { name: 'Return to My Zones after sign-out', args: { scenario: 'signed-out' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const Trash: Story = {
  args: { scenario: 'trash' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: m.zones_owner_trash() });
    const row = within(within(list).getAllByRole('listitem')[0]!);
    expect(row.getByRole('heading', { level: 2 })).toBeVisible();
    expect(row.queryAllByRole('link')).toHaveLength(0);
    const restore = row.getByRole('button', { name: m.zones_owner_restore() });
    restore.focus();
    expect(restore).toHaveFocus();
    expect(restore).toBeEnabled();
  },
};

export const Loading: Story = { args: { scenario: 'loading' } };
export const Denied: Story = { args: { scenario: 'denied' } };
export const ActorDenied: Story = { args: { scenario: 'actor' } };
export const FeatureClosed: Story = { args: { scenario: 'closed' } };
export const Missing: Story = { args: { scenario: 'missing' } };
export const StaleCursor: Story = { args: { scenario: 'stale' } };
export const Unavailable: Story = {
  name: 'Service remains unavailable after retry',
  args: { scenario: 'unavailable' },
};
export const Expired: Story = { args: { scenario: 'expired' } };

async function deleteZone(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const trigger = (await canvas.findAllByRole('button', { name: m.zones_owner_trash_action() }))[0]!;
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  const dialog = await within(document.body).findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: m.zones_owner_trash_action() }));
  return canvas;
}
export const MoveToTrash: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await deleteZone(canvasElement);
    expect(await canvas.findByText(m.zones_owner_trashed())).toBeVisible();
  },
};
export const Restore: Story = {
  args: { scenario: 'trash' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.zones_owner_restore() }));
    expect(await canvas.findByText(m.zones_owner_restored())).toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await deleteZone(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.zones_owner_conflict());
    await waitFor(() => expect(canvas.getByRole('button', { name: m.zones_owner_trash_action() })).toBeEnabled());
    expect(canvas.queryByRole('button', { name: m.zones_owner_retry() })).toBeNull();
    expect(canvas.getByRole('link', { name: m.zones_owner_open() })).toBeVisible();
  },
};
export const WriteFenced: Story = { ...Conflict, args: { scenario: 'fenced' } };
export const UncertainRetry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await deleteZone(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.zones_owner_retry() }));
    expect(await canvas.findByText(m.zones_owner_trashed())).toBeVisible();
  },
};
