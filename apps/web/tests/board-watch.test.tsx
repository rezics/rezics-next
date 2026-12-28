import { afterAll, afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { act, StrictMode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { viewerExposureQuery } from '../src/kernel/viewer-exposure';
import { browserObservation } from '../src/reader/lifetime/index';
import { sessionQueryKey } from '../src/reader/lifetime';
import { createRoot, type Root } from 'react-dom/client';
import { m } from '../src/paraglide/messages.js';
import { setLocale } from '../src/paraglide/runtime.js';
import { BoardWatchControl, type BoardWatchControlProps } from '../src/threads/board-watch/control';
import type {
  BoardWatchCommand,
  BoardWatchNative,
  BoardWatchPage,
  BoardWatchReadRequest,
} from '../src/threads/board-watch/contract';

const { Window } = await import('happy-dom');
const realm = '01900000-0000-7000-8000-000000000001';
const otherRealm = '01900000-0000-7000-8000-000000000002';
const discussions = `/en/realms/${realm}/discussions?sort=active`;
const browser = new Window({ url: `https://site.test${discussions}` });
const originalGlobals = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
  window: browser,
  document: browser.document,
  navigator: browser.navigator,
  HTMLElement: browser.HTMLElement,
  HTMLButtonElement: browser.HTMLButtonElement,
  MouseEvent: browser.MouseEvent,
  Node: browser.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
})) {
  originalGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}

const page = (
  boardId: string,
  watching: boolean,
  revision: number,
  advice: 'available' | 'denied' = 'available',
): BoardWatchPage => ({
  boardId,
  accountId: 'reader-a',
  viewer: { state: 'current', watching, revision },
  actions: {
    watch: watching ? 'not-applicable' : advice,
    unwatch: watching ? advice : 'not-applicable',
    replace: watching ? advice : 'not-applicable',
  },
  source: { epoch: 1, position: String(revision + 10) },
});

const baseline: Omit<BoardWatchControlProps, 'native'> = {
  boardId: realm,
  returnTo: `${discussions}&cursor=return-here`,
  session: { state: 'signed-in', subject: 'reader-a', csrfToken: 'csrf-original' },
  authority: { key: 'realm-visit-a', isCurrent: () => true },
};

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;
let release: () => void;

function admission(allowed: boolean) {
  const reader = browserObservation(client).getSnapshot();
  if (reader.state !== 'signed-in') throw new Error('Missing signed-in reader');
  client.setQueryData(viewerExposureQuery(reader.observation).queryKey, {
    subject: reader.observation.subject,
    admitted: allowed ? ['realm.discussion_classifications'] : [],
  });
}

