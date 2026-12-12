import { installLayoutGlobals } from './dom-globals.ts';
import { act } from 'react';
import { afterAll } from 'bun:test';
import { createRequire } from 'node:module';

// The Web preload imports Base UI in beforeAll. Install this file's DOM before it captures an SSR host.
export function installCatalogueCreationDom() {
  const require = createRequire(import.meta.url);
  const { Window } = require('happy-dom');
  const window = new Window({ url: 'https://site.test/en/catalogue/new' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    location: window.location,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    scrollTo: window.scrollTo.bind(window),
  });
  afterAll(async () => {
    await window.happyDOM.close();
    restoreDomGlobals();
  });
  const testing = createRequire(require.resolve('storybook/test'));
  const { within } = testing('@testing-library/dom');
  const { default: userEvent } = testing('@testing-library/user-event');
  function contributor() {
    const user = userEvent.setup({ document: window.document, delay: null });
    const click = (control: HTMLElement) => act(async () => user.click(control));
    return {
      user,
      click,
      type: (input: HTMLElement, value: string) => act(async () => user.type(input, value)),
      clear: (input: HTMLElement) => act(async () => user.clear(input)),
      async choose(trigger: HTMLElement, name: string) {
        await click(trigger);
        const list = within(window.document.body).getByRole('listbox');
        await click(within(list).getByRole('option', { name }));
      },
    };
  }
  return { window, contributor };
}
