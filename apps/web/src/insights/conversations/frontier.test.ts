import { expect, test } from 'bun:test';
import { createMemoryHistory } from '@tanstack/react-router';
import { conversationFrontier } from './frontier';

const scope = 'reader-1:epoch-2:revision-3:en:review';
const first = '/en/insights/conversations?kind=review';
const second = 'second/+?= &';
const third = 'third/+=';
const href = (cursor: string) => first + '&' + new URLSearchParams({ cursor });

function visit(initial: string | null = null) {
  const history = createMemoryHistory({ initialEntries: [initial === null ? first : href(initial)] });
  const cursor = () => new URL(history.location.href, 'https://site.test').searchParams.get('cursor');
  const page = (next: string | null = null) => conversationFrontier(history, scope, cursor(), next);
  function move(direction: 'next' | 'previous', next: string | null = null) {
    const frontier = page(next);
    const target = direction === 'next' ? next : frontier.previous;
    if (target === undefined) throw new Error('No prior entry');
    const destination = target === null ? first : href(target);
    const stop = frontier.track(direction, destination);
    history.push(destination);
    stop?.();
  }
  return { history, cursor, page, next: (next: string) => move('next', next), previous: () => move('previous') };
}

test('Previous revisits exact opaque coordinates, with independent browser Back, Forward and branching', () => {
  const view = visit();
  expect(view.page().previous).toBeUndefined();
  view.next(second);
  expect(view.page().previous).toBeNull();
  view.next(third);
  expect(view.page().previous).toBe(second);
  view.previous();
  expect(view.cursor()).toBe(second);
  expect(view.page().previous).toBeNull();
  view.history.back();
  expect(view.cursor()).toBe(third);
  expect(view.page().previous).toBe(second);
  view.history.forward();
  expect(view.cursor()).toBe(second);
  view.history.back();
  view.next('new branch');
  expect(view.page().previous).toBe(third);
  view.previous();
  view.previous();
  view.previous();
  expect(view.history.location.href).toBe(first);
  expect(view.page().previous).toBeUndefined();
});

test('only the exact entry, coordinate and reader scope can reuse a prior page', () => {
  const view = visit(second);
  expect(view.page().previous).toBeUndefined();
  view.next(third);
  expect(view.page().previous).toBe(second);
  expect(visit(third).page().previous).toBeUndefined();
  expect(view.page().trail.page).toBeNull();
  expect(conversationFrontier(view.history, scope, second, null).previous).toBeUndefined();
  for (const replacement of ['reader-2', 'epoch-3', 'revision-4', 'de', 'discussion']) {
    expect(conversationFrontier(view.history, replacement, third, null).previous).toBeUndefined();
  }
  view.history.push(href(third));
  expect(view.page().previous).toBeUndefined();
  view.history.back();
  expect(view.page().previous).toBe(second);
  view.previous();
  expect(view.cursor()).toBe(second);
  expect(view.page().previous).toBeUndefined();
});

test('a cancelled, redirected or replaced move cannot seed a later direct entry', () => {
  const { page, history } = visit();
  const source = page(second);
  source.track('next', href(second))?.();
  history.push(href(second));
  expect(page().previous).toBeUndefined();
  expect(source.track('next', href(second))).toBeUndefined();
  page(third).track('next', href(third));
  history.push(first);
  history.push(href(third));
  expect(page().previous).toBeUndefined();
  page(second).track('next', href(second));
  history.replace(href(second));
  expect(page().previous).toBeUndefined();
});

test('even a long run of sparse windows retains at most eight prior coordinates', () => {
  const view = visit();
  for (let n = 1; n <= 12; n++) view.next('opaque-' + n);
  expect(view.page().trail.page).toBe(13);
  const jump = href('opaque-7');
  view.page().track('previous', jump, undefined, undefined, 'opaque-7');
  view.history.push(jump);
  expect(view.page().trail.page).toBe(8);
  for (let n = 6; n >= 4; n--) {
    expect(view.page().previous).toBe('opaque-' + n);
    view.previous();
  }
  expect(view.cursor()).toBe('opaque-4');
  expect(view.page().previous).toBeUndefined();
});
