import { act, createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { installLayoutGlobals } from '../support/dom-globals.ts';

export async function mountCatalogueReader() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.example/en/subjects/game/harbour-game' });
  const restoreGlobals = installLayoutGlobals(window, {
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    scrollTo: window.scrollTo.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-out' });
  const renderContent = async (content: ReactNode) => {
    await act(async () => {
      root.render(createElement(QueryClientProvider, { client }, content));
    });
  };
  const disclose = async (label: string, scope: Element = host, detail = 0) => {
    const summary = Array.from(scope.querySelectorAll('summary')).find((node) => node.textContent === label);
    if (!summary) throw new Error(`Missing disclosure: ${label}`);
    if (detail === 0) summary.focus();
    await act(async () => {
      summary.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    });
    return summary.parentElement as HTMLDetailsElement;
  };
  const click = async (label: string | HTMLButtonElement) => {
    const button =
      typeof label === 'string'
        ? Array.from(host.querySelectorAll('button')).find(
            (node) => node.getAttribute('aria-label') === label || node.textContent === label,
          )
        : label;
    if (!button) throw new Error(`Missing button: ${label}`);
    const ancestors: HTMLDetailsElement[] = [];
    for (let node = button.parentElement; node; node = node.parentElement)
      if (node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open)
        ancestors.unshift(node as HTMLDetailsElement);
    for (const details of ancestors) await disclose(details.querySelector('summary')!.textContent!, details);
    button.focus();
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    });
  };
  const close = async () => {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
    restoreGlobals();
    await window.happyDOM.close();
  };
  return { host, client, renderContent, click, disclose, close };
}
