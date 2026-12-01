import { expect, test } from 'bun:test';
import { act } from 'react';
import type { AchievementViewer } from '../src/features/achievement-live/viewer';
import { installPostReadingDom } from './post-reading-dom';

test('the current achievement reader accepts an empty notice page and discards foreign and retired responses', async () => {
  const dom = installPostReadingDom();
  const host = document.createElement('div');
  document.body.append(host);
  let root: import('react-dom/client').Root | undefined;
  const subject = '019a0000-0000-7000-8000-000000000301';
  const csrfToken = 'trial-session-token';
  const session = { state: 'signed-in' as const, subject, csrfToken };
  let viewer: AchievementViewer | null = null;
  try {
    const [
      { createRoot },
      { QueryClient, QueryClientProvider },
      { useAchievementViewer },
      { privateReaderFingerprint },
      { sessionQueryKey },
    ] = await Promise.all([
      import('react-dom/client'),
      import('@tanstack/react-query'),
      import('../src/features/achievement-live/viewer'),
      import('../src/moderation/private-reader-origin'),
      import('../src/session'),
    ]);
    const client = new QueryClient();
    client.setQueryData(sessionQueryKey, session);
    const read = (): AchievementViewer => {
      if (viewer === null) throw new Error('The signed-in browser reader was not installed');
      return viewer;
    };
    function Probe() {
      viewer = useAchievementViewer();
      return null;
    }

    const mount = createRoot(host);
    root = mount;
    await act(async () => {
      mount.render(
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>,
      );
    });
    const original = read();
    const origin = { subject, csrfFingerprint: await privateReaderFingerprint(csrfToken) };
    const emptyNotices = { state: 'ready' as const, origin, value: [] };
    await expect(original.read(async () => emptyNotices)).resolves.toEqual([]);

    const anotherAccount = { ...origin, subject: '019a0000-0000-7000-8000-000000000302' };
    const anotherSession = { ...origin, csrfFingerprint: await privateReaderFingerprint('unrelated-session-token') };
    for (const wrongOrigin of [anotherAccount, anotherSession]) {
      await expect(original.read(async () => ({ ...emptyNotices, origin: wrongOrigin }))).rejects.toMatchObject({
        state: 'denied',
      });
    }

    const pending = Promise.withResolvers<typeof emptyNotices>();
    const delivery = original.read(() => pending.promise);
    await act(async () => {
      client.setQueryData(sessionQueryKey, { ...session });
    });
    const replacement = read();
    expect(replacement.id).not.toBe(original.id);
    pending.resolve(emptyNotices);
    await expect(delivery).rejects.toMatchObject({ state: 'denied' });
    await expect(replacement.read(async () => emptyNotices)).resolves.toEqual([]);
  } finally {
    if (root) await act(async () => root?.unmount());
    host.remove();
    await dom.restore();
  }
});
