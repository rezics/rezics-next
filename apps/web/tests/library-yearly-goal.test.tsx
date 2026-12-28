import { formatGoalTarget, parseGoalTarget } from '../src/library/activity/statistics/yearly-goal-target';
import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { yearlyGoalSearch } from '../src/library/activity/statistics/yearly-goal-address';
import {
  YearlyGoalPage,
  type YearlyGoalCommand,
  type YearlyGoalPageApi,
  type YearlyGoalReadResult,
  type YearlyGoalSnapshot,
  type YearlyGoalWriteResult,
} from '../src/library/activity/statistics/yearly-goal-page';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, overwriteGetLocale } from '../src/paraglide/runtime.js';
import { nativeYearlyGoalSnapshot } from './yearly-goal.native-fixture';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library/goals?year=2026' });
const restoreDomGlobals = installReactGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
});
const { createRoot } = await import('react-dom/client');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => (resolve = yes));
  return { promise, resolve };
}

function nativeApi(initial: YearlyGoalSnapshot['target'] = { state: 'none', revision: null }) {
  let target = initial;
  const receipts = new Map<string, string>();
  const calls: YearlyGoalCommand[] = [];
  const order: string[] = [];
  const api: YearlyGoalPageApi = {
    async read(year) {
      order.push(`read:${year}`);
      return {
        state: 'ready',
        value: nativeYearlyGoalSnapshot(year, structuredClone(target), 'available', '9007199254740993123'),
      };
    },
    async write(command) {
      calls.push(structuredClone(command));
      order.push(`write:${command.target}`);
      const serialized = JSON.stringify(command);
      const receipt = receipts.get(command.idempotencyKey);
      if (receipt !== undefined) {
        if (receipt !== serialized) throw new Error('fixture idempotency key reused with another command');
        return { state: 'applied' };
      }
      const revision = target.state === 'unavailable' ? null : target.revision;
      if (revision !== command.expectedRevision) return { state: 'stale' };
      const next = revision === null ? '1' : (BigInt(revision) + 1n).toString();
      target =
        command.target === null
          ? { state: 'none', revision: next }
          : { state: 'set', target: command.target, revision: next };
      receipts.set(command.idempotencyKey, serialized);
      return { state: 'applied' };
    },
  };
  return { api, calls, order, target: () => target };
}

async function mountPage(api: YearlyGoalPageApi, year = 2026, viewerSubject = 'owner') {
  const restoreLocale = getLocale();
  overwriteGetLocale(() => 'en');
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<YearlyGoalPage year={year} sessionState="signed-in" viewerSubject={viewerSubject} api={api} />);
  });
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
  return {
    container,
    async render(nextYear: number, nextViewer: string, nextApi = api) {
      await act(async () => {
        root.render(
          <YearlyGoalPage year={nextYear} sessionState="signed-in" viewerSubject={nextViewer} api={nextApi} />,
        );
      });
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      });
    },
    async dispose() {
      await act(async () => root.unmount());
      container.remove();
      overwriteGetLocale(() => restoreLocale);
    },
  };
}

function expectCurrentGoal(container: HTMLElement, target: number) {
  const section = container.querySelector('section[aria-labelledby="yearly-goal-target"]')!;
  const tally = m.rw_progress_goal_tally({ completed: '9007199254740993123', target });
  expect(section.querySelector('p[tabindex="-1"]')?.textContent).toBe(String(target));
  expect(section.querySelectorAll('[data-slot="progress-row"]')).toHaveLength(1);
  expect(section.querySelector('[data-slot="progress-row"] > span:last-child')?.textContent).toBe(tally);
  expect(section.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).toBe(tally);
}

