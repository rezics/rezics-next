import { createRequire } from 'node:module';
import { QueryClient } from '@tanstack/react-query';
import { act } from 'react';

const require = createRequire(import.meta.url);
const { Window } = require(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));

// Each discovery or detail visit owns its viewer cache, scroll position and browser globals.
export async function mountDiscovery(path: string, scrollY = 0) {
  const window = new Window({ url: new URL(path, 'https://site.invalid').href });
  Object.defineProperty(window, 'scrollY', { get: () => scrollY });
  window.scrollTo = (_x: number, y: number) => {
    scrollY = y;
  };
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    Text: window.Text,
    DOMParser: window.DOMParser,
    Range: window.Range,
    DOMRect: window.DOMRect,
    scrollTo: window.scrollTo.bind(window),
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  async function close() {
    try {
      await act(async () => root.unmount());
      client.clear();
      await window.happyDOM.close();
    } finally {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  }
  return { window, host, root, client, close };
}
