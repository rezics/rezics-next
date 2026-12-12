import { homeKindDescriptions } from '../src/features/pages/home-kind-descriptions';
import './support/ensure-document.ts';
import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { act } from 'react';
import { bundledRelease } from '@rezics/definitions/bundled';
import { HomeFeedConsumer } from '../src/features/pages/home-feed';
import { HomeFeedKindControl } from '../src/features/pages/home-feed-kind-control';
import { HomeFeedQuestionControl } from '../src/features/pages/home-feed-question-control';
import { createHomeKindChoices, homeKindChoice } from '../src/features/pages/home-feed-kinds';
import { createHomeQuestionChoices, type QuestionPointResult } from '../src/features/pages/home-feed-questions';
import {
  homeFeedHistoryState,
  homeFeedNavigationDescriptor,
  type FeedInput,
  type HomeFeedResult,
} from '../src/features/pages/home-feed-read';
import {
  homeFeedStoryPage,
  homeKindStoryPage,
  homeQuestionStoryPage,
  homeStorySpace,
} from '../src/kernel/fake/home-feed-stories';
import { m } from '../src/paraglide/messages.js';
import { locales, type Locale } from '../src/paraglide/runtime.js';
import { createReadingHistory, saveReadingEntry } from '../src/shell/reading-history';
import { renderToStaticMarkup } from 'react-dom/server';
import { selectTrigger, selectValue } from './support/select';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const question = homeQuestionStoryPage().ratingQuestions[0]!;
const kind = homeKindStoryPage().values[0]!;
const bookDescriptions = bundledRelease.types[kind.id]?.descriptions as Record<string, string> | undefined;
const result: HomeFeedResult = {
  state: 'ready',
  page: { ...homeFeedStoryPage('en', false, 'empty'), next: 'prepared-next' },
};
async function surface(locale: Locale, phone = false, size = 1, fallbackDescription = false) {
  const localeDescription = bookDescriptions?.[locale];
  if (fallbackDescription) {
    if (!bookDescriptions || localeDescription === undefined) throw new Error('Type guidance cannot exercise fallback');
    delete bookDescriptions[locale];
  }
  const browser = new Window({ url: `https://rezics.example/${locale}/`, width: phone ? 390 : 1280 });
  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    HTMLInputElement: browser.HTMLInputElement,
    Element: browser.Element,
    Node: browser.Node,
    Document: browser.Document,
    ShadowRoot: browser.ShadowRoot,
    DocumentFragment: browser.DocumentFragment,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    Event: browser.Event,
    NodeFilter: browser.NodeFilter,
    KeyboardEvent: browser.KeyboardEvent,
    FocusEvent: browser.FocusEvent,
    MouseEvent: browser.MouseEvent,
    PointerEvent: browser.PointerEvent,
    CSS: browser.CSS,
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    getComputedStyle: browser.getComputedStyle.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const require = createRequire(import.meta.url);
  const storybook = createRequire(require.resolve('storybook/test'));
  const { default: userEvent } = await import(storybook.resolve('@testing-library/user-event'));
  const user = userEvent.setup({ document: browser.document });
  const { createRoot } = await import('react-dom/client');
  const host = browser.document.createElement('div') as unknown as HTMLElement;
  browser.document.body.append(host);
  const root = createRoot(host);
  const calls: FeedInput[] = [];
  const signals: AbortSignal[] = [];
  let holdNextFeedRead = false;
  let metadata = 0;
  let fail = false;
  let held: ((result: QuestionPointResult) => void) | undefined;
  let hold = false;
  const props = {
    initial: result,
    locale,
    signedIn: true,
    origin: 'https://rezics.example',
    read: async (input: FeedInput, signal: AbortSignal) => {
      calls.push(input);
      signals.push(signal);
      if (holdNextFeedRead) {
        holdNextFeedRead = false;
        return new Promise<HomeFeedResult>((resolve) =>
          signal.addEventListener('abort', () => resolve(result), { once: true }),
        );
      }
      return result;
    },
    readKinds: async () => {
      metadata++;
      return {
        status: 'ready' as const,
        kinds: homeKindDescriptions({
          values: Array.from({ length: size }, (_, i) => ({ ...kind, id: i === 0 ? kind.id : `schema:Prepared${i}` })),
          next: null,
        }),
        asOf: '2026-11-01T00:00:00Z',
      };
    },
    readRealm: async () => {
      metadata++;
      return fail ? { status: 'denied' as const } : { status: 'ready' as const, realm: homeStorySpace };
    },
    readQuestions: async (cursor: string | undefined) => {
      metadata++;
      return {
        status: 'ready' as const,
        page: cursor
          ? homeQuestionStoryPage(cursor)
          : {
              ratingQuestions: Array.from({ length: Math.min(size, 20) }, (_, i) => ({
                ...question,
                id: `00000000-0000-7000-8000-${String(i + 1).padStart(12, '0')}`,
              })),
              next: 'prepared-question-next',
            },
      };
    },
    readQuestion: async (): Promise<QuestionPointResult> => {
      metadata++;
      if (hold)
        return new Promise((resolve) => {
          held = resolve;
        });
      return fail ? { status: 'lost', code: 'not_found' } : { status: 'ready', question };
    },
  };
  let account = 'A';
  const render = () => act(async () => root.render(<HomeFeedConsumer key={account} {...props} />));
  const options = { locale };
  const button = (name: string, within: ParentNode = host) => {
    const found = [...within.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent === name || node.getAttribute('aria-label') === name,
    );
    if (!found) throw new Error(`Missing button: ${name}`);
    return found;
  };
  const panel = () => host.querySelector<HTMLElement>('[data-home-filter-surface]')!;
  const click = async (name: string, within?: ParentNode) => act(async () => button(name, within).click());
  const filterSection = (label: string) => panel().querySelector<HTMLElement>(`section[aria-label="${label}"]`)!;
  const openOptions = async (label: string) => {
    const trigger = selectTrigger(filterSection(label));
    trigger.focus();
    await act(async () => user.keyboard('{ArrowDown}'));
    const list = browser.document.getElementById(trigger.getAttribute('aria-controls')!);
    if (!list) throw new Error(`Missing options for ${label}`);
    return [...list.querySelectorAll<HTMLElement>('[role="option"]')];
  };
  const select = async (label: string, value: string) => {
    const option = (await openOptions(label)).find((item) => item.textContent === value);
    if (!option) throw new Error(`Missing option ${value} for ${label}`);
    await act(async () => user.click(option as unknown as HTMLElement));
  };
  await render();
  return {
    browser,
    user,
    host,
    calls,
    signals,
    panel,
    button,
    click,
    filterSection,
    async optionCount(label: string) {
      const options = await openOptions(label);
      await act(async () => user.keyboard('{Escape}'));
      return options.length;
    },
    options,
    metadata: () => metadata,
    holdNextFeedRead() {
      holdNextFeedRead = true;
    },
    async open() {
      const opener = host.querySelector<HTMLButtonElement>('button[aria-controls]')!;
      opener.focus();
      await act(async () => opener.click());
      return opener;
    },
    async chooseAll() {
      await click(m.home_kinds_load({}, options));
      await select(m.home_kind_label({}, options), homeKindChoice(kind, locale).text);
      await act(async () => user.type(panel().querySelector('form input')!, homeStorySpace.address));
      // Submit the admitted address; React owns the input, lookup and subsequent explicit selection.
      await act(async () =>
        panel()
          .querySelector('form')!
          .dispatchEvent(new browser.Event('submit', { bubbles: true, cancelable: true })),
      );
      await click(m.home_realm_select({}, options));
      await click(m.home_questions_load({}, options));
      await select(m.home_question_label({}, options), question.label);
    },
    async restore(input: FeedInput) {
      browser.history.replaceState(
        homeFeedHistoryState({}, homeFeedNavigationDescriptor(input, browser.location, locale)),
        '',
        browser.location.href,
      );
      await act(async () => browser.dispatchEvent(new browser.PopStateEvent('popstate')));
    },
    async pageShow(persisted: boolean) {
      await act(async () => browser.dispatchEvent(Object.assign(new browser.Event('pageshow'), { persisted })));
    },
    fail() {
      fail = true;
    },
    hold() {
      hold = true;
    },
    release() {
      held?.({ status: 'ready', question });
    },
    async account(value: string) {
      account = value;
      await render();
    },
    async close() {
      await act(async () => root.unmount());
      if (fallbackDescription && bookDescriptions && localeDescription !== undefined)
        bookDescriptions[locale] = localeDescription;
      await browser.happyDOM.close();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

test('Home reading entries keep router history indexes without navigating the unchanged address', async () => {
  const browser = new Window({ url: 'https://rezics.example/en/' });
  const window = browser as unknown as globalThis.Window;
  const history = createReadingHistory(window);
  const events: string[] = [];
  const stop = history.subscribe(({ action }) => events.push(action.type));
  try {
    const initial = history.location.state;
    const next = homeFeedNavigationDescriptor({ stream: 'home', cursor: 'next' }, window.location, 'en');
    saveReadingEntry(window, 'push', homeFeedHistoryState(initial, next));
    expect(history.location.href).toBe('/en/');
    expect(history.location.state.__TSR_index).toBe(initial.__TSR_index + 1);
    expect(history.location.state.__TSR_key).not.toBe(initial.__TSR_key);
    expect(window.history.state).toEqual(history.location.state);
    expect(events).toEqual([]);

    saveReadingEntry(window, 'replace', homeFeedHistoryState(window.history.state, next));
    expect(history.location.state.__TSR_index).toBe(initial.__TSR_index + 1);
    expect(events).toEqual([]);

    history.push('/en/search');
    history.flush();
    expect(events).toEqual(['PUSH']);
    expect(history.location.state.__TSR_index).toBe(initial.__TSR_index + 2);
  } finally {
    stop();
    history.destroy();
    await browser.happyDOM.close();
  }
});

test('restoring a frozen Following document rereads the active selection without reloading public Home', async () => {
  const view = await surface('en');
  try {
    const homeReads = view.calls.length;
    await view.pageShow(true);
    expect(view.calls).toHaveLength(homeReads);
    await view.click(m.home_feed_following());
    const followingReads = view.calls.length;
    expect(view.calls.at(-1)).toEqual({ stream: 'following' });
    await view.pageShow(false);
    expect(view.calls).toHaveLength(followingReads);
    await view.pageShow(true);
    expect(view.calls).toHaveLength(followingReads + 1);
    expect(view.calls.at(-1)).toEqual({ stream: 'following' });
  } finally {
    await view.close();
  }
});

for (const locale of locales) {
  for (const phone of [false, true]) {
    test(`Home filters retain meaning, focus and independent removal on ${phone ? 'phone' : 'desktop'} in ${locale}`, async () => {
      const view = await surface(locale, phone, 1, locale === 'fr');
      const o = view.options;
      try {
        const before = [view.calls.length, view.metadata()];
        const opener = await view.open();
        expect([view.calls.length, view.metadata()]).toEqual(before);
        expect(view.panel().getAttribute('data-home-filter-surface')).toBe(phone ? 'sheet' : 'panel');
        expect(view.panel().contains(view.browser.document.activeElement as unknown as Node)).toBe(true);
        expect(view.panel().getAttribute('aria-modal')).toBe(phone ? 'true' : null);
        await view.chooseAll();
        expect(view.calls.at(-1)).toEqual({
          stream: 'home',
          kind: kind.id,
          realmId: homeStorySpace.realmId,
          ratingQuestionId: question.id,
        });
        if (locale === 'fr') {
          const chip = view.host.querySelector<HTMLButtonElement>('[data-home-filter-remove="kind"]');
          const descriptionId = chip?.getAttribute('aria-describedby');
          const description = descriptionId
            ? view.host.ownerDocument.getElementById(descriptionId)?.firstElementChild
            : null;
          expect(description?.getAttribute('lang')).toBe('en');
          expect(description?.textContent).toBe(bookDescriptions?.en);
          expect(selectValue(selectTrigger(view.filterSection(m.home_kind_label({}, o))))).toBe(kind.id);
        }
        const summary = view.panel().querySelector('[data-home-filter-summary]')!;
        const toolbarSummary = [...view.host.querySelectorAll('[data-home-filter-summary]')].find(
          (element) => !view.panel().contains(element),
        );
        expect(toolbarSummary).toBeDefined();
        expect(Boolean(toolbarSummary?.parentElement?.inert)).toBe(phone);
        expect(summary.textContent).toContain(homeStorySpace.title);
        const questionSection = view.filterSection(m.home_question_label({}, o));
        expect(questionSection.querySelector('details')?.textContent).toContain(m.home_question_work({}, o));
        expect(questionSection.textContent).toContain(m.home_question_help({}, o));
        const selectedRead = view.calls.length;
        await view.click(m.home_questions_next({}, o)); // Selected choice survives replacement of its directory page.
        expect(view.calls.length).toBe(selectedRead);
        expect(selectValue(selectTrigger(view.filterSection(m.home_question_label({}, o))))).toBe(question.id);
        const remove = summary.querySelector<HTMLButtonElement>('[data-home-filter-remove=realm]')!;
        remove.focus();
        await act(async () => remove.click());
        expect(view.calls.length).toBe(selectedRead + 1);
        expect(view.calls.at(-1)).toEqual({ stream: 'home', kind: kind.id, ratingQuestionId: question.id });
        expect(view.browser.document.activeElement?.getAttribute('data-home-filter-remove')).toBe('question');
        const first = view.panel().querySelector<HTMLButtonElement>('button')!;
        first.focus();
        await act(async () =>
          first.dispatchEvent(new view.browser.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })),
        );
        expect(view.panel().contains(view.browser.document.activeElement as unknown as Node)).toBe(true);
        await act(async () =>
          view.panel().dispatchEvent(new view.browser.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
        );
        expect(view.panel().hidden).toBe(true);
        expect(view.browser.document.activeElement).toBe(opener);
        expect(view.host.querySelector('[inert]')).toBeNull();
        expect(view.host.querySelector('a[href]')?.getAttribute('href')).toContain(`/${locale}/`);
      } finally {
        await view.close();
      }
    });
  }
}

test('Home filter dropdowns keep pointer and Escape handling inside their dialog on desktop and phone', async () => {
  for (const phone of [false, true]) {
    const view = await surface('en', phone);
    try {
      const opener = await view.open();
      const panel = view.panel();
      await view.click(m.home_kinds_load());
      await view.click(m.home_questions_load());
      const controls = [
        { label: m.home_kind_label(), field: 'kind', value: kind.id },
        { label: m.home_question_label(), field: 'ratingQuestionId', value: question.id },
      ];
      for (const { label, field, value } of controls) {
        const section = panel.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
        const trigger = section.querySelector<HTMLButtonElement>('[role=combobox]')!;
        const openDropdown = async () => {
          trigger.focus();
          await act(async () => view.user.keyboard('{ArrowDown}'));
          expect(trigger.getAttribute('aria-expanded')).toBe('true');
          const list = view.browser.document.getElementById(trigger.getAttribute('aria-controls')!);
          expect(list?.getAttribute('role')).toBe('listbox');
          expect(panel.contains(list as unknown as Node)).toBe(true);
          return list!;
        };
        await openDropdown();
        await act(async () => view.user.keyboard('{Escape}'));
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(panel.hidden).toBe(false);

        const list = await openDropdown();
        const option = list.querySelectorAll<HTMLElement>('[role=option]')[1]!;
        await act(async () => view.user.click(option as unknown as HTMLElement));
        expect(view.calls.at(-1)).toMatchObject({ [field]: value });
        expect(view.panel().hidden).toBe(false);
      }
      await act(async () => view.user.keyboard('{Escape}'));
      expect(panel.hidden).toBe(true);
      expect(view.browser.document.activeElement).toBe(opener);
    } finally {
      await view.close();
    }
  }
});

test('clear-all retires pending metadata and replaces once; history, cursor and account visits keep the original owner', async () => {
  const view = await surface('en', true);
  try {
    await view.open();
    await view.chooseAll();
    const admitted = { ...view.calls.at(-1)! };
    await view.click(m.search_close_filters(), view.panel());
    const more = view.button(m.library_next_page());
    more.focus();
    await act(async () => more.click());
    expect(view.browser.document.activeElement).toBe(view.host.querySelector('[data-feed-result-state]'));
    expect(view.calls.at(-1)).toEqual({ ...admitted, cursor: 'prepared-next' });
    await view.click(m.home_feed_following());
    await view.open();
    const following = { ...view.calls.at(-1)! };
    expect(following.cursor).toBeUndefined();
    view.hold();
    await view.click(m.home_question_refresh());
    const count = view.calls.length;
    await view.click(m.refinement_clear(), view.panel());
    expect(view.calls.length).toBe(count + 1);
    expect(view.calls.at(-1)).toEqual({ stream: 'following' });
    await act(async () => view.release());
    expect(view.calls.length).toBe(count + 1);
    expect(view.panel().querySelectorAll('[data-home-filter-remove]')).toHaveLength(0);
    // Back/Forward use exact descriptors and revalidate metadata, never a cached private page.
    await view.restore({ stream: 'home', kind: admitted.kind!, cursor: 'prepared-next' });
    expect(view.calls.at(-1)).toEqual({ stream: 'home', kind: admitted.kind!, cursor: 'prepared-next' });
    view.holdNextFeedRead();
    await view.restore({ stream: 'following' });
    expect(view.calls.at(-1)).toEqual({ stream: 'following' });
    const pending = view.signals.at(-1)!;
    expect(pending.aborted).toBe(false);
    await view.account('B');
    expect(pending.aborted).toBe(true);
    expect(view.panel().hidden).toBe(true);
    await view.open();
    await view.account('A-return');
    expect(view.panel().hidden).toBe(true);
  } finally {
    await view.close();
  }
});

test('failed restored choices remain explained and removable without an unfiltered feed read', async () => {
  const view = await surface('en');
  try {
    await view.open();
    await view.chooseAll();
    view.fail();
    await view.click(m.home_realm_refresh());
    expect(view.panel().textContent).toContain(m.home_feed_denied());
    const count = view.calls.length;
    await view.click(m.home_question_refresh());
    expect(view.calls.length).toBe(count);
    expect(view.panel().textContent).toContain(m.home_questions_lost());
    await view.click(m.refinement_remove({ value: question.label }), view.panel());
    expect(view.calls.length).toBe(count); // The still-denied Realm suppresses replacement.
    await view.click(m.refinement_clear(), view.panel());
    expect(view.calls.length).toBe(count + 1);
    await view.restore({ stream: 'home', ratingQuestionId: question.id });
    expect(view.calls.length).toBe(count + 1);
    expect(view.panel().textContent).toContain(m.home_filter_metadata_unavailable());
    expect(view.button(m.home_question_refresh(), view.panel())).toBeDefined();
    await view.click(m.refinement_clear(), view.panel());
    expect(view.calls.length).toBe(count + 2);
  } finally {
    await view.close();
  }
});

test('1/10/100 bounded choices project linearly and open/close/clear add no metadata reads', async () => {
  for (const size of [1, 10, 100]) {
    const view = await surface('en', false, size);
    try {
      const opener = await view.open();
      await view.chooseAll();
      expect(await view.optionCount(m.home_kind_label())).toBe(size + 1);
      expect(await view.optionCount(m.home_question_label())).toBe(Math.min(size, 20) + 1);
      const before = [view.calls.length, view.metadata()];
      await act(async () => opener.click());
      await view.open();
      expect([view.calls.length, view.metadata()]).toEqual(before);
      await view.click(m.refinement_clear(), view.panel());
      expect([view.calls.length, view.metadata()]).toEqual([before[0]! + 1, before[1]!]);
    } finally {
      await view.close();
    }
  }
});

test('kind preparation/refusal and question loading/loss retain the selected native option and retry', () => {
  for (const locale of locales) {
    const o = { locale };
    const choices = createHomeKindChoices(async () => ({ status: 'unavailable' }));
    for (const status of ['loading', 'preparing', 'denied', 'unavailable'] as const) {
      const html = renderToStaticMarkup(
        <HomeFeedKindControl
          choices={choices}
          locale={locale}
          snapshot={{ status, selected: { id: 'schema:Retained', text: 'Prepared retained type' } }}
          onSelect={() => {}}
        />,
      );
      expect(html).toContain('Prepared retained type');
      expect(html).toContain('schema:Retained');
      expect(html).toContain(
        status === 'loading'
          ? m.home_kinds_loading({}, o)
          : status === 'preparing'
            ? m.discovery_preparing({}, o)
            : status === 'denied'
              ? m.discovery_denied({}, o)
              : m.home_kinds_unavailable({}, o),
      );
    }
    const questions = createHomeQuestionChoices(
      async () => ({ status: 'unavailable', code: 'prepared' }),
      async () => ({ status: 'lost', code: 'prepared' }),
      () => {},
    );
    const html = renderToStaticMarkup(
      <HomeFeedQuestionControl
        choices={questions}
        locale={locale}
        snapshot={{ status: 'denied', selected: question, selection: 'lost' }}
      />,
    );
    expect(html).toContain(question.label);
    expect(html).toContain(m.home_questions_lost({}, o));
    expect(html).toContain(m.home_questions_retry({}, o));
  }
});
