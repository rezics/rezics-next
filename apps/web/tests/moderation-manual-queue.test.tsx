import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement } from 'react';
import { chooseSelect } from './select-interaction';
import type { WorkbenchSearch } from '../src/moderation/workbench-queue/scope';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
const { m } = await import('../src/paraglide/messages.js');

test('manual queue entry preserves discovery return and retires with its private visit', async () => {
  const search = workbenchSearch({ realm: 'discovery-realm', directoryCursor: 'directory-frontier' });
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const browser = new Window({ url: 'https://site.test/en/moderation/workbench' });
  const restoreDomGlobals = installLayoutGlobals(browser, {
    HTMLInputElement: browser.HTMLInputElement,
    HTMLSelectElement: browser.HTMLSelectElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    ShadowRoot: browser.ShadowRoot,
    Event: browser.Event,
    NodeFilter: browser.NodeFilter,
    KeyboardEvent: browser.KeyboardEvent,
    FocusEvent: browser.FocusEvent,
    MouseEvent: browser.MouseEvent,
    PointerEvent: browser.PointerEvent,
    CSS: browser.CSS,
  });
  const { createRoot } = await import('react-dom/client');
  const { ManualModerationScope } = await import('../src/moderation/workbench-queue/manual-scope');
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const selected: WorkbenchSearch[] = [];
  let current = true;
  try {
    await act(async () =>
      root.render(
        createElement(ManualModerationScope, {
          search,
          onSearch: (value) => selected.push(value),
          isCurrent: () => current,
        }),
      ),
    );
    host.querySelector('details')!.open = true;
    const input = host.querySelector('input')!;
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!;
    const open = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(open.disabled).toBe(true);
    await act(async () => {
      Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, 'value')!.set!.call(input, '  place-exact  ');
      input.dispatchEvent(new browser.Event('input', { bubbles: true }));
    });
    await chooseSelect(trigger, m.moderation_workbench_queue_appeals());
    expect(open.disabled).toBe(false);
    const submit = () =>
      host.querySelector('form')!.dispatchEvent(new browser.Event('submit', { bubbles: true, cancelable: true }));
    await act(async () => {
      submit();
    });
    expect(selected[0]).toMatchObject({
      place: 'place-exact',
      queue: 'appeals',
      directoryCursor: 'directory-frontier',
      directoryRealm: 'discovery-realm',
    });
    const catalogue = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.moderation_manual_catalogue(),
    )!;
    await act(async () => catalogue.click());
    expect(selected[1]).toMatchObject({ scope: 'catalogue', queue: 'reports', directoryCursor: 'directory-frontier' });
    current = false;
    await act(async () => {
      submit();
      catalogue.click();
    });
    expect(selected).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    restoreDomGlobals();
  }
});
