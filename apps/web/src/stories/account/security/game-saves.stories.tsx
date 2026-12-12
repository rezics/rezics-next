import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { createBrowserSettingsAmbient, SettingsAmbientProvider } from '../../../settings/adapters/ambient-view.tsx';
import type { SaveTransport } from '../../../settings/adapters/game-saves';
import { createSettingsShellPort, SettingsShellProvider } from '../../../settings/adapters/shell';
import { GameSaveSettings } from '../../../settings/game-save-settings';
import { SettingsSessionOwner } from '../../../settings/settings-session-owner';
import { selectSharedOption } from '../../support/shared-select-interaction';

const meta = {
  title: 'Account/Security/Browser Game Saves',
  id: 'patterns-account-game-saves',
  parameters: { layout: 'padded' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({ readOnly = false }: { readOnly?: boolean }) {
  const [fixture] = useState(() => {
    const port = createSettingsShellPort({
      useOperation: (operation) => operation === 'game_save.read' || (operation === 'game_save.write' && !readOnly),
    });
    const client = new QueryClient();
    client.setQueryData(port.sessionQueryKey, { state: 'signed-in', subject: 'player', csrfToken: 'story' });
    const owner = new SettingsSessionOwner(client, 'story', 'player');
    const games = [
      { name: 'The Lake', game: 'lake', origin: 'https://lake.example', retired: true },
      { name: 'Night Train', game: 'train', origin: 'https://train.example', retired: false },
    ];
    let revision = 7;
    let reads = 0;
    const transport: SaveTransport = async (_, init) => {
      const body = JSON.parse(String(init.body));
      if (body.op === 'games') return Response.json({ games });
      if (body.game !== 'lake' || body.origin !== games[0]!.origin) return new Response(null, { status: 404 });
      if (body.op === 'list') {
        if (readOnly && reads++ > 0) return new Response(null, { status: 403 });
        return Response.json({
          generation: 2,
          revision,
          writable: true,
          slots: revision > 8 ? [] : [{ name: revision === 7 ? 'camp' : 'summit', bytes: 430 }],
        });
      }
      if (body.op === 'clear' && !readOnly && body.revision === revision && body.generation === 2) {
        if (++revision === 8) return new Response(null, { status: 409 });
        return Response.json({ generation: 2, revision });
      }
      return new Response(null, { status: 403 });
    };
    return { port, owner, transport, ambient: createBrowserSettingsAmbient() };
  });
  return (
    <SettingsAmbientProvider ambient={fixture.ambient}>
      <SettingsShellProvider port={fixture.port}>
        <GameSaveSettings owner={fixture.owner} transport={fixture.transport} />
      </SettingsShellProvider>
    </SettingsAmbientProvider>
  );
}

async function inspect(canvasElement: HTMLElement) {
  const view = within(canvasElement);
  await userEvent.click(view.getByText(m.settings_game_save_heading()));
  await selectSharedOption(await view.findByRole('combobox'), /The Lake/);
  await expect(await view.findByText('camp')).toBeVisible();
  await expect(view.getByRole('combobox')).toHaveTextContent(m.settings_game_save_retired());
  return view;
}

export const ReviewNewerSaves: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const view = await inspect(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const remove = { name: m.settings_game_save_delete() };
    async function review() {
      await userEvent.click(view.getByRole('button', remove));
      const dialog = within(await page.findByRole('alertdialog'));
      await expect(dialog.getByText('https://lake.example')).toBeVisible();
      await waitFor(() => expect(dialog.getByRole('button', { name: m.action_cancel() })).toHaveFocus());
      return dialog;
    }
    await review();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(view.getByRole('button', remove)).toHaveFocus());
    await userEvent.click((await review()).getByRole('button', remove));
    await expect(await view.findByText(m.settings_game_save_conflict())).toBeVisible();
    await expect(view.queryByRole('button', remove)).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.settings_reload() }));
    await expect(await view.findByText('summit')).toBeVisible();
    await userEvent.click((await review()).getByRole('button', remove));
    await expect(await view.findByText(m.settings_game_save_deleted())).toBeVisible();
    await expect(view.queryByText('summit')).toBeNull();
    await expect(view.queryByRole('button', remove)).toBeNull();
  },
};

export const ReadAccessWithdrawn: Story = {
  render: () => <Example readOnly />,
  play: async ({ canvasElement }) => {
    const view = await inspect(canvasElement);
    await expect(view.getByText(m.settings_game_save_read_only())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.settings_game_save_delete() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.settings_reload() }));
    await expect(await view.findByText(m.settings_game_save_unavailable())).toBeVisible();
    await expect(view.queryByRole('combobox')).toBeNull();
    await expect(view.queryByText('camp')).toBeNull();
    await expect(view.queryByText(/The Lake/)).toBeNull();
  },
};