async function click(container: HTMLElement, label: string) {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  if (!button) throw new Error(`Missing button: ${label}`);
  await act(async () => {
    button.focus();
    button.click();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

async function setTargetInput(container: HTMLElement, value: string) {
  const input = container.querySelector<HTMLInputElement>('#yearly-goal-target-value');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (!input || !setter) throw new Error('Missing target input');
  setter.call(input, value);
  await act(async () => input.dispatchEvent(new window.Event('input', { bubbles: true })));
}

async function submitTarget(container: HTMLElement) {
  const form = container.querySelector<HTMLInputElement>('#yearly-goal-target-value')?.form;
  if (!form) throw new Error('Missing target form');
  await act(async () => {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

afterAll(async () => {
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('year selection accepts the native Gregorian bounds and keeps invalid addresses distinct', () => {
  expect(yearlyGoalSearch({})).toEqual({ year: undefined });
  expect(yearlyGoalSearch({ metric: 'seconds', year: '2026' })).toEqual({ year: 2026, metric: 'seconds' });
  expect(yearlyGoalSearch({ metric: ['pages'] })).toEqual({ year: undefined, metric: 'invalid' });
  for (const year of [1, 2026, 9999]) {
    expect(yearlyGoalSearch({ year })).toEqual({ year });
    expect(yearlyGoalSearch({ year: String(year) })).toEqual({ year });
  }
  for (const year of [0, 10000, -1, 1.5, '', '02026', '1e3', 'invalid', ['2026'], null])
    expect(yearlyGoalSearch({ year })).toEqual({ year: 'invalid' });
});

test('a listening target may exceed one day and must survive a full edit without rounding', () => {
  expect(parseGoalTarget('seconds', '25')).toBe(90000);
  expect(parseGoalTarget('seconds', '25:30')).toBe(91800);
  expect(parseGoalTarget('seconds', '25:30:01')).toBe(91801);
  expect(formatGoalTarget('seconds', 91801)).toBe('25:30:01');
  for (const invalid of ['0:00:00', '1:60:00', '1:00:60', '10000:00:01', '1.25'])
    expect(parseGoalTarget('seconds', invalid)).toBeUndefined();
  expect(parseGoalTarget('pages', '12500')).toBe(12500);
  expect(parseGoalTarget('books', '12500')).toBeUndefined();
});

test('all eight locales expose the goal metric, unavailable state and selected-year Insights', () => {
  const original = getLocale;
  try {
    expect(locales).toHaveLength(8);
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const html = renderToStaticMarkup(<YearlyGoalPage year={2020} sessionState="signed-in" />);
      for (const text of [m.library_yearly_goal_metric(), m.library_yearly_goal_unavailable()])
        expect(html).toContain(renderToStaticMarkup(<p>{text}</p>).slice(3, -4));
      expect(html).toContain(`href="/${locale}/library/insights?year=2020"`);
      expect(html).not.toContain('/library/history?year=');
      expect(html).toContain(`action="/${locale}/library/goals"`);
      expect(html).toContain('method="get"');
      expect(html).toContain('value="2020"');
      expect(html).not.toContain('progressbar');
      expect(html).not.toContain('name="target"');
    }
  } finally {
    overwriteGetLocale(original);
  }
});

test('year navigation respects bounds and rejects an invalid address without silently linking another year', () => {
  const first = renderToStaticMarkup(<YearlyGoalPage year={1} sessionState="signed-in" />);
  const last = renderToStaticMarkup(<YearlyGoalPage year={9999} sessionState="signed-in" />);
  expect(first).not.toContain('/goals?year=0');
  expect(first).toContain('/goals?year=2');
  expect(last).not.toContain('/goals?year=10000');
  expect(last).toContain('/goals?year=9998');
  const invalid = renderToStaticMarkup(<YearlyGoalPage sessionState="signed-in" />);
  expect(invalid).toContain('role="alert"');
  expect(invalid).toContain('aria-invalid="true"');
  expect(invalid).not.toContain('/history?year=');
});

test('retired, unresolved and signed-out sessions never present a target; sign-in retains the selected year', () => {
  for (const sessionState of ['signed-out', 'unknown', 'unavailable'] as const) {
    const html = renderToStaticMarkup(<YearlyGoalPage year={2020} sessionState={sessionState} />);
    expect(html).toContain('role="status"');
    expect(html).not.toContain('name="target"');
    expect(html).not.toContain('progressbar');
    if (sessionState === 'signed-out')
      expect(html).toContain(encodeURIComponent(`/${getLocale()}/library/goals?year=2020`));
  }
});

test('mounted owner reads native progress, sets and clears a target, and reads back each new revision', async () => {
  const native = nativeApi();
  const page = await mountPage(native.api);
  try {
    expect(native.order).toEqual(['read:2026']);
    expect(page.container.textContent).toContain(m.library_yearly_goal_target_none());
    expect(page.container.querySelector('[data-slot="progress-row"]')).toBeNull();
    expect(page.container.textContent).toContain('9007199254740993123');
    expect(page.container.querySelectorAll('a[href*="/library/history?year=2026&month="]')).toHaveLength(13);
    expect(page.container.querySelector('a[href="/en/library/insights?year=2026"]')).not.toBeNull();

    await click(page.container, m.library_yearly_goal_edit());
    expect(window.document.activeElement).toBe(page.container.querySelector('#yearly-goal-target-value'));
    await click(page.container, m.library_yearly_goal_cancel());
    expect(window.document.activeElement?.textContent).toBe(m.library_yearly_goal_edit());
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '0');
    await submitTarget(page.container);
    expect(page.container.querySelector('#yearly-goal-target-value')?.getAttribute('aria-invalid')).toBe('true');
    expect(window.document.activeElement).toBe(page.container.querySelector('#yearly-goal-target-value'));
    await setTargetInput(page.container, '12');
    expect(page.container.querySelector('#yearly-goal-target-value')?.hasAttribute('aria-invalid')).toBe(false);
    await submitTarget(page.container);
    expect(window.document.activeElement?.textContent).toBe('12');
    expectCurrentGoal(page.container, 12);
    expect(native.calls[0]).toMatchObject({
      year: 2026,
      metric: 'completed_consumption_occurrences',
      target: 12,
      expectedRevision: null,
    });
    expect(native.calls[0]!.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect(native.order).toEqual(['read:2026', 'write:12', 'read:2026']);
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '1' }));

    await click(page.container, m.library_yearly_goal_clear());
    expect(window.document.activeElement?.textContent).toBe(m.library_yearly_goal_clear());
    await click(page.container, m.library_yearly_goal_cancel());
    expect(window.document.activeElement?.textContent).toBe(m.library_yearly_goal_clear());
    await click(page.container, m.library_yearly_goal_clear());
    await click(page.container, m.library_yearly_goal_clear());
    expect(window.document.activeElement?.textContent).toContain(m.library_yearly_goal_target_none());
    expect(native.calls[1]).toMatchObject({ target: null, expectedRevision: '1' });
    expect(native.order).toEqual(['read:2026', 'write:12', 'read:2026', 'write:null', 'read:2026']);
    expect(page.container.textContent).toContain(m.library_yearly_goal_target_none());
    expect(page.container.querySelector('[data-slot="progress-row"]')).toBeNull();
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '2' }));
  } finally {
    await page.dispose();
  }
});

test('an unset goal remains editable when native summary progress is unavailable', async () => {
  const native = nativeApi();
  const api: YearlyGoalPageApi = {
    read: async (year) => {
      const result = await native.api.read(year);
      return result.state === 'ready'
        ? {
            state: 'ready',
            value: { ...result.value, progress: { state: 'unavailable', reason: 'summary_unavailable' } },
          }
        : result;
    },
    write: native.api.write,
  };
  const page = await mountPage(api);
  try {
    expect(page.container.textContent).toContain(m.library_yearly_goal_target_none());
    expect(page.container.querySelector('[data-slot="progress-row"]')).toBeNull();
    expect(page.container.textContent).toContain(m.library_diary_year_unavailable());
    expect(page.container.querySelector('input#yearly-goal-target-value')).toBeNull();
    await click(page.container, m.library_yearly_goal_edit());
    expect(page.container.querySelector('input#yearly-goal-target-value')).not.toBeNull();
    await setTargetInput(page.container, '12');
    await submitTarget(page.container);
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '1' }));
    expect(page.container.textContent).toContain(m.library_yearly_goal_saved());
    expect(page.container.querySelector('[data-slot="progress-row"]')).toBeNull();
    expect(page.container.textContent).toContain(m.library_diary_year_unavailable());
  } finally {
    await page.dispose();
  }
});

