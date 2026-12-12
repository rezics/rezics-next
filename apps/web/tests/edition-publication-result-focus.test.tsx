import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import type { EditionCommandRead } from '../src/content-editions/edition-create';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/editions/new' });
const constructors = [
  'HTMLElement',
  'HTMLInputElement',
  'HTMLButtonElement',
  'HTMLFormElement',
  'Element',
  'Node',
  'Document',
  'DocumentFragment',
  'ShadowRoot',
  'MutationObserver',
  'ResizeObserver',
  'Event',
];
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  scrollTo: window.scrollTo.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
  ...Object.fromEntries(constructors.map((key) => [key, Reflect.get(window, key)])),
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => import('../.storybook/react-start'));
mock.module('@tanstack/react-start/server', () => import('../.storybook/react-start'));

test('publication hands keyboard focus to admitted results and cancels superseded callers', async () => {
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { EditionPublicationPanel } = await import('../src/content-editions/edition-create-view');
  const { creatorId, publicationFixture, subjectId } =
    await import('../src/stories/content/editions/edition-publication-fixtures');
  const { m } = await import('../src/paraglide/messages.js');
  const { userEvent } = await import('@testing-library/user-event');
  const host = document.createElement('main');
  const outside = document.createElement('button');
  document.body.append(outside, host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-in', subject: creatorId, csrfToken: 'csrf' });
  const mount = async () => {
    await act(async () => root.render(null));
    const fixture = await publicationFixture('selection');
    fixture.controller.chooseSubject(subjectId);
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <EditionPublicationPanel api={fixture.api} controller={fixture.controller} />
        </QueryClientProvider>,
      ),
    );
    return fixture;
  };
  const button = (label: string) =>
    [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === label)!;
  const press = async (label: string) =>
    act(async () => {
      button(label).focus();
      await userEvent.keyboard('{Enter}');
    });
  const focused = () => (document.activeElement?.tagName === 'H2' ? document.activeElement.textContent : null);
  const until = async (condition: () => boolean) => {
    const deadline = Date.now() + 2000;
    while (!condition() && Date.now() < deadline)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    expect(condition()).toBe(true);
  };
  const ready = (label: string) => until(() => button(label)?.disabled === false);
  try {
    outside.focus();
    const fixture = await mount();
    expect(document.activeElement).toBe(outside);
    await press(m.rw_editions_go_to_actions());
    expect(document.activeElement?.getAttribute('aria-label')).toBe(m.edition_publication_heading());
    expect(fixture.calls.some((call) => call.method === 'POST' && call.path !== '/v1/viewerActions')).toBe(false);
    await ready(m.edition_publication_create());
    await press(m.edition_publication_create());
    await until(() => focused() === m.edition_publication_draft_heading());
    outside.focus();
    await act(async () => fixture.controller.refresh());
    expect(document.activeElement).toBe(outside);
    await press(m.edition_publication_accept_review());
    await until(() => focused() === m.edition_publication_draft_heading());
    expect(button(m.edition_publication_publish()).disabled).toBe(true);
    const confirmation = host.querySelector<HTMLElement>('[role="checkbox"]')!;
    expect(confirmation.getAttribute('aria-checked')).toBe('false');
    await act(async () => userEvent.click(confirmation));
    expect(confirmation.getAttribute('aria-checked')).toBe('true');
    expect(button(m.edition_publication_publish()).disabled).toBe(false);
    await press(m.edition_publication_publish());
    await until(() => focused() === m.edition_publication_published_heading());
    expect(fixture.calls.filter((call) => call.path.endsWith(':publish'))).toHaveLength(1);

    for (const cancel of ['focus', 'pointer', 'refresh', 'retire', 'unmount']) {
      const current = await mount();
      const pending = Promise.withResolvers<EditionCommandRead>();
      const send = current.api.command;
      current.api.command = () => pending.promise;
      await ready(m.edition_publication_create());
      await press(m.edition_publication_create());
      const result = await send(current.controller.snapshot().intent!);
      if (cancel === 'focus') outside.focus();
      if (cancel === 'pointer') document.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
      if (cancel === 'refresh') await act(async () => current.controller.refresh());
      if (cancel === 'retire') current.controller.retire();
      if (cancel === 'unmount') await act(async () => root.render(null));
      await act(async () => pending.resolve(result));
      expect(focused()).toBeNull();
      if (cancel === 'focus') expect(document.activeElement).toBe(outside);
    }
    await mount();
    await ready(m.edition_publication_create());
    await act(async () => userEvent.click(button(m.edition_publication_create())));
    await until(() => host.textContent?.includes(m.edition_publication_draft_heading()) === true);
    expect(focused()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    client.clear();
    await window.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    mock.restore();
  }
});
