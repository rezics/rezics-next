import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import {
  rememberBookReviewReturn,
  restoreBookReviewReturn,
  revealBookReviewReturn,
} from '../src/features/pages/subject-review-history';

const address = '/en/subjects/book/lantern-index/reviews?realm=readers&q=Lantern+%26+notes';
const destination = '/en/threads/one/lantern-notes';

function reviewWindow() {
  const browser = new Window({ url: `https://site.test${address}` });
  const window = browser as unknown as globalThis.Window & typeof globalThis;
  const { document } = window;
  const main = document.createElement('main');
  main.id = 'main-content';
  main.tabIndex = -1;
  const section = document.createElement('section');
  const heading = document.createElement('h2');
  heading.tabIndex = -1;
  section.append(heading);
  main.append(section);
  document.body.append(main);
  const link = document.createElement('a');
  link.href = destination;
  link.dataset.bookReviewReturn = '';
  section.append(link);
  window.history.replaceState({ unrelatedState: true }, '');
  const remember = (modifiers: MouseEventInit = {}) =>
    rememberBookReviewReturn(address, link, new window.MouseEvent('click', modifiers));
  const restore = (returnAddress = address) => restoreBookReviewReturn(returnAddress, section, heading);
  return { browser, window, main, section, heading, link, remember, restore };
}

test('a review composer return focuses only the addressed section without moving an active reader', async () => {
  const { browser, window, main, section, heading, link, restore } = reviewWindow();
  try {
    section.id = 'subject-community-reviews';
    main.focus();
    restore(address + '#subject-community-discussion');
    expect(window.document.activeElement).toBe(main);
    restore(address + '#' + section.id);
    expect(window.document.activeElement).toBe(heading);
    link.focus();
    restore(address + '#' + section.id);
    expect(window.document.activeElement).toBe(link);
  } finally {
    await browser.close();
  }
});

test('Book Reviews consumes the exact filtered entry and restores focus to its current title link', async () => {
  const { browser, window, main, section, link, restore } = reviewWindow();
  try {
    section.dataset.slot = 'review-list';
    section.id = 'subject-community-reviews';
    const excerpt = link.cloneNode() as HTMLAnchorElement;
    excerpt.dataset.bookReviewReturn = 'excerpt';
    section.append(excerpt);
    rememberBookReviewReturn(address, excerpt, new window.MouseEvent('click'));
    restoreBookReviewReturn(address, window.document.createElement('section'), main);
    expect(window.document.activeElement).toBe(window.document.body);
    main.focus();
    restore(address.replace('readers', 'other-realm'));
    expect(window.document.activeElement).toBe(main);

    restore();
    expect(window.document.activeElement).toBe(link);
    expect(window.history.state).toEqual({ unrelatedState: true });
    main.focus();
    restore();
    expect(window.document.activeElement).toBe(main);
  } finally {
    await browser.close();
  }
});

test('replacing a restored title in the same render keeps keyboard focus on its exact match', async () => {
  const { browser, window, section, link, remember, restore } = reviewWindow();
  try {
    section.dataset.slot = 'review-list';
    section.id = 'subject-community-reviews';
    remember();
    restore();
    const replacement = link.cloneNode() as HTMLAnchorElement;
    link.blur();
    link.replaceWith(replacement);
    await Promise.resolve();
    expect(window.document.activeElement).toBe(replacement);
  } finally {
    await browser.close();
  }
});

test('Book Reviews returns to its heading when the opening review has been withdrawn', async () => {
  const { browser, window, section, heading, link, remember, restore } = reviewWindow();
  try {
    remember();
    link.remove();
    const otherReview = window.document.createElement('a');
    otherReview.href = '/en/threads/two/another-review';
    otherReview.dataset.bookReviewReturn = '';
    section.append(otherReview);
    restore();
    expect(window.document.activeElement).toBe(heading);
    expect(window.history.state).toEqual({ unrelatedState: true });
  } finally {
    await browser.close();
  }
});

test('Book Reviews leaves deliberate focus and modified link activation alone', async () => {
  const { browser, window, main, remember, restore } = reviewWindow();
  try {
    remember({ ctrlKey: true });
    expect(window.history.state).toEqual({ unrelatedState: true });

    remember();
    const filter = window.document.createElement('input');
    main.prepend(filter);
    filter.focus();
    restore();
    expect(window.document.activeElement).toBe(filter);
    expect(window.history.state).toEqual({ unrelatedState: true });
  } finally {
    await browser.close();
  }
});

test('Book Reviews reveals the restored title only if it is still focused and covered by the shell', async () => {
  const { browser, window, heading, link, section, remember, restore } = reviewWindow();
  try {
    const nav = window.document.createElement('nav');
    nav.dataset.phoneNavigation = '';
    nav.getBoundingClientRect = () => new window.DOMRect(0, 600, 390, 60);
    section.after(nav);
    const scroll = mock(() => {});
    link.scrollIntoView = scroll;
    remember();
    expect(restore()).toBe(link);

    link.getBoundingClientRect = () => new window.DOMRect(0, 450, 100, 22);
    revealBookReviewReturn(link);
    expect(scroll).not.toHaveBeenCalled();

    link.getBoundingClientRect = () => new window.DOMRect(0, 596, 100, 22);
    revealBookReviewReturn(link);
    expect(scroll).toHaveBeenCalledTimes(1);

    heading.focus();
    revealBookReviewReturn(link);
    expect(scroll).toHaveBeenCalledTimes(1);
  } finally {
    await browser.close();
  }
});