test('uncertain delivery retries the exact native command and resolves its receipt before readback', async () => {
  const native = nativeApi();
  const commands: YearlyGoalCommand[] = [];
  let first = true;
  const api: YearlyGoalPageApi = {
    read: native.api.read,
    write: async (command) => {
      commands.push(structuredClone(command));
      if (first) {
        first = false;
        expect(await native.api.write(command)).toEqual({ state: 'applied' });
        throw new TypeError('Response lost after commit');
      }
      return native.api.write(command);
    },
  };
  const page = await mountPage(api);
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '5');
    await submitTarget(page.container);
    expect(page.container.textContent).toContain(m.library_yearly_goal_uncertain());
    expect(window.document.activeElement?.textContent).toBe(m.library_yearly_goal_retry_exact());
    expect(native.order).toEqual(['read:2026', 'write:5']);
    await click(page.container, m.library_yearly_goal_retry_exact());
    expect(commands).toHaveLength(2);
    expect(commands[1]).toEqual(commands[0]);
    expect(native.order).toEqual(['read:2026', 'write:5', 'write:5', 'read:2026']);
    expect(window.document.activeElement?.textContent).toBe('5');
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '1' }));
  } finally {
    await page.dispose();
  }
});

test('a stale revision keeps the proposal until explicit refresh and review against the current revision', async () => {
  const commands: YearlyGoalCommand[] = [];
  let target: YearlyGoalSnapshot['target'] = { state: 'none', revision: null };
  let reads = 0;
  const api: YearlyGoalPageApi = {
    async read(year) {
      reads += 1;
      if (reads === 1) return { state: 'ready', value: nativeYearlyGoalSnapshot(year, target) };
      return { state: 'ready', value: nativeYearlyGoalSnapshot(year, target) };
    },
    async write(command) {
      commands.push(structuredClone(command));
      if (commands.length === 1) {
        target = { state: 'set', target: 3, revision: '7' };
        return { state: 'stale' };
      }
      expect(command.expectedRevision).toBe('7');
      target = { state: 'set', target: command.target!, revision: '8' };
      return { state: 'applied' };
    },
  };
  const page = await mountPage(api);
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '9');
    await submitTarget(page.container);
    expect(page.container.textContent).toContain(m.library_yearly_goal_stale());
    expect(page.container.textContent).not.toContain(m.library_yearly_goal_unavailable());
    expect(window.document.activeElement?.textContent).toBe(m.library_yearly_goal_refresh());
    expect(reads).toBe(1);
    await click(page.container, m.library_yearly_goal_refresh());
    expect(page.container.querySelector<HTMLInputElement>('#yearly-goal-target-value')?.value).toBe('9');
    expect(page.container.textContent).toContain(m.library_yearly_goal_review());
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '7' }));
    const refresh = [...page.container.querySelectorAll('button')].filter(
      (button) => button.textContent === m.library_yearly_goal_refresh(),
    );
    expect(refresh).toHaveLength(1);
    expect(window.document.activeElement).toBe(page.container.querySelector('#yearly-goal-target-value'));
    await submitTarget(page.container);
    expect(commands[1]).toMatchObject({ target: 9, expectedRevision: '7' });
    expect(commands[1]!.idempotencyKey).not.toBe(commands[0]!.idempotencyKey);
    expect(window.document.activeElement?.textContent).toBe('9');
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '8' }));
  } finally {
    await page.dispose();
  }
});

