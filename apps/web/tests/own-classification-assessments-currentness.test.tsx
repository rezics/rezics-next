import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { OwnClassificationsWorkspace } from '../src/ratings/own-classifications/page';
import { UnavailableClassificationsReader } from '../src/ratings/own-classifications/reader';
import type { OwnClassificationsRead } from '../src/ratings/own-classifications/actions';
import type { ClassificationFrontier } from '../src/ratings/own-classifications/types';
import { m } from '../src/paraglide/messages.js';
import {
  accountId,
  associationId,
  classificationRow,
  classificationsPage,
  frontier,
  subjectId,
  targetId,
} from './own-classification-assessments-fixture';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library/classification-assessments' });
const frames: FrameRequestCallback[] = [];
const restoreDomGlobals = installDomGlobals(
  {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
  },
  { preserveWritability: true },
);
afterAll(() => {
  restoreDomGlobals();
  window.happyDOM.abort();
});

test('locale and exact selected frontier replacement retire inspection, continuation callbacks and delayed focus', async () => {
  const host = window.document.createElement('div') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const page = classificationsPage(
    Array.from({ length: 20 }, (_, i) => classificationRow(i)),
    ' raw +/=%opaque ',
  );
  const next: ClassificationFrontier[] = [];
  const inspect = (index: number) => host.querySelectorAll<HTMLButtonElement>('li > button[aria-expanded]')[index]!;
  const render = (locale = 'en', address: ClassificationFrontier = frontier) =>
    root.render(
      <OwnClassificationsWorkspace
        state="ready"
        page={page}
        frontier={address}
        locale={locale}
        isCurrent={() => true}
        onRetry={async () => {}}
        onNext={(value) => next.push(value)}
      />,
    );
  try {
    await act(async () => render());
    const oldNext = [...host.querySelectorAll('button')].at(-1)!;
    await act(async () => inspect(19).click());
    expect(inspect(19).getAttribute('aria-expanded')).toBe('true');
    await act(async () => oldNext.click());
    expect(next).toEqual([{ cursor: page.next, selected: null }]);
    const retiredFocus = frames.splice(0);
    await act(async () => render('ja'));
    expect(host.querySelector('section')).toBeNull();
    await act(async () => oldNext.click());
    expect(next).toHaveLength(1);
    await act(async () => inspect(0).click());
    let focused = 0;
    host.querySelector('section')!.focus = () => {
      focused++;
    };
    retiredFocus.forEach((callback) => callback(0));
    expect(focused).toBe(0);
    await act(async () => render('ja', { cursor: 'other raw', selected: { subjectId, associationId } }));
    expect(host.querySelector('section')).toBeNull();
    expect(host.querySelector('a[href*="/concepts"]')).toBeNull();
    await act(async () => inspect(1).click());
    expect(inspect(1).getAttribute('aria-expanded')).toBe('true');
    await act(async () => [...host.querySelectorAll('button')].at(-1)!.click());
    expect(next.at(-1)).toEqual({ cursor: page.next, selected: { subjectId, associationId } });
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test('mounted unavailable admission fences late accounts and retries the original frontier once without history', async () => {
  const host = window.document.createElement('div') as HTMLElement;
  const root = createRoot(host);
  const original = { cursor: ' raw +/=%opaque ', selected: { subjectId, associationId } };
  const initial: OwnClassificationsRead = {
    state: 'unavailable',
    page: null,
    subject: accountId,
    locale: 'en',
    frontier: original,
  };
  const calls: { frontier: ClassificationFrontier; resolve: (value: OwnClassificationsRead) => void }[] = [];
  const read = (address: ClassificationFrontier) =>
    new Promise<OwnClassificationsRead>((resolve) => calls.push({ frontier: address, resolve }));
  const render = (subject = accountId) =>
    root.render(
      <UnavailableClassificationsReader
        initial={initial}
        frontier={original}
        locale="en"
        subject={subject}
        state={null}
        isCurrent={() => true}
        read={read}
      />,
    );
  const reply = (
    subject: string,
    state: Exclude<OwnClassificationsRead['state'], 'ready'> = 'unavailable',
  ): OwnClassificationsRead => ({
    ...initial,
    subject,
    state,
  });
  try {
    await act(async () => render());
    expect(calls.map((call) => call.frontier)).toEqual([original]);
    await act(async () => calls[0]!.resolve(reply(accountId)));
    const oldRetry = host.querySelector('button')!;
    await act(async () => {
      oldRetry.click();
      oldRetry.click();
    });
    expect(calls).toHaveLength(2);
    await act(async () => render('account-b'));
    expect(calls).toHaveLength(3);
    await act(async () => calls[1]!.resolve(reply(accountId, 'moved-home')));
    expect(host.textContent).not.toContain(m.own_classifications_moved({}, { locale: 'en' }));
    await act(async () => calls[2]!.resolve(reply('account-b')));
    await act(async () => oldRetry.click());
    expect(calls).toHaveLength(3);
    await act(async () => host.querySelector('button')!.click());
    expect(calls[3]!.frontier).toEqual(original);
    await act(async () => calls[3]!.resolve({ ...reply('account-b', 'moved-home'), locale: 'ja' }));
    expect(host.textContent).toContain(m.own_classifications_unavailable({}, { locale: 'en' }));
    expect(host.querySelector('a')).toBeNull();
    expect(host.textContent).not.toContain('Own-page subject');
    await act(async () => host.querySelector('button')!.click());
    await act(async () => root.unmount());
    await act(async () => calls[4]!.resolve(reply('account-b', 'moved-home')));
    expect(host.textContent).toBe('');
  } finally {
    await act(async () => root.unmount());
  }
});

test('inspection retires on source replacement and old selection callbacks cannot revive it', async () => {
  const host = window.document.createElement('div') as HTMLElement;
  const root = createRoot(host);
  const page = classificationsPage();
  let active = true;
  const render = (currentPage = page) =>
    root.render(
      <OwnClassificationsWorkspace
        state="ready"
        page={currentPage}
        frontier={frontier}
        locale="en"
        isCurrent={() => active}
        onRetry={async () => {}}
        onNext={() => {}}
      />,
    );
  try {
    await act(async () => render());
    const old = host.querySelector('button')!;
    await act(async () => old.click());
    const references = host.querySelector<HTMLDetailsElement>('section details')!;
    expect(references.open).toBe(false);
    expect(references.textContent).toContain(subjectId);
    expect(references.textContent).toContain(associationId);
    const destinations = [...host.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(destinations).toHaveLength(2);
    expect(destinations[0]).toStartWith(`/en/subjects/${subjectId}/`);
    expect(destinations[1]).toStartWith(`/en/subjects/${targetId}/`);
    await act(async () => render(classificationsPage([classificationRow()])));
    expect(host.querySelector('section')).toBeNull();
    await act(async () => old.click());
    expect(host.querySelector('section')).toBeNull();
    active = false;
    await act(async () => render());
    expect(host.textContent).not.toContain('Own-page subject');
    expect(host.querySelector('a')).toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

test('three native windows, terminal Previous, exact failed Retry and First retain supplied selection', async () => {
  const { ClassificationWindows } = await import('../src/ratings/own-classifications/window-navigation');
  const { ClassificationsReader } = await import('../src/ratings/own-classifications/reader');
  const windows = new ClassificationWindows();
  const selected = { subjectId, associationId };
  let address: ClassificationFrontier = { cursor: null, selected };
  const calls: ClassificationFrontier[] = [];
  let fail = false;
  const host = window.document.createElement('div') as HTMLElement;
  const root = createRoot(host);
  const render = () =>
    root.render(
      <ClassificationsReader
        key={JSON.stringify(address)}
        initial={{ state: 'preparing', page: null, subject: accountId, locale: 'en', frontier: address }}
        frontier={address}
        locale="en"
        subject={accountId}
        state={null}
        isCurrent={() => true}
        windows={windows}
        read={async (target) => {
          calls.push(target);
          return fail
            ? { state: 'unavailable', page: null, subject: accountId, locale: 'en', frontier: target }
            : {
                state: 'ready',
                source: 'content.classification-ballot-own-page.v1',
                page: classificationsPage(
                  target.cursor === 'two' ? [] : undefined,
                  target.cursor === null ? 'one' : target.cursor === 'one' ? 'two' : null,
                ),
                subject: accountId,
                locale: 'en',
                frontier: target,
              };
        }}
        onNext={(target) => {
          windows.stage(target, false);
          address = target;
          render();
        }}
      />,
    );
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find(
      (button) =>
        button.textContent?.trim() === label || button.getAttribute('aria-label')?.split(' · ').includes(label),
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
  };
  try {
    await act(async () => render());
    await click(m.library_window_number({ page: 2 }));
    fail = true;
    await click(m.library_window_number({ page: 3 }));
    expect(windows.path).toEqual([null, 'one']);
    expect(windows.staged).toEqual({ cursor: 'two', selected });
    fail = false;
    await click(m.own_classifications_retry());
    expect(calls.map((call) => call.cursor)).toEqual([null, 'one', 'two', 'two']);
    expect(windows.path).toEqual([null, 'one', 'two']);
    await click(m.library_window_number({ page: 2 }));
    expect(calls.at(-1)).toEqual({ cursor: 'one', selected });
    await click(m.library_window_number({ page: 1 }));
    expect(calls.at(-1)).toEqual({ cursor: null, selected });
    expect(calls).toHaveLength(6);
  } finally {
    await act(async () => root.unmount());
  }
});
