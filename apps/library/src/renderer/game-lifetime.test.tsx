import { expect, mock, test } from 'bun:test';
import type { Session } from '@rezics/launcher-contract';
import { act } from 'react';
import { withDesktop } from './desktop-test';

test('a player can decline interrupted-session recovery and confirm the exact session later', () =>
  withDesktop(async ({ root, button, click, window, text }) => {
    const { LifetimeStatus } = await import('./game-lifetime');
    const api = { confirmGameClosed: mock(async (_id: string) => {}) };
    const session: Session = {
      sessionId: 'current',
      instanceId: 'game',
      pid: 123,
      startedAt: 123,
      title: 'Fixture',
      destinations: [],
    };
    await act(async () =>
      root.render(
        <LifetimeStatus api={api} name="Fixture · Steam · 54321" session={{ ...session, lifetime: 'job' }} />,
      ),
    );
    expect(button('Game is closed')).toBeUndefined();
    await act(async () =>
      root.render(
        <LifetimeStatus
          api={api}
          name="Fixture · Steam · 54321"
          session={{ ...session, pid: 0, lifetime: 'interrupted' }}
        />,
      ),
    );
    await click('Game is closed');
    expect(text()).toContain('Fixture · Steam · 54321');
    expect(text()).toContain('Back up saves manually');
    await click('Cancel');
    expect(api.confirmGameClosed).not.toHaveBeenCalled();
    await click('Game is closed');
    const confirm = [...window.document.querySelectorAll('button')].find(
      (node) => node.closest('[role="alertdialog"]') && node.textContent?.trim() === 'Game is closed',
    );
    await act(async () => confirm!.click());
    expect(api.confirmGameClosed).toHaveBeenCalledWith('current');
  }));
