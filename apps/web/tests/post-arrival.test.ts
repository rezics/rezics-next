import { expect, test } from 'bun:test';
import { beginPostArrival, nativePostArrival, type ArrivalScript } from '../src/threads/post-arrival';

function visit() {
  const location = { href: 'first', search: '?post=reply', hash: '#post-reply' };
  const history = { state: { __TSR_key: 'first' } };
  const events = new EventTarget();
  const body = {};
  const script = { isConnected: true, dataset: { reply: 'reply' }, parentElement: { contains: () => true } };
  let top = -4114;
  let hidden = false;
  let scrolls = 0;
  let frame: FrameRequestCallback | undefined;
  const target = {
    isConnected: true,
    matches: () => true,
    closest: () => hidden ? {} : null,
    getBoundingClientRect: () => ({ top, height: 50, bottom: top + 50 }),
    scrollIntoView() { scrolls++; top = 128; },
    focus() { doc.activeElement = target; },
  };
  const doc = Object.assign(new EventTarget(), {
    activeElement: body, body, currentScript: script, readyState: 'complete',
    getElementById: (id: string) => id === 'post-reply' ? target : null,
  });
  const view = {
    document: doc,
    innerHeight: 844,
    location,
    history,
    addEventListener: events.addEventListener.bind(events),
    requestAnimationFrame(callback: FrameRequestCallback) { frame = callback; return 1; },
    cancelAnimationFrame() {}, // Deliberately run an already queued frame after retirement.
  };
  return {
    target, doc, history, location,
    scrolls: () => scrolls,
    offscreen: () => { top = -4685; },
    hide: () => { hidden = true; },
    dispatch: (type: string) => events.dispatchEvent(new Event(type)),
    flush: () => frame?.(1),
    parse() {
      const { history: _history, cancelAnimationFrame: _cancel, ...scope } = view;
      new Function(...Object.keys(scope), nativePostArrival)(...Object.values(scope));
      doc.dispatchEvent(new Event('readystatechange'));
    },
    mount(live = () => true) {
      const ticket = beginPostArrival(view as unknown as Window, 'reply', script as unknown as ArrivalScript);
      ticket.verify(target as unknown as HTMLElement, live);
      return ticket;
    },
  };
}

test('a disclosed public reply arrives before hydration and corrects a later saved viewport', () => {
  const item = visit();
  item.parse();
  expect(item.doc.activeElement).toBe(item.target);
  expect(item.scrolls()).toBe(1);
  item.offscreen();
  item.dispatch('pageshow');
  item.flush();
  expect(item.scrolls()).toBe(2);
  item.mount();
  item.flush();
  expect(item.scrolls()).toBe(2);
});

test('the mounted exact post repairs a focused but offscreen target on the current entry', () => {
  const item = visit();
  item.doc.activeElement = item.target;
  item.mount();
  item.flush();
  expect(item.scrolls()).toBe(1);
  expect(item.history.state.__TSR_key).toBe('first');
  expect(item.location.hash).toBe('#post-reply');
});

test('input before hydration cancels the native frame and the mounted handoff', () => {
  const item = visit();
  item.parse();
  item.offscreen();
  item.dispatch('pageshow');
  item.dispatch('pointerdown');
  item.flush();
  expect(item.mount().current()).toBe(false);
  item.flush();
  expect(item.scrolls()).toBe(1);
});

test('no queued correction after input, replacement, retirement, hidden or withdrawn content', () => {
  for (const reason of ['wheel', 'keydown', 'touchstart', 'pagehide', 'popstate', 'new-entry', 'hidden', 'retired', 'withdrawn', 'other-focus']) {
    const item = visit();
    const ticket = item.mount(() => reason !== 'withdrawn');
    if (reason === 'new-entry') item.history.state.__TSR_key = 'next';
    else if (reason === 'hidden') item.hide();
    else if (reason === 'retired') ticket.release();
    else if (reason === 'other-focus') item.doc.activeElement = {};
    else item.dispatch(reason);
    item.flush();
    expect(item.scrolls()).toBe(0);
    expect(item.doc.activeElement).not.toBe(item.target);
  }
});
