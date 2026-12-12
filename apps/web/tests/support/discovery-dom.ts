import { installLayoutGlobals } from './dom-globals.ts';
import { QueryClient } from '@tanstack/react-query';
import { act } from 'react';

const { Window } = require('happy-dom');

// Each discovery or detail visit owns its viewer cache, scroll position and browser globals.
export async function mountDiscovery(path: string, scrollY = 0) {
  const window = new Window({ url: new URL(path, 'https://site.invalid').href });
  Object.defineProperty(window, 'scrollY', { get: () => scrollY });
  window.scrollTo = (_x: number, y: number) => {
    scrollY = y;
  };
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Text: window.Text,
    DOMParser: window.DOMParser,
    Range: window.Range,
    DOMRect: window.DOMRect,
    scrollTo: window.scrollTo.bind(window),
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
  });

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
      restoreDomGlobals();
    }
  }
  return { window, host, root, client, close };
}
