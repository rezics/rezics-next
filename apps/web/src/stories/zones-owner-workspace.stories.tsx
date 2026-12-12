import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ZonesOwnerWorkspace } from '../features/zones/manage/workspace';
import { fixtureZone, zonesFixture, type Scenario } from '../features/zones/manage/fixtures';
import type { ListOutcome } from '../features/zones/manage/model';
import { zonesNavigation } from '../features/zones/manage/navigation';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AppShell } from '../shell/shell';
import { PatternStory } from './page';

function WorkspaceStory({ scenario = 'list' }: { scenario?: Scenario | 'loading' }) {
  const locale = getLocale();
  const fixture = useMemo(() => zonesFixture(scenario === 'loading' ? 'list' : scenario), [scenario]);
  const deleted = scenario === 'trash' || scenario === 'expired';
  const [outcome, setOutcome] = useState<ListOutcome | null>(() => {
    if (scenario === 'loading') return null;
    if (['denied', 'actor', 'closed', 'missing', 'stale', 'unavailable'].includes(scenario))
      return { kind: scenario as Exclude<ListOutcome['kind'], 'ready'> };
    const supplied = fixture.initial();
    if (scenario === 'list') {
      const [first, second] = supplied.page.zones;
      first!.labels = { en: 'Night Train · Editions and translations', ja: '夜行列車の版と翻訳' };
      second!.labels = { en: 'A guide to winter reading', 'zh-Hant': '冬季閱讀指南' };
      second!.navigation = [{ route: '' }];
    }
    return supplied;
  });
  return (
    <PatternStory path={`/my/zones?deleted=${deleted}`} visitor="Signed In">
      <AppShell navigation={zonesNavigation}>
        <ZonesOwnerWorkspace
          locale={locale}
          input={{ deleted }}
          outcome={outcome}
          duplicateLayout={{
            submit: async (command) => ({
              kind: 'saved',
              zone: {
                ...fixtureZone(),
                id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e88',
                revision: '1',
                labels: command.labels,
                primaryLanguage: command.primaryLanguage,
              },
            }),
            navigate: () => {},
          }}
          onChange={fixture.change}
          onReload={async () => setOutcome(await fixture.list({ deleted }))}
        />
      </AppShell>
    </PatternStory>
  );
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
          'Synthetic owner-only native responses; review at 390 and 1280 in every locale and theme. These stories do not establish visual or native acceptance.',
      },
    },
  },
} satisfies Meta<typeof WorkspaceStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const List: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: m.zones_owner_active() });
    const row = within(within(list).getAllByRole('listitem')[0]!);
    const title = row.getByRole('heading', { level: 2 }).textContent!;
    const primary = row.getByRole('link', { name: m.zones_owner_configure_named({ title }) });
    expect(primary).toHaveAttribute('href', expect.stringContaining('/edit'));
    primary.focus();
    await userEvent.tab();
    expect(row.getByRole('link', { name: m.zones_owner_open() })).toHaveFocus();
    await userEvent.tab();
    expect(row.getByRole('link', { name: m.zones_owner_configure() })).toHaveFocus();
    await userEvent.tab();
    expect(row.getByRole('button', { name: m.zones_duplicate_layout() })).toHaveFocus();
    await userEvent.tab();
    expect(row.getByRole('button', { name: m.zones_owner_trash_action() })).toHaveFocus();
    await expect(
      row.getByText(m.rw_curation_visible_pages({ count: new Intl.NumberFormat(getLocale()).format(2) })),
    ).toBeVisible();
  },
};

export const DuplicateLayout: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [duplicate] = await canvas.findAllByRole('button', { name: m.zones_duplicate_layout() });
    duplicate!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: m.zones_duplicate_layout() })).toHaveFocus();
    await expect(canvas.queryByRole('combobox', { name: m.zones_create_starter() })).toBeNull();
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
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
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
