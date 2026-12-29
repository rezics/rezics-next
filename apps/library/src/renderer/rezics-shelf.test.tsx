import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Instance } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { RezicsShelfApi, ShelfFailure, ShelfOffer, ShelfPage } from '../shared/rezics-shelf';
import { withDesktop } from './desktop-test';

const offer: ShelfOffer = {
  status: 'waiting',
  userCode: 'TEST-1234',
  verificationUri: 'https://auth.rezics.com/device',
};
const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';
const instances: Instance[] = [
  { id: 'one', name: 'Local copy', subjectId, kind: 'visual-novel' },
  { id: 'two', name: 'Other copy', subjectId, kind: 'local' },
  { id: 'stale', name: 'Different title', subjectId: 'changed', kind: 'local' },
];
const page: ShelfPage = {
  status: 'ready',
  hasNext: true,
  entries: [
    { subjectId, title: '<em>Online title</em>', installationIds: ['one', 'two', 'stale', 'missing'] },
    { subjectId: '018943aa-abcd-4abc-9abc-0123456789ac', title: 'No local copy', installationIds: [] },
  ],
};

function fixture() {
  const response = Promise.withResolvers<ShelfFailure | ShelfPage>();
  const api = {
    beginRezicsShelf: mock<RezicsShelfApi['beginRezicsShelf']>(async () => offer),
    openRezicsShelfVerification: mock<RezicsShelfApi['openRezicsShelfVerification']>(async () => {}),
    finishRezicsShelf: mock<RezicsShelfApi['finishRezicsShelf']>(async () => response.promise),
    cancelRezicsShelf: mock<RezicsShelfApi['cancelRezicsShelf']>(async () => {}),
  };
  return { api, response, openGame: mock((_instance: Instance) => {}) };
}

test('an explicit shelf read shows the issuer code and navigates only to current linked installations', () =>
  withDesktop(async ({ root, click, text, window, button }) => {
    const { RezicsShelf } = await import('./rezics-shelf');
    const { api, response, openGame } = fixture();
    await act(async () => root.render(<RezicsShelf api={api} instances={instances} openGame={openGame} />));
    expect(api.beginRezicsShelf).not.toHaveBeenCalled();
    await click('Visual novels');
    expect(api.beginRezicsShelf).not.toHaveBeenCalled();
    await click('Request access');
    const id = api.beginRezicsShelf.mock.calls[0]![0];
    expect(api.beginRezicsShelf).toHaveBeenCalledWith(id, 'visual-novels');
    expect(api.finishRezicsShelf).toHaveBeenCalledWith(id);
    expect(text()).toContain(offer.userCode);
    expect(text()).toContain(offer.verificationUri);
    expect(api.openRezicsShelfVerification).not.toHaveBeenCalled();
    expect(button('Video games')?.disabled).toBe(true);
    api.openRezicsShelfVerification.mockRejectedValueOnce(new Error('Private browser error'));
    await click('Open verification page');
    expect(api.openRezicsShelfVerification).toHaveBeenCalledWith(id);
    expect(text()).toContain('open the displayed address manually');
    expect(text()).not.toContain('Private browser error');
    await act(async () => response.resolve(page));
    expect(text()).not.toContain(offer.userCode);
    expect(text()).toContain('<em>Online title</em>');
    expect(window.document.querySelector('em')).toBeNull();
    expect(button('Open Local copy')).toBeDefined();
    expect(button('Open Other copy')).toBeDefined();
    expect(text()).not.toContain('Different title');
    expect(text()).toContain('No local copy');
    await click('Installed only');
    expect(text()).not.toContain('No local copy');
    expect(api.beginRezicsShelf).toHaveBeenCalledTimes(1);
    await click('Open Other copy');
    expect(openGame).toHaveBeenCalledWith(instances[1]!);
    await click('Clear shelf');
    expect(text()).not.toContain('Online title');
    expect(api.cancelRezicsShelf).toHaveBeenCalledWith(id);
    expect(window.localStorage.length).toBe(0);
  }));

