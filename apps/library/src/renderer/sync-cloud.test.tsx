import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { CloudProps } from './cloud-props';
import { withDesktop } from './desktop-test';

test('reconnecting reveals only queue metadata until the player chooses to compare and then send', () =>
  withDesktop(async ({ root, click, text, button, network }) => {
    const { CloudPanel } = await import('./sync-cloud');
    const entry = {
      kind: 'journal',
      id: 'profile',
      revision: 3,
      generation: 1,
      key: 'command',
      attempts: 0,
      status: 'queued',
      deleted: false,
    };
    const syncSend = mock(async (_key: string) => {});
    const syncCompare = mock(async () => ({
      key: entry.key,
      review: 'review',
      queued: { ...entry, value: { notes: 'private journal' } },
      remote: { ...entry, value: null },
      writable: true,
    }));
    const api = {
      syncPending: async () => ({
        origin: 'https://api.example.test',
        entries: syncSend.mock.calls.length ? [] : [entry],
      }),
      syncSend,
      syncCompare,
    } as unknown as CloudProps['api'];
    await act(async () =>
      root.render(
        <CloudPanel
          api={api}
          accountId="player"
          instances={[]}
          instance={undefined}
          openGame={() => {}}
          refresh={() => {}}
        />,
      ),
    );
    await network(false);
    await network(true);
    expect(syncCompare).not.toHaveBeenCalled();
    expect(syncSend).not.toHaveBeenCalled();
    expect(button('Send')).toBeUndefined();
    expect(text()).not.toContain('private journal');
    await click('Compare including private notes');
    expect(text()).toContain('private journal');
    expect(syncSend).not.toHaveBeenCalled();
    await click('Send');
    expect(syncSend).toHaveBeenCalledWith('review');
    expect(text()).not.toContain('private journal');
    expect(text()).toContain('No pending changes');
  }));
