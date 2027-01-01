import { pageButton } from './support/visited-page';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach } from 'bun:test';
import { act } from 'react';
import type { BanReadState } from '../src/community/realm-bans';
import type { RealmBansControlProps } from '../src/community/realm-bans-control';

export async function banReadHarness() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/realms/one' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    location: window.location,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    HTMLFormElement: window.HTMLFormElement,
    matchMedia: window.matchMedia.bind(window),
  });

  const { createRoot } = await import('react-dom/client');
  const { RealmBansControl } = await import('../src/community/realm-bans-control');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.createElement('main');
  const outside = document.createElement('button');
  document.body.append(host, outside);
  let root: ReturnType<typeof createRoot> | undefined;
  const ready = (next: string | null): BanReadState => ({
    state: 'ready',
    page: {
      items: [{ accountId: 'visible-account', actor: null, reason: 'Visible ban', at: '2026-11-02T14:05:00Z' }],
      next,
    },
  });
  const write: RealmBansControlProps['write'] = async () => ({ ok: false, reason: 'unavailable' });
  function props(realmId: string, initial: BanReadState | undefined, read: RealmBansControlProps['read']) {
    return { realmId, initial, ready: true, read, write };
  }
  async function paint(next: RealmBansControlProps) {
    await act(async () => {
      root ??= createRoot(host);
      root.render(<RealmBansControl {...next} />);
      await Promise.resolve();
    });
  }
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => (resolve = done));
    return { promise, resolve };
  }
  function button(label: string) {
    if (label === 'next' || label === 'previous' || label === 'first') return pageButton(document, label)!;

    return [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (item) => item.textContent?.trim() === label,
    )!;
  }
  async function activate(label: string, detail = 0) {
    await act(async () => {
      const target = button(label);
      target.focus();
      if (detail) target.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
      target.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail }));
      await Promise.resolve();
    });
  }
  async function settle(read: ReturnType<typeof deferred<BanReadState>>, state: BanReadState) {
    await act(async () => {
      read.resolve(state);
      await read.promise;
    });
  }
  afterEach(() => {
    if (root) act(() => root!.unmount());
    root = undefined;
    host.replaceChildren();
  });
  afterAll(() => {
    host.remove();
    outside.remove();
    restoreDomGlobals();
    window.close();
  });
  return { window, host, outside, ready, write, props, paint, deferred, button, activate, settle, m };
}
