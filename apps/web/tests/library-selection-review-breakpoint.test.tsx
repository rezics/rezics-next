import { selectTrigger, selectValue, chooseSelect } from './support/select';
import { expect, test } from 'bun:test';
import { act, createElement, useRef, useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { SelectionReviewView } from '../src/library/selection-review-view';
import { m } from '../src/paraglide/messages.js';

const { Window } = await import('happy-dom');
const { useIsMobile } = await import('@rezics/ui/hooks/use-mobile');

test('selection review hydrates to a phone sheet, crosses to Base UI dialog and restores its current opener', async () => {
  const browser = new Window({ url: 'https://site.test/en/library', width: 390, height: 844 });
  let width = 390;
  const mediaQueries: MediaQueryList[] = [];
  Object.defineProperty(browser, 'innerWidth', { configurable: true, get: () => width });
  const nativeMatchMedia = browser.matchMedia.bind(browser);
  browser.matchMedia = (query) => {
    const current = nativeMatchMedia(query);
    mediaQueries.push(current);
    return current;
  };

  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    ShadowRoot: browser.ShadowRoot,
    Document: browser.Document,
    NodeFilter: browser.NodeFilter,
    HTMLInputElement: browser.HTMLInputElement,
    HTMLSelectElement: browser.HTMLSelectElement,
    Element: browser.Element,
    Node: browser.Node,
    DocumentFragment: browser.DocumentFragment,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));

  let previews = 0;
  function Harness() {
    const [open, setOpen] = useState(true);
    const [status, setStatus] = useState('reading');
    const launcher = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={launcher} type="button" onClick={() => setOpen(true)}>
          Review selection
        </button>
        <output data-mobile={useIsMobile() ? 'true' : 'false'} />
        <SelectionReviewView
          open={open}
          onOpenChange={setOpen}
          items={[
            { subjectId: 'subject-1', title: 'Current work' },
            { subjectId: 'subject-2', title: 'Current volume' },
          ]}
          statusChoices={[
            { id: 'reading', label: { text: 'Reading', lang: 'en' } },
            { id: 'paused', label: { text: 'Paused', lang: 'en' } },
          ]}
          statusValue={status}
          statusAllowed
          statusBlocked={false}
          pending={false}
          hydrated
          episodeKey="selected-set-1"
          onStatusChange={setStatus}
          onReviewStatus={() => previews++}
          launcher={launcher}
          isCurrent={() => true}
        />
      </>
    );
  }

  const host = browser.document.createElement('main');
  host.innerHTML = renderToString(createElement(Harness));
  browser.document.body.append(host);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  let root: Root | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(host, createElement(Harness));
    });
    expect(host.querySelector('output')?.getAttribute('data-mobile')).toBe('true');
    expect(browser.document.querySelector('[data-slot="drawer-popup"]')).not.toBeNull();
    expect(browser.document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    const first = browser.document.querySelector('[data-selection-review-entry="subject-1"]');
    expect(first?.textContent).toContain('Current work');
    const identity = first?.querySelector('code');
    expect(identity?.hidden).toBe(true);
    const disclose = [...browser.document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.library_selection_show_ids(),
    );
    await act(async () => disclose?.click());
    expect(identity?.hidden).toBe(false);
    expect(identity?.textContent).toBe('subject-1');
    const choice = selectTrigger(browser.document);
    choice.focus();
    await chooseSelect(choice, 'Paused');
    expect(selectValue(choice)).toBe('paused');

    await act(async () => {
      width = 1024;
      for (const mediaQuery of mediaQueries) mediaQuery.dispatchEvent(new browser.Event('change'));
    });
    expect(host.querySelector('output')?.getAttribute('data-mobile')).toBe('false');
    expect(browser.document.querySelector('[data-slot="dialog-content"]')).not.toBeNull();
    expect(browser.document.querySelector('[data-slot="drawer-popup"]')).toBeNull();
    expect(browser.document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(browser.document.querySelector('[data-selection-review-entry="subject-1"] code')).toBe(identity);
    expect(identity?.hidden).toBe(false);
    expect(selectTrigger(browser.document)).toBe(choice);
    expect(selectValue(choice)).toBe('paused');
    expect(browser.document.activeElement).toBe(choice);
    expect(browser.document.querySelectorAll('[data-selection-review-entry]')).toHaveLength(2);

    await act(async () => {
      width = 390;
      for (const mediaQuery of mediaQueries) mediaQuery.dispatchEvent(new browser.Event('change'));
    });
    expect(browser.document.querySelector('[data-slot="dialog-content"]')).toBeNull();
    expect(browser.document.querySelector('[data-slot="drawer-popup"]')).not.toBeNull();
    expect(browser.document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(browser.document.querySelector('[data-selection-review-entry="subject-1"] code')).toBe(identity);
    expect(identity?.hidden).toBe(false);
    expect(selectTrigger(browser.document)).toBe(choice);
    expect(selectValue(choice)).toBe('paused');
    expect(browser.document.activeElement).toBe(choice);
    expect(browser.document.querySelectorAll('[data-selection-review-entry]')).toHaveLength(2);

    const close = [...browser.document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.library_entry_reading_close(),
    );
    expect(close).toBeDefined();
    await act(async () => close?.click());
    await act(
      async () =>
        new Promise<void>((resolve) =>
          browser.requestAnimationFrame(() => browser.requestAnimationFrame(() => resolve())),
        ),
    );
    expect(browser.document.activeElement).toBe(host.querySelector('button'));
    expect(previews).toBe(0);
    expect(browser.document.querySelector('[data-slot="dialog-content"]')).toBeNull();
  } finally {
    if (root) await act(async () => root?.unmount());
    await browser.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