test('a delayed save does not reclaim focus after the reader moves to another control', async () => {
  const writing = deferred<YearlyGoalWriteResult>();
  const commands: YearlyGoalCommand[] = [];
  let reads = 0;
  let target: YearlyGoalSnapshot['target'] = { state: 'none', revision: null };
  const api: YearlyGoalPageApi = {
    async read(year) {
      reads += 1;
      return { state: 'ready', value: nativeYearlyGoalSnapshot(year, target) };
    },
    write(command) {
      commands.push(command);
      return writing.promise.then((result) => {
        if (result.state === 'applied') target = { state: 'set', target: command.target!, revision: '1' };
        return result;
      });
    },
  };
  const page = await mountPage(api);
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '6');
    await submitTarget(page.container);
    const elsewhere = page.container.querySelector<HTMLAnchorElement>('a[href="/en/library"]')!;
    await act(async () => elsewhere.focus());
    await act(async () => {
      writing.resolve({ state: 'applied' });
      await writing.promise;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    expect(reads).toBe(2);
    expect(commands).toHaveLength(1);
    expect(window.document.activeElement).toBe(elsewhere);
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '1' }));
  } finally {
    await page.dispose();
  }
});

test('year and viewer replacement retire late callbacks and the prior private target', async () => {
  const first = deferred<YearlyGoalReadResult>();
  let reads = 0;
  const api: YearlyGoalPageApi = {
    read: (year) => {
      reads += 1;
      return reads === 1
        ? first.promise
        : Promise.resolve({
            state: 'ready',
            value: nativeYearlyGoalSnapshot(year, { state: 'set', target: 7, revision: '2' }),
          });
    },
    write: async () => ({ state: 'unavailable' }),
  };
  const page = await mountPage(api, 2026, 'viewer-a');
  try {
    await page.render(2027, 'viewer-b');
    expect(page.container.textContent).toContain('7');
    await act(async () => {
      first.resolve({
        state: 'ready',
        value: nativeYearlyGoalSnapshot(2026, { state: 'set', target: 99, revision: '5' }),
      });
      await first.promise;
    });
    expect(page.container.textContent).toContain('2027');
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '2' }));
    expect(await targetDetails(page.container)).not.toContain(m.library_yearly_goal_target_revision({ revision: '5' }));
    expect(page.container.textContent).not.toContain('99');
  } finally {
    await page.dispose();
  }
});