function render(props: BoardWatchControlProps, strict = false) {
  const control = (
    <QueryClientProvider client={client}>
      <BoardWatchControl {...props} />
    </QueryClientProvider>
  );
  act(() => root.render(strict ? <StrictMode>{control}</StrictMode> : control));
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function button(label: string) {
  return [...host.querySelectorAll('button')].find(
    (item) => item.textContent === label || item.getAttribute('aria-label') === label,
  );
}

async function click(label: string) {
  const target = button(label);
  expect(target).toBeDefined();
  await act(async () => {
    target!.dispatchEvent(new browser.MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
}

beforeEach(() => {
  setLocale('en', { reload: false });
  client = new QueryClient();
  client.setQueryData(sessionQueryKey, baseline.session);
  release = browserObservation(client).subscribe(() => {});
  admission(true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  release();
  client.clear();
  host.remove();
});

afterAll(() => {
  browser.happyDOM.abort();
  for (const [key, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('switching from the whole Realm preserves the exact option across a lost response and retires it on navigation', async () => {
  const choice = { choiceId: 'f43862c5-34e9-4a68-9ada-69246d34a95e', policyRevision: 4 };
  const commands: BoardWatchCommand[] = [];
  let selected = false;
  const native: BoardWatchNative = {
    async read() {
      const current = page(realm, true, selected ? 9 : 8);
      const viewer = selected
        ? {
            ...current.viewer,
            scope: {
              choices: [{ choiceId: choice.choiceId, fieldName: 'Topic', name: 'Releases' }],
              policyRevision: choice.policyRevision,
              incomplete: false,
            },
          }
        : current.viewer;
      return { kind: 'current', page: { ...current, viewer } };
    },
    async set(command) {
      commands.push(command);
      if (commands.length === 1) return { kind: 'unknown' };
      selected = true;
      return { kind: 'acknowledged', watching: true, revision: 9 };
    },
  };
  render({ ...baseline, native, choice });
  await settle();
  await click(m.board_watch_replace_choice());
  await click(m.board_watch_retry_exact());
  expect(commands[0]).toMatchObject({
    watching: true,
    replace: true,
    selection: { choiceIds: [choice.choiceId], policyRevision: choice.policyRevision },
    expectedRevision: 8,
  });
  expect(commands[1]).toEqual(commands[0]);
  expect(host.textContent).toContain('Releases');
  expect(button(m.board_watch_replace_choice())).toBeUndefined();
  render({ ...baseline, native });
  await settle();
  await click(m.board_watch_replace_place());
  expect(commands[2]).toMatchObject({ watching: true, replace: true, expectedRevision: 9 });
  expect(commands[2]).not.toHaveProperty('selection');
});

test('add and remove one option independently, retaining exact retry operands and protecting a partial selection', async () => {
  const bugs = { choiceId: crypto.randomUUID(), fieldName: 'Section', name: 'Bugs' };
  const releases = { choiceId: crypto.randomUUID(), fieldName: 'Topic', name: 'Releases' };
  const commands: BoardWatchCommand[] = [];
  const choice = { choiceId: releases.choiceId, policyRevision: 4 };
  let scope = { choices: [bugs], policyRevision: 4, incomplete: false };
  let revision = 2;
  const native: BoardWatchNative = {
    async read() {
      const current = page(realm, true, revision);
      return { kind: 'current', page: { ...current, viewer: { ...current.viewer, scope } } };
    },
    async set(command) {
      commands.push(command);
      if (commands.length === 1) return { kind: 'unknown' };
      scope = {
        ...scope,
        choices: [bugs, releases].filter((item) => command.selection?.choiceIds.includes(item.choiceId)),
      };
      return { kind: 'acknowledged', watching: true, revision: ++revision };
    },
  };
  render({ ...baseline, native, choice });
  await settle();
  await click(m.board_watch_add_choice());
  await click(m.board_watch_retry_exact());
  expect(commands[0]).toMatchObject({
    replace: true,
    expectedRevision: 2,
    selection: { choiceIds: [bugs.choiceId, releases.choiceId].sort(), policyRevision: 4 },
  });
  expect(commands[1]).toEqual(commands[0]);
  expect(button(m.board_watch_add_choice())).toBeUndefined();
  await click(m.board_watch_remove_choice({ field: bugs.fieldName, name: bugs.name }));
  expect(commands[2]).toMatchObject({
    replace: true,
    expectedRevision: 3,
    selection: { choiceIds: [releases.choiceId], policyRevision: 4 },
  });
  scope = { ...scope, choices: [bugs], incomplete: true };
  render({ ...baseline, native, choice, authority: { ...baseline.authority, key: 'reopened' } });
  await settle();
  expect(host.textContent).toContain(m.board_watch_scope_partial());
  expect(button(m.board_watch_add_choice())).toBeUndefined();
  expect(button(m.board_watch_replace_choice())).toBeDefined();
  expect(button(m.board_watch_stop())).toBeDefined();
});

test('repair keeps all listed choices in one replacement and retries the reviewed set after another read', async () => {
  const bugs = { choiceId: crypto.randomUUID(), fieldName: 'Topic', name: 'Bugs' };
  const releases = { choiceId: crypto.randomUUID(), fieldName: 'Topic', name: 'Releases' };
  const choice = { choiceId: crypto.randomUUID(), policyRevision: 4 };
  const commands: BoardWatchCommand[] = [];
  let scope = { choices: [bugs, releases], policyRevision: 4, incomplete: true };
  let revision = 7;
  const native: BoardWatchNative = {
    async read() {
      const current = page(realm, true, revision);
      return { kind: 'current', page: { ...current, viewer: { ...current.viewer, scope } } };
    },
    async set(command) {
      commands.push(command);
      if (commands.length === 1) return { kind: 'unknown' };
      return { kind: 'acknowledged', watching: true, revision: 8 };
    },
  };
  render({ ...baseline, native, choice });
  await settle();
  await click(m.board_watch_keep_listed());
  expect(host.textContent).toContain(m.board_watch_keep_warning());
  await click(m.action_cancel());
  await click(m.board_watch_keep_listed());
  act(() => admission(false));
  expect(button(m.board_watch_keep_confirm())).toBeUndefined();
  expect(host.textContent).not.toContain(bugs.name);
  expect(button(m.board_watch_stop())).toBeDefined();
  act(() => admission(true));
  await click(m.board_watch_check_again());
  expect(commands).toHaveLength(0);
  await click(m.board_watch_keep_listed());
  await click(m.board_watch_keep_confirm());
  expect(commands[0]).toMatchObject({
    watching: true,
    replace: true,
    expectedRevision: 7,
    selection: { choiceIds: [bugs.choiceId, releases.choiceId].sort(), policyRevision: 4 },
  });
  scope = { ...scope, choices: [releases] };
  revision = 9;
  await click(m.board_watch_check_again());
  expect(host.textContent).toContain(m.board_watch_keep_request());
  expect(button(m.board_watch_keep_listed())).toBeUndefined();
  await click(m.board_watch_retry_exact());
  expect(commands).toHaveLength(2);
  expect(commands[1]).toBe(commands[0]);
  expect(host.textContent).toContain(m.board_watch_choice_current({ field: releases.fieldName, name: releases.name }));
  expect(host.textContent).not.toContain(bugs.name);
});

test('losing choice access while saving hides names and fences exact retry without dropping the original change', async () => {
  const bugs = { choiceId: crypto.randomUUID(), fieldName: 'Topic', name: 'Bugs' };
  const releases = { choiceId: crypto.randomUUID(), fieldName: 'Topic', name: 'Releases' };
  const commands: BoardWatchCommand[] = [];
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => (finish = resolve));
  const current = page(realm, true, 7);
  const scope = { choices: [bugs, releases], policyRevision: 4, incomplete: false };
  const native: BoardWatchNative = {
    async read() {
      return { kind: 'current', page: { ...current, viewer: { ...current.viewer, scope } } };
    },
    async set(command) {
      commands.push(command);
      await pending;
      return commands.length === 2 ? { kind: 'refused', reason: 'access-lost' } : { kind: 'unknown' };
    },
  };
  render({ ...baseline, native });
  await settle();
  await click(m.board_watch_remove_choice({ field: bugs.fieldName, name: bugs.name }));
  act(() => admission(false));
  expect(host.innerHTML).not.toContain(bugs.name);
  expect(host.innerHTML).not.toContain(releases.name);
  expect(host.innerHTML).not.toContain(releases.choiceId);
  await act(async () => finish());
  expect(button(m.board_watch_retry_exact())?.disabled).toBe(true);
  await click(m.board_watch_check_again());
  expect(host.textContent).toContain(m.board_watch_choice_unavailable());
  expect(button(m.board_watch_start())).toBeUndefined();
  act(() => admission(true));
  await settle();
  await click(m.board_watch_retry_exact());
  expect(button(m.board_watch_retry_exact())?.disabled).toBe(true);
  await click(m.board_watch_check_again());
  await click(m.board_watch_retry_exact());
  expect(commands).toHaveLength(3);
  expect(commands[1]).toBe(commands[0]);
  expect(commands[2]).toBe(commands[0]);
});

test('realm discussion watch uses the admitted revision and separates the original acknowledgement from current state', async () => {
  const reads: BoardWatchReadRequest[] = [];
  const commands: BoardWatchCommand[] = [];
  let readNumber = 0;
  const native: BoardWatchNative = {
    async read(request) {
      reads.push(request);
      readNumber++;
      if (readNumber === 1) return { kind: 'current', page: page(realm, false, 7) };
      if (readNumber === 2) return { kind: 'current', page: page(realm, true, 8) };
      return { kind: 'current', page: page(realm, false, 9) };
    },
    async set(command) {
      commands.push(command);
      if (commands.length === 1) return { kind: 'unknown' };
      return { kind: 'acknowledged', watching: command.watching, revision: command.expectedRevision + 1 };
    },
  };
  render({ ...baseline, native });
  await settle();
  const start = button(m.board_watch_start());
  expect(start).toBeDefined();
  start!.focus();
  expect(document.activeElement).toBe(start);
  await click(m.board_watch_start());
  expect(commands).toHaveLength(1);
  expect(Object.isFrozen(commands[0])).toBe(true);
  expect(commands[0]).toMatchObject({
    boardId: realm,
    accountId: 'reader-a',
    csrfToken: 'csrf-original',
    watching: true,
    expectedRevision: 7,
  });
  expect(commands[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  expect(button(m.board_watch_retry_exact())).toBeDefined();

  await click(m.board_watch_check_again());
  expect(reads).toHaveLength(2);
  expect(host.textContent).toContain(m.board_watch_current_watching());
  expect(button(m.board_watch_start())).toBeUndefined();
  expect(button(m.board_watch_retry_exact())).toBeDefined();

  await click(m.board_watch_retry_exact());
  expect(commands).toHaveLength(2);
  expect(commands[1]).toBe(commands[0]);
  expect(reads).toHaveLength(3);
  expect(host.textContent).toContain(m.board_watch_current_not_watching());
  expect(host.textContent).toContain(m.board_watch_command_acknowledged());
  expect(host.textContent).not.toContain(m.board_watch_current_watching());
});

test('denied advice and unavailable reads preserve a read-only watch control with a separate state retry', async () => {
  for (const result of [
    { kind: 'current' as const, page: page(realm, false, 2, 'denied') },
    { kind: 'unavailable' as const },
  ]) {
    const native: BoardWatchNative = {
      async read() {
        return result;
      },
      async set() {
        throw new Error('denied and unavailable reads must not expose a command');
      },
    };
    render({ ...baseline, native });
    await settle();
    expect(button(m.board_watch_start())).toBeUndefined();
    expect(button(m.board_watch_check_again())).toBeDefined();
    if (result.kind === 'current') expect(host.textContent).toContain(m.board_watch_read_only());
    else expect(host.textContent).toContain(m.board_watch_unavailable());
    await act(async () => root.render(<div />));
  }
});

test('a revision conflict requires explicit current-state inspection', async () => {
  let reads = 0;
  const native: BoardWatchNative = {
    async read() {
      reads++;
      return reads === 1 ? { kind: 'conflict' } : { kind: 'current', page: page(realm, false, 4) };
    },
    async set() {
      throw new Error('a conflicted state must not start a command');
    },
  };
  render({ ...baseline, native });
  await settle();
  expect(reads).toBe(1);
  expect(host.textContent).toContain(m.board_watch_conflict());
  expect(button(m.board_watch_start())).toBeUndefined();
  await click(m.board_watch_check_again());
  expect(reads).toBe(2);
  expect(button(m.board_watch_start())).toBeDefined();
});

test('after a command conflict, inspection replaces the stale notice with current watching state', async () => {
  let reads = 0;
  const commands: BoardWatchCommand[] = [];
  const native: BoardWatchNative = {
    async read() {
      reads++;
      return { kind: 'current', page: page(realm, reads > 1, reads === 1 ? 7 : 9) };
    },
    async set(command) {
      commands.push(command);
      return { kind: 'conflict' };
    },
  };
  render({ ...baseline, native });
  await settle();
  await click(m.board_watch_start());
  expect(reads).toBe(1);
  expect(host.textContent).toContain(m.board_watch_conflict());
  expect(button(m.board_watch_stop())).toBeUndefined();

  await click(m.board_watch_check_again());
  expect(reads).toBe(2);
  expect(host.textContent).toContain(m.board_watch_current_watching());
  expect(host.textContent).not.toContain(m.board_watch_conflict());
  expect(button(m.board_watch_check_again())).toBeUndefined();
  await click(m.board_watch_stop());
  expect(commands.map(({ watching, expectedRevision }) => ({ watching, expectedRevision }))).toEqual([
    { watching: true, expectedRevision: 7 },
    { watching: false, expectedRevision: 9 },
  ]);
  expect(commands[1]?.idempotencyKey).not.toBe(commands[0]?.idempotencyKey);
});

test('signed-out readers can choose Watch without a private request or a guessed state', async () => {
  let reads = 0;
  const native: BoardWatchNative = {
    async read() {
      reads++;
      return { kind: 'unknown' };
    },
    async set() {
      return { kind: 'unknown' };
    },
  };
  render({ ...baseline, session: { state: 'signed-out', subject: null, csrfToken: null }, native });
  await settle();
  expect(reads).toBe(0);
  expect(button(m.board_watch_start())).toBeDefined();
  expect(button(m.board_watch_stop())).toBeUndefined();
  expect(host.textContent).not.toContain(m.board_watch_current_not_watching());
});

test('retiring a realm discussion visit rejects its late watch receipt and keeps the replacement authority', async () => {
  let release!: (result: Awaited<ReturnType<BoardWatchNative['set']>>) => void;
  const late = new Promise<Awaited<ReturnType<BoardWatchNative['set']>>>((resolve) => (release = resolve));
  let releaseRead!: (result: Awaited<ReturnType<BoardWatchNative['read']>>) => void;
  const nextRead = new Promise<Awaited<ReturnType<BoardWatchNative['read']>>>((resolve) => (releaseRead = resolve));
  const reads: string[] = [];
  const commands: BoardWatchCommand[] = [];
  const native: BoardWatchNative = {
    async read(request) {
      reads.push(request.boardId);
      return request.boardId === otherRealm ? nextRead : { kind: 'current', page: page(request.boardId, false, 5) };
    },
    async set(command) {
      commands.push(command);
      return late;
    },
  };
  const errors = spyOn(console, 'error');
  try {
    render({ ...baseline, native }, true);
    await settle();
    await click(m.board_watch_start());
    render(
      {
        ...baseline,
        boardId: otherRealm,
        returnTo: `/en/realms/${otherRealm}/discussions`,
        authority: { key: 'realm-visit-b', isCurrent: () => true },
        native,
      },
      true,
    );
    expect(host.textContent).toContain(m.board_watch_checking());
    expect(host.textContent).not.toContain(m.board_watch_current_not_watching());
    expect(button(m.board_watch_start())).toBeUndefined();
    release({ kind: 'acknowledged', watching: true, revision: 6 });
    await settle();
    expect(host.textContent).toContain(m.board_watch_checking());
    expect(host.textContent).not.toContain(m.board_watch_command_acknowledged());

    releaseRead({ kind: 'current', page: page(otherRealm, true, 5) });
    await settle();
    expect(reads).toEqual([realm, otherRealm]);
    expect(commands).toHaveLength(1);
    expect(commands[0]?.boardId).toBe(realm);
    expect(host.textContent).toContain(m.board_watch_current_watching());
    expect(host.textContent).not.toContain(m.board_watch_command_acknowledged());
    expect(errors.mock.calls.flat().join(' ')).not.toContain('while rendering a different component');
  } finally {
    errors.mockRestore();
  }
});

test('an unavailable watch session can reload the exact discussion listing without reading or writing Watch', async () => {
  let reads = 0;
  let writes = 0;
  const native: BoardWatchNative = {
    async read() {
      reads++;
      return { kind: 'unknown' };
    },
    async set() {
      writes++;
      return { kind: 'unknown' };
    },
  };
  const original = browser.location.href;
  browser.history.replaceState(null, '', `${baseline.returnTo}#discussions`);
  const current = browser.location.href;
  const reload = spyOn(browser.location, 'reload').mockImplementation(() => {});
  try {
    render({ ...baseline, session: { state: 'unknown' }, native });
    expect(host.textContent).toContain(m.board_watch_checking());
    expect(button(m.shell_client_reload())).toBeUndefined();
    for (const session of [{ state: 'unavailable' }, { state: 'signed-in', subject: 'reader-a', csrfToken: null }]) {
      render({ ...baseline, session, native });
      expect(host.textContent).toContain(m.board_watch_unavailable());
      expect(host.textContent).not.toContain(m.board_watch_checking());
      expect(button(m.board_watch_start())).toBeUndefined();
      expect(button(m.board_watch_stop())).toBeUndefined();
      await click(m.shell_client_reload());
      expect(browser.location.href).toBe(current);
    }
    expect(reload).toHaveBeenCalledTimes(2);
    expect({ reads, writes }).toEqual({ reads: 0, writes: 0 });
  } finally {
    reload.mockRestore();
    browser.history.replaceState(null, '', original);
  }
});
