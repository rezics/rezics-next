import type { QueryClient } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import { act, type ReactNode } from 'react';
import { sessionQueryKey, signedOutSession } from '../src/reader/lifetime/contract';

/** The public document does not grant Library operations. Observe a prepared visitor in the mounted reader. */
export async function visitorLibraryMarkup(
  tree: ReactNode,
  client: QueryClient,
  path: string,
  admitted: readonly string[],
) {
  const browser = new Window({ url: new URL(path, 'https://rezics.invalid').href });
  const globals = {
    window: browser,
    document: browser.document,
    location: browser.location,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLAnchorElement: browser.HTMLAnchorElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    Element: browser.Element,
    Node: browser.Node,
    NodeFilter: browser.NodeFilter,
    Document: browser.Document,
    DocumentFragment: browser.DocumentFragment,
    ShadowRoot: browser.ShadowRoot,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    scrollTo: browser.scrollTo.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    for (const [key, value] of Object.entries(globals))
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    client.setQueryData(sessionQueryKey, signedOutSession);
    client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted });
    const { createRoot } = await import('react-dom/client');
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    try {
      await act(async () => root.render(tree));
      return host.innerHTML;
    } finally {
      await act(async () => root.unmount());
    }
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await browser.happyDOM.close();
  }
}