test('same-stack double submit and retry each dispatch once without minting another intent', async () => {
  const native = nativeApi();
  const first = deferred<YearlyGoalWriteResult>();
  const second = deferred<YearlyGoalWriteResult>();
  const commands: YearlyGoalCommand[] = [];
  const api: YearlyGoalPageApi = {
    read: native.api.read,
    write: (command) => {
      commands.push(command);
      return commands.length === 1 ? first.promise : second.promise;
    },
  };
  const page = await mountPage(api);
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '8');
    const form = page.container.querySelector<HTMLFormElement>('#yearly-goal-target-value')!.form!;
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(commands).toHaveLength(1);
    expect(Object.isFrozen(commands[0])).toBe(true);
    await act(async () => {
      first.resolve({ state: 'uncertain' });
      await first.promise;
    });
    const retry = [...page.container.querySelectorAll('button')].find(
      (button) => button.textContent === m.library_yearly_goal_retry_exact(),
    )!;
    await act(async () => {
      retry.click();
      retry.click();
    });
    expect(commands).toHaveLength(2);
    expect(commands[1]).toBe(commands[0]);
    expect(native.order).toEqual(['read:2026']);
    await act(async () => {
      second.resolve({ state: 'applied' });
      await second.promise;
    });
    expect(native.order).toEqual(['read:2026', 'read:2026']);
  } finally {
    await page.dispose();
  }
});

test('acknowledgement survives failed readback; explicit refresh never resends the accepted command', async () => {
  const native = nativeApi();
  let reads = 0;
  const api: YearlyGoalPageApi = {
    read: (year) => (++reads === 2 ? Promise.reject(new TypeError('Readback failed')) : native.api.read(year)),
    write: native.api.write,
  };
  const page = await mountPage(api);
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '8');
    await submitTarget(page.container);
    expect(page.container.textContent).toContain(m.library_yearly_goal_saved());
    expect(page.container.textContent).not.toContain(m.library_yearly_goal_uncertain());
    expect(native.calls).toHaveLength(1);
    await click(page.container, m.library_yearly_goal_refresh());
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '1' }));
    expect(page.container.textContent).toContain(m.library_yearly_goal_saved());
    expect(native.calls).toHaveLength(1);
  } finally {
    await page.dispose();
  }
});

test('a denied goal readback keeps the receipt without offering another read or write', async () => {
  const native = nativeApi();
  let reads = 0;
  const page = await mountPage({
    read: async (year) => (++reads === 1 ? native.api.read(year) : { state: 'denied' as const }),
    write: native.api.write,
  });
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '8');
    await submitTarget(page.container);
    expect(page.container.textContent).toContain(m.library_yearly_goal_saved());
    expect(page.container.textContent).toContain(m.ctxw_denied());
    expect(page.container.textContent).not.toContain(m.library_yearly_goal_refresh());
    expect(page.container.textContent).not.toContain(m.library_yearly_goal_edit());
    expect(page.container.textContent).not.toContain(m.library_yearly_goal_retry_exact());
    expect(native.calls).toHaveLength(1);
    expect(reads).toBe(2);
  } finally {
    await page.dispose();
  }
});

