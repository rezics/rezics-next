import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { ProtectedGamePreview } from '../shared/protected-game';
import { withDesktop } from './desktop-test';

test('one protected run starts offline, discloses LAN, and consumes the review on cancellation and refusal', () =>
  withDesktop(async ({ root, window, text, click, button }) => {
    const { ProtectedPlay } = await import('./protected-play');
    let count = 0;
    const api = {
      reviewProtectedGame: mock(async (_id: string, _requestId: string) => ({
        ticket: 'review-' + ++count,
        directory: 'Orbit',
        executable: 'play.exe',
        platform: 'win32' as const,
      })),
      discardProtectedGame: mock(async (_requestId: string) => {}),
      launchProtectedGame: mock(async (_ticket: string, _network: boolean) => {
        throw new Error('Enable Windows Sandbox first.');
      }),
    };
    await act(async () =>
      root.render(<ProtectedPlay api={api} instanceId="game-orbit" name="Orbit · Steam · 54321" disabled={false} />),
    );
    const network = () => window.document.querySelector<import('happy-dom').HTMLElement>('[role="switch"]')!;
    await click('Protected play');
    expect(network().getAttribute('aria-checked')).toBe('false');
    expect(text()).toContain('LAN');
    expect(text()).toContain('C:\\Game\\play.exe');
    expect(text()).toContain('C:\\Saves');
    await act(async () => network().click());
    expect(network().getAttribute('aria-checked')).toBe('true');
    await click('Cancel');
    const firstRequest = api.reviewProtectedGame.mock.calls[0]![1];
    expect(api.discardProtectedGame).toHaveBeenCalledWith(firstRequest);
    expect(api.launchProtectedGame).not.toHaveBeenCalled();
    await click('Protected play');
    expect(network().getAttribute('aria-checked')).toBe('false');
    expect(api.reviewProtectedGame.mock.calls[1]![1]).not.toBe(firstRequest);
    await click('Review full paths');
    expect(api.launchProtectedGame).toHaveBeenCalledWith('review-2', false);
    expect(text()).toContain('Enable Windows Sandbox first.');
    expect(button('Review full paths')).toBeUndefined();
    expect(button('Play')).toBeUndefined();
  }));

test('Cancel discards the pending request before any ticket arrives', () =>
  withDesktop(async ({ root, text, click, button }) => {
    const { ProtectedPlay } = await import('./protected-play');
    const pending = Promise.withResolvers<ProtectedGamePreview>();
    const api = {
      reviewProtectedGame: mock((_id: string, _requestId: string) => pending.promise),
      discardProtectedGame: mock(async (_requestId: string) => {}),
      launchProtectedGame: mock(async () => true),
    };
    await act(async () =>
      root.render(<ProtectedPlay api={api} instanceId="game-orbit" name="Orbit · Steam · 54321" disabled={false} />),
    );
    await click('Protected play');
    expect(text()).toContain('Orbit · Steam · 54321');
    expect(text()).toContain('Checking the game and its saves');
    const requestId = api.reviewProtectedGame.mock.calls[0]![1];
    await click('Cancel');
    expect(api.discardProtectedGame).toHaveBeenCalledWith(requestId);
    await act(async () =>
      pending.resolve({ ticket: 'late', platform: 'linux', directory: 'Orbit', executable: 'play' }),
    );
    expect(button('Review full paths')).toBeUndefined();
    expect(api.launchProtectedGame).not.toHaveBeenCalled();
  }));

test('active protected play keeps manual Windows directions and a visible Linux failure', () =>
  withDesktop(async ({ root, text, click, button }) => {
    const { LifetimeStatus } = await import('./game-lifetime');
    const api = { confirmGameClosed: mock(async (_id: string) => {}) };
    const session = {
      sessionId: 'sandbox',
      instanceId: 'game-orbit',
      title: 'Orbit',
      pid: 0,
      startedAt: 1,
      destinations: [],
      lifetime: 'confirm' as const,
      protection: { platform: 'win32' as const, executable: 'play.exe', network: true },
    };
    await act(async () => root.render(<LifetimeStatus session={session} name={session.title} api={api} />));
    expect(text()).toContain('including LAN');
    expect(text()).toContain('C:\\Saves');
    await click('Sandbox is closed');
    expect(api.confirmGameClosed).toHaveBeenCalledWith('sandbox');
    await act(async () =>
      root.render(
        <LifetimeStatus
          session={{ ...session, protection: { platform: 'linux', failed: true } }}
          name={session.title}
          api={api}
        />,
      ),
    );
    expect(text()).toContain('exited with an error');
    expect(button('Sandbox is closed')).toBeUndefined();
  }));
