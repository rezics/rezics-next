import { expect, mock, test } from 'bun:test';
import { act, type ComponentProps } from 'react';
import type { LauncherReleaseActivationResult, ReleaseRef } from '@rezics/launcher-contract';
import type { GameDownloadApi } from './game-downloads';
import { withDesktop } from './desktop-test';
import { voyage, voyageReview } from './stories/game-downloads';

function unexpected(): never {
  throw new Error('Unexpected game download operation.');
}

test('a sparse page reaches a paused ZIP, rejects a changed index and still allows confirmed local discard', () =>
  withDesktop(async ({ root, click, text, network, button, window }) => {
    const { GameDownloads, useGameDownloads } = await import('./game-downloads');
    const discardOpenSourceDownload = mock(async (_key: string, _revision: string) => {});
    const saved = {
      ...voyage,
      artifact: { ...voyage.artifact, payload: { size: 100, sha256: 'a'.repeat(64) } },
    };
    const reviewOpenSourceRelease = mock(async (_ref: ReleaseRef) => {
      const review = voyageReview(saved.bytes, saved);
      review.artifact.payload!.sha256 = '0'.repeat(64);
      return review;
    });
    const api: GameDownloadApi = {
      async listOpenSourceDownloads(cursor) {
        if (!cursor) return { items: [], nextCursor: 'remaining' };
        expect(cursor).toBe('remaining');
        return { items: discardOpenSourceDownload.mock.calls.length ? [] : [saved], nextCursor: null };
      },
      discardOpenSourceDownload,
      reviewOpenSourceRelease,
      repairOpenSourceGame: unexpected,
      installOpenSourceRelease: unexpected,
      cancelPackageInstall: unexpected,
      openOpenSourceCommit: unexpected,
      onPackageInstallProgress: () => () => {},
    };
    function Panel() {
      const downloads = useGameDownloads(api);
      return <GameDownloads api={api} downloads={downloads} openGame={unexpected} />;
    }
    await act(async () => root.render(<Panel />));
    await click('Next page');
    expect(text()).toContain(voyage.title);
    expect(reviewOpenSourceRelease).not.toHaveBeenCalled();
    await click('Resume');
    expect(reviewOpenSourceRelease).toHaveBeenCalledWith({ packageId: voyage.packageId, releaseId: voyage.releaseId });
    expect(text()).toContain('This release has changed.');
    expect(button('Resume download')).toBeUndefined();
    await click('Cancel');
    await network(false);
    expect(button('Resume')?.disabled).toBeTrue();
    await click('Discard');
    expect(discardOpenSourceDownload).not.toHaveBeenCalled();
    const dialog = window.document.querySelector('[role="alertdialog"]');
    const approve = [...dialog!.querySelectorAll('button')].find((node) => node.textContent === 'Discard');
    await act(async () => approve!.click());
    expect(discardOpenSourceDownload).toHaveBeenCalledWith(voyage.key, voyage.revision);
    expect(reviewOpenSourceRelease).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain(voyage.title);
    expect(button('Previous page')?.disabled).toBeFalse();
  }));

test('a repair resumes only the confirmed installed copy and never starts an installation', () =>
  withDesktop(async ({ root, click, text, button, window }) => {
    const { GameDownloads, useGameDownloads } = await import('./game-downloads');
    const repairInstanceId = 'game-islands-second-copy';
    const repairOpenSourceGame = mock(async (id: string) => ({ id, name: voyage.title, kind: 'local' as const }));
    const api: GameDownloadApi = {
      async listOpenSourceDownloads() {
        return {
          items: repairOpenSourceGame.mock.calls.length ? [] : [{ ...voyage, repairInstanceId }],
          nextCursor: null,
        };
      },
      repairOpenSourceGame,
      discardOpenSourceDownload: unexpected,
      reviewOpenSourceRelease: unexpected,
      installOpenSourceRelease: unexpected,
      cancelPackageInstall: unexpected,
      openOpenSourceCommit: unexpected,
      onPackageInstallProgress: unexpected,
    };
    function Panel() {
      const downloads = useGameDownloads(api);
      return <GameDownloads api={api} downloads={downloads} openGame={unexpected} />;
    }
    await act(async () => root.render(<Panel />));
    expect(button('Resume')).toBeUndefined();
    await click('Resume repair');
    expect(repairOpenSourceGame).not.toHaveBeenCalled();
    const dialog = window.document.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain(repairInstanceId);
    const approve = [...dialog!.querySelectorAll('button')].find((node) => node.textContent === 'Resume repair');
    await act(async () => approve!.click());
    expect(repairOpenSourceGame).toHaveBeenCalledWith(repairInstanceId);
    expect(text()).not.toContain(repairInstanceId);
  }));

test('a paused Web install refreshes approval before resuming and can hand off the new attempt', () =>
  withDesktop(async ({ root, click, text }) => {
    const { ReleaseActivation } = await import('./release-activation');
    const { OpenTaskHub } = await import('./package-install-review');
    const open = mock(() => {});
    const first = Promise.withResolvers<false>();
    const resumed = Promise.withResolvers<false>();
    const activation = { packageId: voyage.packageId, releaseId: voyage.releaseId, ticket: 'test', subjectId: 'test' };
    const current = { ...voyageReview(voyage.bytes), revision: 'f'.repeat(64) };
    let reads = 0;
    const resolveReleaseActivation = mock(async (): Promise<LauncherReleaseActivationResult> => ({
      kind: 'review',
      review: reads++ ? current : voyageReview(0),
    }));
    const cancelPackageInstall = mock(async (_id: string) => {
      first.resolve(false);
      return true;
    });
    const installReleaseActivation = mock(async (_activation: typeof activation, revision: string, _id: string) =>
      revision === current.revision ? resumed.promise : first.promise,
    );
    const api: ComponentProps<typeof ReleaseActivation>['api'] = {
      onReleaseActivation(listener) {
        listener(activation);
        return () => {};
      },
      resolveReleaseActivation,
      installReleaseActivation,
      cancelPackageInstall,
      onPackageInstallProgress: () => () => {},
      openOpenSourceCommit: unexpected,
      readInstalledOpenSourceRelease: unexpected,
      reviewOpenSourceRelease: unexpected,
      installOpenSourceRelease: unexpected,
    };
    await act(async () =>
      root.render(
        <OpenTaskHub.Provider value={open}>
          <ReleaseActivation api={api} onInstalled={unexpected} openGame={unexpected} />
        </OpenTaskHub.Provider>,
      ),
    );
    await click('Confirm install');
    await click('Pause download');
    expect(cancelPackageInstall).toHaveBeenCalledWith(installReleaseActivation.mock.calls[0]![2]);
    expect(resolveReleaseActivation).toHaveBeenCalledTimes(2);
    expect(text()).toContain('If the server cannot resume');
    await click('Resume download');
    expect(installReleaseActivation).toHaveBeenLastCalledWith(activation, current.revision, expect.any(String));
    await click('Continue in Task Hub');
    expect(open).toHaveBeenCalledTimes(1);
    expect(cancelPackageInstall).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('Review game installation');
    await act(async () => resumed.resolve(false));
  }));