test('cancelling, changing pages and leaving discard private results, even if completion races teardown', () =>
  withDesktop(async ({ root, click, text }) => {
    const { RezicsShelf } = await import('./rezics-shelf');
    const { api, response, openGame } = fixture();
    await act(async () => root.render(<RezicsShelf api={api} instances={instances} openGame={openGame} />));
    await click('Request access');
    const first = api.beginRezicsShelf.mock.calls[0]![0];
    await click('Cancel request');
    expect(api.cancelRezicsShelf).toHaveBeenCalledWith(first);
    expect(text()).not.toContain(offer.userCode);
    await act(async () => response.resolve(page));
    expect(text()).not.toContain('Online title');
    await click('Request access');
    const second = api.beginRezicsShelf.mock.calls[1]![0];
    expect(second).not.toBe(first);
    expect(text()).toContain('Online title');
    const last = Promise.withResolvers<ShelfPage>();
    api.finishRezicsShelf.mockReturnValueOnce(last.promise);
    await click('Request next page');
    const next = api.beginRezicsShelf.mock.calls[2]![0];
    expect(api.beginRezicsShelf).toHaveBeenLastCalledWith(next, 'video-games', second);
    expect(text()).not.toContain('Online title');
    expect(text()).toContain(offer.userCode);
    await act(async () => root.render(<p>Offline</p>));
    expect(api.cancelRezicsShelf).toHaveBeenLastCalledWith(next);
    await act(async () => last.resolve(page));
    expect(text()).toBe('Offline');
  }));

test('leaving while requesting a code never starts a late finish request', () =>
  withDesktop(async ({ root, click, text }) => {
    const { RezicsShelf } = await import('./rezics-shelf');
    const { api, openGame } = fixture();
    const late = Promise.withResolvers<ShelfOffer>();
    api.beginRezicsShelf.mockReturnValueOnce(late.promise);
    await act(async () => root.render(<RezicsShelf api={api} instances={instances} openGame={openGame} />));
    await click('Request access');
    expect(text()).toContain('Requesting a device code');
    await act(async () => root.render(null));
    expect(api.cancelRezicsShelf).toHaveBeenCalledWith(api.beginRezicsShelf.mock.calls[0]![0]);
    await act(async () => late.resolve(offer));
    expect(api.finishRezicsShelf).not.toHaveBeenCalled();
    expect(text()).toBe('');
  }));

test('an expired code can be retried and metadata or local failures never imply a missing installation', () =>
  withDesktop(async ({ root, click, text, button }) => {
    const { RezicsShelf } = await import('./rezics-shelf');
    const { api, openGame } = fixture();
    api.finishRezicsShelf.mockResolvedValueOnce({ status: 'expired' });
    api.finishRezicsShelf.mockResolvedValueOnce({
      status: 'ready',
      installationsUnavailable: true,
      metadataUnavailable: true,
      hasNext: false,
      entries: [{ subjectId, title: null, installationIds: [] }],
    });
    await act(async () => root.render(<RezicsShelf api={api} instances={instances} openGame={openGame} />));
    await click('Request access');
    expect(text()).toContain('code expired');
    expect(text()).not.toContain(offer.userCode);
    await click('Request access');
    expect(text()).toContain(shortenIdentifier(subjectId));
    expect(text()).toContain('Some catalogue titles are temporarily unavailable');
    expect(text()).toContain('Could not check local installations');
    expect(text()).not.toContain('No linked installation');
    expect(button('Installed only')).toBeUndefined();
    await click('Visual novels');
    expect(text()).not.toContain(shortenIdentifier(subjectId));
  }));

test('Launcher sign-out and going offline both cancel consent without automatically reading on reconnect', () =>
  withDesktop(async ({ root, click, text, network }) => {
    const { RezicsShelf } = await import('./rezics-shelf');
    const { LauncherMode, useOfflineMode } = await import('./launcher-mode');
    const { api, openGame } = fixture();
    function OnlinePage() {
      return useOfflineMode() ? null : <RezicsShelf api={api} instances={instances} openGame={openGame} />;
    }
    await act(async () =>
      root.render(
        <LauncherMode api={{ openRezicsLibrary: async () => {} }} development>
          {(account) => (
            <>
              {account}
              <OnlinePage />
            </>
          )}
        </LauncherMode>,
      ),
    );
    await click('Sign in to REZICS');
    expect(api.beginRezicsShelf).not.toHaveBeenCalled();
    await click('Request access');
    await click('Sign out');
    expect(api.cancelRezicsShelf).toHaveBeenCalledWith(api.beginRezicsShelf.mock.calls[0]![0]);
    expect(text()).not.toContain(offer.userCode);
    await click('Sign in to REZICS');
    await click('Request access');
    await network(false);
    expect(api.cancelRezicsShelf).toHaveBeenLastCalledWith(api.beginRezicsShelf.mock.calls[1]![0]);
    expect(text()).not.toContain(offer.userCode);
    await network(true);
    expect(api.beginRezicsShelf).toHaveBeenCalledTimes(2);
  }));