test('source, locale and same-account reader replacement retire drafts and late write acknowledgements', async () => {
  const writing = deferred<YearlyGoalWriteResult>();
  let oldReads = 0;
  let oldWrites = 0;
  const oldApi: YearlyGoalPageApi = {
    read: async (year) => {
      oldReads += 1;
      return { state: 'ready', value: nativeYearlyGoalSnapshot(year) };
    },
    write: () => {
      oldWrites += 1;
      return writing.promise;
    },
  };
  const next = nativeApi({ state: 'set', target: 7, revision: '2' });
  const page = await mountPage(oldApi);
  try {
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '99');
    expect(page.container.querySelector<HTMLInputElement>('#yearly-goal-target-value')?.value).toBe('99');
    await submitTarget(page.container);
    const movedFocus = page.container.querySelector<HTMLAnchorElement>('a[href="/en/library"]')!;
    await act(async () => movedFocus.focus());
    await page.render(2027, 'viewer-b', next.api);
    const focusAfterReplacement = window.document.activeElement;
    expect(page.container.querySelector('#yearly-goal-target-value')).toBeNull();
    await act(async () => {
      writing.resolve({ state: 'applied' });
      await writing.promise;
    });
    expect(oldReads).toBe(1);
    expect(oldWrites).toBe(1);
    expect(window.document.activeElement).toBe(focusAfterReplacement);
    expect(await targetDetails(page.container)).toContain(m.library_yearly_goal_target_revision({ revision: '2' }));
    expect(page.container.textContent).not.toContain(m.library_yearly_goal_saved());
    expectCurrentGoal(page.container, 7);
    await click(page.container, m.library_yearly_goal_edit());
    await setTargetInput(page.container, '98');
    expect(page.container.querySelector<HTMLInputElement>('#yearly-goal-target-value')?.value).toBe('98');
    overwriteGetLocale(() => 'fr');
    await page.render(2026, 'owner', next.api);
    expect(page.container.querySelector('#yearly-goal-target-value')).toBeNull();
    expectCurrentGoal(page.container, 7);
    expect(page.container.querySelector('a[href="/fr/library/insights?year=2026"]')).not.toBeNull();
  } finally {
    await page.dispose();
  }
});

test('native actions and target limits keep denied controls out while progress zero remains a count', async () => {
  const native = nativeApi();
  const api: YearlyGoalPageApi = {
    read: async (year) => ({
      state: 'ready',
      value: nativeYearlyGoalSnapshot(year, { state: 'none', revision: null }, 'available', '0'),
    }),
    write: native.api.write,
  };
  const page = await mountPage(api);
  try {
    expect(page.container.querySelectorAll('a[href*="month="]')).toHaveLength(13);
    expect(page.container.querySelectorAll('dd')[0]?.textContent).toBe('0');
    expect(
      [...page.container.querySelectorAll('button')].some(
        (button) => button.textContent === m.library_yearly_goal_clear(),
      ),
    ).toBe(false);
    await click(page.container, m.library_yearly_goal_edit());
    for (const input of ['0', '1001', '1.5', '-1', '']) {
      await setTargetInput(page.container, input);
      await submitTarget(page.container);
      expect(page.container.textContent).toContain(m.library_yearly_goal_invalid_target());
    }
    expect(native.calls).toHaveLength(0);
    const denied = nativeYearlyGoalSnapshot(2026, { state: 'unavailable', reason: 'not_installed' });
    denied.viewer.actions.editTarget = { allowed: false, reason: 'target_unavailable' };
    denied.viewer.actions.clearTarget = { allowed: false, reason: 'target_unavailable' };
    await page.render(2026, 'owner', {
      read: async () => ({ state: 'ready', value: denied }),
      write: native.api.write,
    });
    expect(page.container.textContent).toContain(m.library_yearly_goal_target_unavailable());
    expect(page.container.querySelector('#yearly-goal-target-value')).toBeNull();
    expect(
      [...page.container.querySelectorAll('button')].some(
        (button) => button.textContent === m.library_yearly_goal_edit(),
      ),
    ).toBe(false);
  } finally {
    await page.dispose();
  }
});

async function targetDetails(root: unknown) {
  const details = await openResourceDetails(root as HTMLElement, m.library_insights_exact_details());
  const text = details.textContent;
  await closeResourceDetails(details);
  return text;
}
