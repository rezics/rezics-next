import './support/ensure-document';
import { expect, test } from 'bun:test';
import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import {
  beginHistoryReturnFocus,
  rememberHistoryReturnFocus,
  restoreHistoryReturnFocus,
} from '../src/shell/history-return-focus';

function historyVisit(run: (visit: ReturnType<typeof setup>) => void) {
  const visit = setup();
  try {
    run(visit);
  } finally {
    visit.cleanup();
  }
}

function setup() {
  const address = '/en';
  const entry = (key: string) => ({ state: { __TSR_key: key, __TSR_index: 0 }, publicHref: address });
  const current = entry('following-page');
  const router = {
    state: { resolvedLocation: entry('home-seed'), location: current },
    history: { location: { href: address, state: current.state } },
  } as unknown as AnyRouter;
  const list = document.createElement('section');
  const link = document.createElement('a');
  link.href = '/en/threads/thread/reading';
  list.append(link);
  document.body.append(list);
  let top = 180;
  const scroll: number[] = [];
  const original = window.scrollBy;
  window.scrollBy = ((options: ScrollToOptions) => scroll.push(options.top!)) as typeof window.scrollBy;
  link.getBoundingClientRect = () => ({ top }) as DOMRect;
  let arrival: ReturnType<typeof beginHistoryReturnFocus>;
  return {
    link,
    scroll,
    capture(patch: Partial<MouseEvent<HTMLElement>> = {}) {
      const event = { currentTarget: list, button: 0, ...patch } as MouseEvent<HTMLElement>;
      return rememberHistoryReturnFocus(router, 'home-feed', event, 'reader/first', { link, key: 'activity' });
    },
    arrive(location = current) {
      top = 1_140;
      return (arrival = beginHistoryReturnFocus(router, location, document));
    },
    staleRoute: entry('home-seed'),
    restore(owner = 'reader/first', visible = true) {
      return restoreHistoryReturnFocus(router, 'home-feed', list, owner, (id) =>
        visible && id === 'activity' ? link : undefined,
      );
    },
    state: current.state,
    cleanup() {
      arrival?.dispose();
      window.scrollBy = original;
      list.remove();
    },
  };
}

test('the same Following entry restores a surviving card and its viewport position once', () => {
  historyVisit(({ capture, arrive, restore, staleRoute, link, scroll, state }) => {
    expect(capture()).toBe(true);
    expect(arrive(staleRoute)).toBeUndefined();
    expect(arrive()).toBeDefined();
    expect(restore()).toBe(true);
    expect(document.activeElement).toBe(link);
    expect(scroll).toEqual([960]);
    expect(restore()).toBe(false);
    expect(state).toEqual({ __TSR_key: 'following-page', __TSR_index: 0 });
  });
});

test('a modified click, changed reader, missing card or new user input cannot restore a prior private activity', () => {
  for (const reason of ['modified', 'target', 'download', 'reader', 'missing', 'wheel', 'pointerdown', 'keydown']) {
    historyVisit(({ capture, arrive, restore, link, scroll }) => {
      if (reason === 'target') link.target = '_blank';
      if (reason === 'download') link.download = 'activity';
      const native = ['modified', 'target', 'download'].includes(reason);
      expect(capture({ ctrlKey: reason === 'modified' })).toBe(!native);
      arrive();
      if (['wheel', 'pointerdown', 'keydown'].includes(reason)) document.dispatchEvent(new window.Event(reason));
      restore(reason === 'reader' ? 'other-reader/first' : undefined, reason !== 'missing');
      expect(document.activeElement).not.toBe(link);
      expect(scroll).toEqual([]);
    });
  }
});
