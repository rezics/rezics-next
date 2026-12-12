import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import type { EditionCommandRead } from '../src/content-editions/edition-create';

test('publication hands keyboard focus to admitted results and cancels superseded callers', async () => {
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
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { EditionPublicationPanel } = await import('../src/content-editions/edition-create-view');
  const { creatorId, editionId, publicationFixture, subjectId } =
    await import('../src/stories/content/editions/edition-publication-fixtures');
  const { m } = await import('../src/paraglide/messages.js');
  const { userEvent, within } = await import('storybook/test');
  const host = document.createElement('main');
  const outside = document.createElement('button');
  document.body.append(outside, host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-in', subject: creatorId, csrfToken: 'csrf' });
  const mount = async (state: 'selection' | 'draft' = 'selection') => {
    await act(async () => root.render(null));
    const fixture = await publicationFixture(state);
    if (state === 'selection') fixture.controller.chooseSubject(subjectId);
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
  try {
    outside.focus();
    const fixture = await mount();
    expect(document.activeElement).toBe(outside);
    await press(m.rw_editions_go_to_actions());
    expect(document.activeElement?.getAttribute('aria-label')).toBe(m.edition_publication_heading());
    expect(fixture.calls.some((call) => call.method === 'POST')).toBe(false);
    await press(m.edition_publication_create());
    expect(focused()).toBe(m.edition_publication_draft_heading());
    outside.focus();
    await act(async () => fixture.controller.refresh());
    expect(document.activeElement).toBe(outside);
    await press(m.edition_publication_accept_review());
    expect(focused()).toBe(m.edition_publication_draft_heading());
    expect(button(m.edition_publication_publish()).disabled).toBe(true);
    const confirmation = host.querySelector<HTMLElement>('[role="checkbox"]')!;
    expect(confirmation.getAttribute('aria-checked')).toBe('false');
    await act(async () => userEvent.click(confirmation));
    expect(confirmation.getAttribute('aria-checked')).toBe('true');
    expect(button(m.edition_publication_publish()).disabled).toBe(false);
    await press(m.edition_publication_publish());
    expect(focused()).toBe(m.edition_publication_published_heading());
    expect(fixture.calls.filter((call) => call.path.endsWith(':publish'))).toHaveLength(1);

    const saved = await mount('draft');
    saved.failPublicationRead();
    const canvas = within(host);
    await act(async () => userEvent.click(canvas.getByRole('checkbox')));
    await press(m.edition_publication_publish());
    const retained = saved.controller.snapshot();
    expect(retained.failure?.receipt?.editionId).toBe(editionId);
    const commands = () =>
      saved.calls.filter((call) => call.method === 'POST' && call.path.includes('contentEditions'));
    const before = commands();
    expect(before).toHaveLength(2);
    for (const label of [m.edition_publication_retry(), m.edition_publication_publish()]) {
      expect(canvas.queryByRole('button', { name: label })).toBeNull();
    }
    expect(canvas.queryByRole('heading', { name: m.edition_publication_published_heading() })).toBeNull();
    expect(canvas.getByRole('alert').textContent).toBe(m.edition_identity_recorded());
    await press(m.edition_publication_refresh());
    expect(saved.controller.snapshot().intent).toBe(retained.intent);
    expect(saved.controller.snapshot().failure?.receipt).toEqual(retained.failure?.receipt);
    saved.restoreRead();
    await press(m.edition_publication_refresh());
    expect(canvas.queryByRole('alert')).toBeNull();
    expect(commands()).toEqual(before);
    const published = canvas.getByRole('status', { name: m.edition_publication_published_heading() });
    const edition = saved.controller.snapshot().edition!;
    expect(published.textContent).toContain('夜の航路');
    expect(published.textContent).toContain(edition.licence);
    const details = published.querySelector('details')!;
    expect(details.open).toBe(false);
    expect([...details.querySelectorAll('dd')].map((node) => node.textContent)).toEqual([
      editionId,
      edition.targetSubjectId,
      edition.revisionId,
      edition.editionRevision,
      edition.sha256,
    ]);
    expect(canvas.getByRole('link', { name: m.edition_publication_open() }).getAttribute('href')).toBe(
      `/en/editions/${editionId}`,
    );
    expect(canvas.getByRole('link', { name: m.edition_publication_create_offer() }).getAttribute('href')).toBe(
      `/en/creator/offers/new?editionId=${editionId}`,
    );

    for (const cancel of ['focus', 'pointer', 'refresh', 'retire', 'unmount']) {
      const current = await mount();
      const pending = Promise.withResolvers<EditionCommandRead>();
      const send = current.api.command;
      current.api.command = () => pending.promise;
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
    await act(async () => userEvent.click(button(m.edition_publication_create())));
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
