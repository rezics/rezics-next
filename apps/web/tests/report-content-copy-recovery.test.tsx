import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, type ComponentProps } from 'react';
import * as start from '../.storybook/react-start';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/threads/one/reading' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  Event: window.Event,
  KeyboardEvent: window.KeyboardEvent,
  matchMedia: window.matchMedia.bind(window),
});

const writes: { url: string; resolve: () => void; reject: (error: Error) => void }[] = [];
Object.defineProperty(window.navigator, 'clipboard', {
  configurable: true,
  value: {
    writeText(url: string) {
      let resolve!: () => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<void>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      writes.push({ url, resolve, reject });
      return promise;
    },
  },
});

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/report/actions', () => ({
  sendReport: async () => {
    throw new Error('unexpected report');
  },
}));

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { sessionQuery } = await import('../src/session/query');
const { ResourceMoreActions } = await import('../src/report/content-actions');
const { m } = await import('../src/paraglide/messages.js');
type Props = ComponentProps<typeof ResourceMoreActions>;
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: InstanceType<typeof QueryClient>;
let props: Props;

function item(label: string) {
  const node = [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].find(
    (candidate) => candidate.textContent?.trim() === label || candidate.getAttribute('aria-label') === label,
  );
  expect(node).toBeDefined();
  return node!;
}

async function click(label: string) {
  await act(async () => {
    item(label).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function copy() {
  await click(m.report_more());
  await click(m.report_copy());
}

async function keyboardCopy() {
  await click(m.report_more());
  await act(async () => {
    const copyItem = item(m.report_copy());
    copyItem.focus();
    copyItem.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function nextFrame() {
  await act(async () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
}

async function paint(patch: Partial<Props> = {}) {
  props = { ...props, ...patch };
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ResourceMoreActions {...props} />
      </QueryClientProvider>,
    );
  });
}

beforeEach(async () => {
  writes.length = 0;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader', csrfToken: 'csrf' });
  props = {
    target: { kind: 'post', id: 'post-one' },
    revisionId: 'revision-one',
    verification: { sitekey: 'copy-test-key', scriptUrl: 'https://turnstile.test/copy.js' },
  };
  root = createRoot(host);
  await paint();
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  host.replaceChildren();
});

afterAll(() => {
  window.happyDOM.abort();
  restoreDomGlobals();
});

test('a repeated action names the visible item before and after admission without using share metadata', async () => {
  await paint({
    waitingForReader: true,
    labels: { moreActions: 'Weitere Aktionen', report: 'Melden' },
    contentTitle: '  Eine Geschichte  ',
    shareTitle: 'Unshown share text',
  });
  const trigger = () => host.querySelector<HTMLButtonElement>('[data-slot="content-action-trigger"]')!;
  expect(trigger().disabled).toBe(true);
  expect(trigger().getAttribute('aria-label')).toBe('Weitere Aktionen: Eine Geschichte');
  await paint({ waitingForReader: false });
  expect(trigger().disabled).toBe(false);
  expect(trigger().getAttribute('aria-label')).toBe('Weitere Aktionen: Eine Geschichte');
  await paint({ contentTitle: '  ' });
  expect(trigger().getAttribute('aria-label')).toBe('Weitere Aktionen');
});

test('the real keyboard menu keeps denied-copy recovery focused through close and consumes it once', async () => {
  const url = 'https://site.test/en/threads/one/reading#post-post-one';
  await keyboardCopy();
  expect(writes[0]?.url).toBe(url);
  const requestFrame = globalThis.requestAnimationFrame;
  const frames: FrameRequestCallback[] = [];
  let focusCalls = 0;
  globalThis.requestAnimationFrame = (callback) => {
    frames.push(callback);
    return frames.length;
  };
  try {
    await act(async () => writes[0]!.reject(new Error('NotAllowedError')));
    const field = host.querySelector<HTMLTextAreaElement>('textarea[readonly]')!;
    const focus = field.focus.bind(field);
    field.focus = () => {
      focusCalls += 1;
      focus();
    };
    expect(frames).toHaveLength(1);
    await act(async () => {
      frames[0]!(0);
      frames[0]!(0);
    });
  } finally {
    globalThis.requestAnimationFrame = requestFrame;
  }
  const field = host.querySelector<HTMLTextAreaElement>('textarea[readonly]')!;
  expect(focusCalls).toBe(1);
  expect(field.value).toBe(url);
  expect(field.readOnly).toBe(true);
  expect(document.querySelector(`label[for="${field.id}"]`)?.textContent).toBe(m.report_copy_recovery_link_label());
  expect(document.activeElement).toBe(field);
  expect(field.selectionStart).toBe(0);
  expect(field.selectionEnd).toBe(url.length);
  await click(m.report_copy_recovery_close());
  expect(host.querySelector('textarea[readonly]')).toBeNull();
  expect(document.activeElement?.getAttribute('aria-label')).toBe(m.report_more());

  await copy();
  await act(async () => writes[1]!.resolve());
  expect(host.querySelector('[role="status"]')?.textContent).toBe(m.report_copy_success());
  expect(host.querySelector('textarea[readonly]')).toBeNull();
});

test('later focus movement cancels delayed keyboard focus while preserving explicit selection', async () => {
  await keyboardCopy();
  await act(async () => writes[0]!.reject(new Error('Denied')));
  const field = host.querySelector<HTMLTextAreaElement>('textarea[readonly]')!;
  const elsewhere = document.createElement('button');
  host.append(elsewhere);
  elsewhere.focus();
  await nextFrame();
  expect(field.value).toBe('https://site.test/en/threads/one/reading#post-post-one');
  expect(document.activeElement).toBe(elsewhere);
  field.focus();
  expect(field.selectionEnd).toBe(field.value.length);
});

test('pointer copy keeps denied recovery inline until the field is explicitly focused', async () => {
  await copy();
  await act(async () => writes[0]!.reject(new Error('Denied')));
  await nextFrame();
  const field = host.querySelector<HTMLTextAreaElement>('textarea[readonly]')!;
  expect(field).toBeDefined();
  expect(document.activeElement).not.toBe(field);
  field.focus();
  expect(field.selectionStart).toBe(0);
  expect(field.selectionEnd).toBe(field.value.length);
});

test('session ABA and target replacement retire old and late denied destinations', async () => {
  await keyboardCopy();
  await act(async () => writes[0]!.reject(new Error('Denied')));
  expect(host.querySelector<HTMLTextAreaElement>('textarea[readonly]')?.value).toBe(
    'https://site.test/en/threads/one/reading#post-post-one',
  );
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader-two', csrfToken: 'csrf-two' });
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader', csrfToken: 'csrf' });
  });
  await nextFrame();
  expect(host.querySelector('textarea[readonly]')).toBeNull();

  await keyboardCopy();
  await paint({ target: { kind: 'post', id: 'post-two' } });
  await act(async () => writes[1]!.reject(new Error('Late denial')));
  expect(host.querySelector('textarea[readonly], [role="status"]')).toBeNull();
});
