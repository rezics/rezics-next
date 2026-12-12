import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement } from 'react';
import * as start from '../.storybook/react-start';
import {
  completedBookPositions,
  type CollectionViewerFact,
  type CollectionViewerMember,
} from '../src/library/collection-viewer/model';

function member(id: string, type = 'schema:Book', displayedId = 'book'): CollectionViewerMember {
  return {
    id,
    subjectId: 'book',
    subject: { id: displayedId, type, types: [type], label: 'Title', cover: null },
  };
}

const positive = {
  state: 'present',
  entryState: 'finished',
  incarnationId: null,
  revision: 4,
  bookCompleted: true,
} as const;
const uncertain = { state: 'present', entryState: 'completed', incarnationId: null, revision: 3 } as const;
function fact(rowKey: string, entry: CollectionViewerFact['entry'] = positive): CollectionViewerFact {
  return { rowKey, subjectId: 'book', entry, vote: { state: 'unavailable', reason: 'scope' } };
}

test('only uniquely bound, explicitly finished Books and Editions are hidden at their original positions', () => {
  const members = [
    member('first'),
    member('unknown'),
    member('duplicate'),
    member('film', 'schema:Movie'),
    member('changed', 'schema:Book', 'replacement'),
    member('edition', 'bf:Instance'),
    { ...member('missing-view'), subject: null },
  ];
  const rows = [
    fact('first'),
    fact('unknown', uncertain),
    fact('duplicate'),
    fact('duplicate'),
    fact('film'),
    fact('changed'),
    fact('edition'),
    fact('missing-view'),
  ];
  expect([...completedBookPositions({ state: 'current', question: null, rows }, members)]).toEqual([0, 5]);
  expect([...completedBookPositions({ state: 'unavailable' }, members)]).toEqual([]);
  expect([...completedBookPositions({ state: 'withheld' }, members)]).toEqual([]);
});

test('the mounted finished-books switch keeps numbering and resets with the current page observation', async () => {
  mock.module('@tanstack/react-start', () => start);
  mock.module('@tanstack/react-start/server', () => start);
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://rezics.com/en/collections/list' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    scrollTo: window.scrollTo.bind(window),
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLFormElement: window.HTMLFormElement,
    Document: window.Document,
    ShadowRoot: window.ShadowRoot,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    KeyboardEvent: window.KeyboardEvent,
    FocusEvent: window.FocusEvent,
    NodeFilter: window.NodeFilter,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { within } = await import('@testing-library/dom');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document });
  const { createRoot } = await import('react-dom/client');
  const { CollectionReadMembers } = await import('../src/library/collection-reading');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const members = [
    { ...member('first'), subject: { ...member('first').subject!, label: 'Finished book' } },
    { ...member('second'), subject: { ...member('second').subject!, label: 'Visible book' } },
  ];
  const rows = [fact('first'), fact('second', uncertain)];
  const render = async (returnSource: object, evidence: readonly CollectionViewerFact[] = rows) => {
    await act(async () => {
      root.render(
        createElement(CollectionReadMembers, {
          members,
          pageKey: 'same-address',
          returnSource,
          viewerProjection: { state: 'current', question: null, rows: evidence },
          onCopy: () => {},
        }),
      );
    });
  };
  const toggle = () => within(host).getByRole('checkbox', { name: m.library_collection_hide_finished_books() });
  try {
    const observation = {};
    await render(observation);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(host.textContent).toContain('Finished book');
    await act(async () => user.click(toggle()));
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(host.textContent).not.toContain('Finished book');
    expect(host.textContent).toContain('Visible book');
    expect(host.textContent).toContain(m.library_collection_position_on_page({ position: 2 }));
    expect(document.activeElement).toBe(toggle());
    await act(async () => user.keyboard(' '));
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(host.textContent).toContain('Finished book');
    await act(async () => user.click(within(host).getByText(m.library_collection_hide_finished_books())));
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(host.textContent).not.toContain('Finished book');
    await render(observation, [...rows]);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(host.textContent).toContain('Finished book');
  } finally {
    await act(() => root.unmount());
    await window.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    mock.restore();
  }
});
