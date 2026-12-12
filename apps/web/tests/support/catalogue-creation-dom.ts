import { act } from 'react';
import { afterAll } from 'bun:test';
import { createRequire } from 'node:module';

// The Web preload imports Base UI in beforeAll. Install this file's DOM before it captures an SSR host.
export function installCatalogueCreationDom() {
  const require = createRequire(import.meta.url);
  const { Window } = require(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));
  const window = new Window({ url: 'https://site.test/en/catalogue/new' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    location: window.location,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    scrollTo: window.scrollTo.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  afterAll(async () => {
    await window.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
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
