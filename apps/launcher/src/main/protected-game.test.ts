import { expect, mock, test } from 'bun:test';
import type { Session } from '@rezics/launcher-contract';
import { join, resolve } from 'node:path';
import { protectedGameDesktop } from './protected-game';

function fixture() {
  const directory = resolve('/private/install/Orbit');
  const review = {
    id: 'game-orbit',
    platform: 'win32' as const,
    executable: join(directory, 'play.exe'),
    directory,
    directoryId: '1:2',
    saves: join(directory, 'saves'),
    files: '8'.repeat(64),
    revision: '9'.repeat(64),
  };
  const session: Session = {
    instanceId: review.id,
    sessionId: 'current',
    title: 'Orbit',
    pid: 0,
    startedAt: 0,
    lifetime: 'confirm',
    protection: { platform: 'win32' },
    destinations: [],
  };
  const core = {
    reviewProtectedGame: mock(async (_id: string, _signal?: AbortSignal) => review),
    launchProtectedGame: mock(async (_id: string, _revision: string, _network: boolean) => session),
    currentSession: async () => session,
    confirmGameClosed: mock(async (_id: string) => {}),
  };
  const approve = mock(async (_title: string, _detail: string, _button: string) => true);
  return { ...protectedGameDesktop(core, approve), core, review, approve };
}

test('only Main sees host paths and the native prompt binds the exact installation and one network choice', async () => {
  const { handlers, core, review, approve } = fixture();
  const requestId = crypto.randomUUID();
  await expect(handlers.reviewProtectedGame(review.executable, requestId)).rejects.toThrow('Review');
  await expect(handlers.reviewProtectedGame(review.id, { args: ['unsafe'] })).rejects.toThrow('Review');
  await expect(handlers.reviewProtectedGame(review.id, requestId, { cwd: review.directory })).rejects.toThrow('Review');
  expect(core.reviewProtectedGame).not.toHaveBeenCalled();
  const preview = await handlers.reviewProtectedGame(review.id, requestId);
  expect(preview).toEqual({
    ticket: expect.any(String),
    executable: 'play.exe',
    directory: 'Orbit',
    platform: 'win32',
  });
  for (const value of [undefined, 1, 'yes', { network: false, env: {} }]) {
    await expect(handlers.launchProtectedGame(preview.ticket, value)).rejects.toThrow('Review');
  }
  await expect(handlers.launchProtectedGame(preview.ticket, false, { cwd: review.directory })).rejects.toThrow(
    'Review',
  );
  await expect(handlers.launchProtectedGame(requestId, false)).rejects.toThrow('Review');
  await expect(handlers.launchProtectedGame(review.revision, false)).rejects.toThrow('Review');
  expect(approve).not.toHaveBeenCalled();
  expect(await handlers.launchProtectedGame(preview.ticket, true)).toBe(true);
  const detail = approve.mock.calls[0]![1];
  expect(detail.split(/\r?\n/)).toEqual(expect.arrayContaining([review.executable, review.directory, review.saves]));
  for (const value of ['LAN', 'C:\\Game\\play.exe', 'C:\\Saves']) {
    expect(detail).toContain(value);
  }
  expect(core.launchProtectedGame).toHaveBeenCalledWith(review.id, review.revision, true);
  await expect(handlers.launchProtectedGame(preview.ticket, false)).rejects.toThrow('Review');
  expect(core.launchProtectedGame).toHaveBeenCalledTimes(1);
});

test('cancellation, supersession, renderer loss and declined native approval all leave the sandbox closed', async () => {
  const { handlers, core, approve, abandon, review } = fixture();
  const first = await handlers.reviewProtectedGame(review.id, crypto.randomUUID());
  const secondId = crypto.randomUUID();
  const second = await handlers.reviewProtectedGame(review.id, secondId);
  await expect(handlers.launchProtectedGame(first.ticket, false)).rejects.toThrow('Review');
  await handlers.discardProtectedGame(secondId);
  await expect(handlers.launchProtectedGame(second.ticket, false)).rejects.toThrow('Review');
  approve.mockResolvedValueOnce(false);
  const third = await handlers.reviewProtectedGame(review.id, crypto.randomUUID());
  expect(await handlers.launchProtectedGame(third.ticket, false)).toBe(false);
  expect(approve.mock.calls[0]![1]).toContain('Networking is off');
  await expect(handlers.launchProtectedGame(third.ticket, true)).rejects.toThrow('Review');
  const pending = await handlers.reviewProtectedGame(review.id, crypto.randomUUID());
  const result = handlers.launchProtectedGame(pending.ticket, true);
  abandon();
  expect(await result).toBe(false);
  expect(core.launchProtectedGame).not.toHaveBeenCalled();
});

test('dismissal and renderer loss stop a pending review even if the host returns a late result', async () => {
  for (const replaced of [false, true]) {
    const { handlers, core, abandon, review } = fixture();
    const gate = Promise.withResolvers<typeof review>();
    core.reviewProtectedGame.mockReturnValueOnce(gate.promise);
    const requestId = crypto.randomUUID();
    const pending = handlers.reviewProtectedGame(review.id, requestId);
    if (replaced) abandon();
    else await handlers.discardProtectedGame(requestId);
    expect(core.reviewProtectedGame.mock.calls[0]![1]?.aborted).toBe(true);
    gate.resolve(review);
    await expect(pending).rejects.toThrow('Review');
    expect(core.launchProtectedGame).not.toHaveBeenCalled();
  }
});

test('a stale dismissal or result cannot cancel a newer review or its approved launch', async () => {
  const { handlers, core, review } = fixture();
  const gate = Promise.withResolvers<typeof review>();
  core.reviewProtectedGame.mockReturnValueOnce(gate.promise);
  const firstId = crypto.randomUUID();
  const first = handlers.reviewProtectedGame(review.id, firstId);
  const secondId = crypto.randomUUID();
  const second = await handlers.reviewProtectedGame(review.id, secondId);
  await handlers.discardProtectedGame(firstId);
  expect(core.reviewProtectedGame.mock.calls[0]![1]?.aborted).toBe(true);
  expect(core.reviewProtectedGame.mock.calls[1]![1]?.aborted).toBe(false);
  gate.resolve(review);
  await expect(first).rejects.toThrow('Review');
  const launch = handlers.launchProtectedGame(second.ticket, false);
  await handlers.discardProtectedGame(secondId);
  expect(await launch).toBe(true);
  expect(core.launchProtectedGame).toHaveBeenCalledTimes(1);
});

test('a Windows client exit still needs exact session identity and native confirmation of VM closure', async () => {
  const { handlers, core, approve } = fixture();
  await expect(handlers.confirmGameClosed('old')).rejects.toThrow('no longer running');
  const session = await core.currentSession();
  session.pid = 1248;
  await expect(handlers.confirmGameClosed('current')).rejects.toThrow('Wait for the sandbox client');
  expect(approve).not.toHaveBeenCalled();
  expect(core.confirmGameClosed).not.toHaveBeenCalled();
  session.pid = 0;
  approve.mockResolvedValueOnce(false);
  await handlers.confirmGameClosed('current');
  expect(core.confirmGameClosed).not.toHaveBeenCalled();
  await handlers.confirmGameClosed('current');
  expect(approve.mock.calls[1]![1]).toContain('confirm discard');
  expect(core.confirmGameClosed).toHaveBeenCalledWith('current');
});
