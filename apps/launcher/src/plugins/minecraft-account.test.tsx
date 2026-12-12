import { expect, mock, test } from 'bun:test';
import type { Instance, MinecraftAccounts, MinecraftOfflineProfile } from '@rezics/launcher-contract';
import { act } from 'react';
import { withDesktop } from '../renderer/desktop-test';
import type { MinecraftAccountApi } from './minecraft-account';

const profile: MinecraftOfflineProfile = {
  id: 'offline:0132456789ab4abca123456789012345',
  name: 'Ridge',
  state: 'link-required',
  kind: 'offline',
};
const instance: Instance = {
  id: 'game',
  name: 'Valley',
  kind: 'minecraft',
  minecraft: {
    loader: 'vanilla',
    version: '1.21.1',
    prepared: true,
    settings: { java: { kind: 'managed' }, accountId: profile.id },
  },
};

function accounts(initial: MinecraftAccounts = { activeId: null, persistent: false, profiles: [] }) {
  let data = initial;
  const listeners = new Set<() => void>();
  const notify = (next: MinecraftAccounts) => {
    data = next;
    listeners.forEach((listener) => listener());
  };
  const connect = mock(async () => {});
  const api = {
    minecraftAccounts: async () => data,
    beginMinecraftSignIn: connect,
    cancelMinecraftSignIn: connect,
    readMinecraftSignIn: async () => ({ state: 'idle' as const }),
    onMinecraftSignInChanged: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    openMicrosoftSignIn: connect,
    selectMinecraftAccount: mock(async (id: string) => {
      notify({ ...data, activeId: id });
    }),
    forgetMinecraftAccount: mock(async () => {}),
    createMinecraftOfflineProfile: mock(async () => {
      notify({ ...data, activeId: profile.id, profiles: [profile] });
      return profile;
    }),
    editMinecraftOfflineProfile: mock(async (_id: string, input: { name?: string; ownerId?: string | null }) => {
      const next = { ...profile, name: input.name ?? profile.name };
      notify({ ...data, profiles: [next] });
      return next;
    }),
  } satisfies MinecraftAccountApi;
  return { api, connect, notify };
}

test('collection Accounts creates and edits a local player with no instances, sign-in or connection', () =>
  withDesktop(async ({ root, text, network, button, input, click }) => {
    const { MinecraftAccount } = await import('./minecraft-account');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const { api, connect } = accounts();
    await network(false);
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <MinecraftAccount api={api} />
        </LoadingFeedbackProvider>,
      ),
    );
    expect(button('Sign in with Microsoft')?.disabled).toBe(true);
    await click('Add offline player');
    await input('offlineName', 'Invalid name');
    expect(button('Create offline player')?.disabled).toBe(true);
    await input('offlineName', 'Ridge');
    await click('Create offline player');
    expect(api.createMinecraftOfflineProfile).toHaveBeenCalledWith({ name: 'Ridge', ownerId: null });
    expect(text()).toContain('Ridge · Offline');
    expect(text()).toContain('link a Microsoft account');
    await click('Edit player');
    await input('offlineName', 'Cliffs');
    await click('Save player');
    expect(api.editMinecraftOfflineProfile).toHaveBeenCalledWith(profile.id, { name: 'Cliffs', ownerId: null });
    expect(text()).toContain('Cliffs · Offline');
    expect(button('Reconnect')).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  }));

test('unreadable offline data shows recovery actions without hiding valid Microsoft profiles', () =>
  withDesktop(async ({ root, text, button, click, network }) => {
    const { MinecraftAccount } = await import('./minecraft-account');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const owner = { id: 'primary', name: 'Owner', kind: 'microsoft', state: 'needs-sign-in' } as const;
    const offlineError = 'Could not read offline Minecraft profiles. Restore minecraft-offline-profiles.json.';
    const damaged = { activeId: null, persistent: true, profiles: [owner], offlineError };
    const { api, notify, connect } = accounts(damaged);
    await network(true);
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <MinecraftAccount api={api} instance={instance} />
        </LoadingFeedbackProvider>,
      ),
    );
    expect(text()).toContain(offlineError);
    expect(text()).toContain('Owner');
    expect(text()).not.toContain('saved account was removed');
    expect(button('Add offline player')?.disabled).toBe(true);
    expect(button('Use as default')?.disabled).toBe(true);
    expect(button('Add Microsoft account')?.disabled).toBe(false);
    expect(button('Retry')?.disabled).toBe(false);
    await click('Reconnect');
    expect(connect).toHaveBeenCalledWith(owner.id);
    await act(async () => notify({ activeId: profile.id, persistent: true, profiles: [owner, profile] }));
    expect(text()).not.toContain(offlineError);
    expect(button('Add offline player')?.disabled).toBe(false);
    expect(text()).toContain('Instance override · Ridge · Offline');
  }));

test('the instance distinguishes the current session from the next player and explains an expired link', () =>
  withDesktop(async ({ root, text, button, click }) => {
    const { MinecraftAccount } = await import('./minecraft-account');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const owner = { id: 'primary', name: 'Owner', kind: 'microsoft', state: 'renew-online' } as const;
    const { api, notify } = accounts({
      activeId: owner.id,
      persistent: true,
      playing: owner,
      profiles: [owner, { ...profile, state: 'needs-sign-in', ownerId: owner.id }],
    });
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <MinecraftAccount api={api} instance={instance} />
        </LoadingFeedbackProvider>,
      ),
    );
    expect(text()).toContain('Playing now as Owner · Microsoft');
    expect(text()).toContain('Instance override · Ridge · Offline');
    expect(text()).toContain('Reconnect Owner online');
    expect(button('Reconnect')?.disabled).toBe(true);
    await click('Use as default');
    expect(api.selectMinecraftAccount).toHaveBeenCalledWith(profile.id);
    await act(async () => notify({ activeId: owner.id, persistent: true, profiles: [owner] }));
    expect(text()).toContain('saved account was removed');
    expect(button('Reconnect')?.disabled).toBe(false);
    await click('Reconnect');
    expect(api.beginMinecraftSignIn).toHaveBeenCalledWith(owner.id);
  }));

test('the editor can explicitly choose a verified owner and rejects a profile removed while editing', () =>
  withDesktop(async ({ root, click, text, button, window }) => {
    const { MinecraftAccount } = await import('./minecraft-account');
    const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
    const owner = {
      id: 'primary',
      name: 'Owner',
      kind: 'microsoft',
      state: 'ready',
      validUntil: Date.now() + 60000,
    } as const;
    const { api, notify } = accounts({ activeId: owner.id, persistent: true, profiles: [owner, profile] });
    await act(async () =>
      root.render(
        <LoadingFeedbackProvider label="Loading">
          <MinecraftAccount api={api} />
        </LoadingFeedbackProvider>,
      ),
    );
    await click('Edit player');
    const choose = window.document.querySelector<import('happy-dom').HTMLElement>('[role="combobox"]');
    await act(async () => choose!.click());
    const target = [...window.document.querySelectorAll<import('happy-dom').HTMLElement>('[role="option"]')].find(
      (row) => row.textContent.includes('Owner'),
    );
    await act(async () => target!.click());
    await click('Save player');
    expect(api.editMinecraftOfflineProfile).toHaveBeenCalledWith(profile.id, { name: profile.name, ownerId: owner.id });
    await click('Edit player');
    await act(async () => notify({ activeId: owner.id, persistent: true, profiles: [owner] }));
    expect(text()).toContain('This player changed.');
    expect(button('Save player')?.disabled).toBe(true);
    await click('Cancel');
    expect(button('Save player')).toBeUndefined();
  }));
