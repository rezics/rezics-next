import { installReactGlobals } from './support/dom-globals.ts';
import { mock } from 'bun:test';
import { act, createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import { arcId } from '../src/stories/subjects/story-arcs/story-arc-reader-examples';
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const { StoryArcReader } = await import('../src/features/catalogue/story-arc-reader/view');

export async function ui() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: `https://site.example/en/subjects/${arcId}/harbour-arc` });
  const restoreDomGlobals = installReactGlobals(window, {
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-out' });
  const render = async (props: Parameters<typeof StoryArcReader>[0]) => {
    await act(async () =>
      root.render(createElement(QueryClientProvider, { client }, createElement(StoryArcReader, props))),
    );
  };
  const click = async (label: string | HTMLButtonElement, scope: ParentNode = host, detail = 0) => {
    const button =
      typeof label === 'string'
        ? Array.from(scope.querySelectorAll('button')).find(
            (node) => node.getAttribute('aria-label') === label || node.textContent?.trim().startsWith(label),
          )
        : label;
    if (!button) throw new Error(`Missing button: ${label}`);
    button.focus();
    await act(async () => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail })));
    return button;
  };
  const close = async () => {
    try {
      await act(async () => root.unmount());
    } finally {
      client.clear();
      host.remove();
      restoreDomGlobals();
      await window.happyDOM.close();
    }
  };
  return { host, client, render, click, close };
}
