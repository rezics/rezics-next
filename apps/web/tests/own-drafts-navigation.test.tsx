import { controlledReadTimers } from './support/controlled-read-timers';
import { pageButton } from './support/visited-page';
import { expect, test } from 'bun:test';
import { act } from 'react';
import { m } from '../src/paraglide/messages.js';
import type { OwnDraftPageData, OwnDraftReader } from '../src/threads/own-drafts/model';
import { accountId, identity, mountOwnDrafts, row, selected } from './own-drafts-fixture';

function page(title: string | null, next: string | null, state: OwnDraftPageData['state'] = 'ready') {
  return {
    state,
    viewer: { accountId, authnEpoch: identity.authnEpoch },
    drafts: title === null ? [] : [row({ title })],
    next,
  } satisfies OwnDraftPageData;
}

function button(host: HTMLElement, label: string) {
  const found = [...host.querySelectorAll('button')].find((candidate) => candidate.textContent === label);
  if (!found) throw new Error(`Missing button: ${label}`);
  return found;
}

test('only admitted discussion openings link to Studio and preserve the current native page', async () => {
  const cursor = 'older /?&+%';
  const reader: OwnDraftReader = {
    async list(request) {
      if (!request.cursor) return page('First window', cursor);
      return page('Older opening', null);
    },
    async resume() {
      throw new Error('Navigation must not fetch a body');
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    const link = () => f.host.querySelector<HTMLAnchorElement>('a[href*="/studio?"]');
    expect(link()?.getAttribute('href')).toBe(`/en/studio?postId=${row().id}`);
    expect(link()?.getAttribute('role')).toBeNull();
    await f.move('next');
    const destination = new URL(link()!.getAttribute('href')!, 'https://site.test');
    expect(destination.pathname).toBe('/en/studio');
    expect([...destination.searchParams]).toEqual([
      ['postId', row().id],
      ['draftCursor', cursor],
    ]);
    expect(f.host.querySelector(`[id="${link()?.getAttribute('aria-describedby')}"]`)?.textContent).toBe(
      'Older opening',
    );
  } finally {
    await f.close();
  }
});

for (const entry of [
  row({ kind: 'review' }),
  row({ documentKind: 'reply', firstPostId: row().threadId }),
  row({ firstPostId: row().threadId }),
]) {
  test(`a ${entry.kind} ${entry.documentKind} can be inspected without a Studio handoff`, async () => {
    const reader: OwnDraftReader = {
      async list() {
        return { ...page(null, null), drafts: [entry] };
      },
      async resume() {
        throw new Error('No body request without selection');
      },
    };
    const f = await mountOwnDrafts();
    try {
      await f.render({ identity, active: true, reader });
      expect(button(f.host, m.own_drafts_inspect()).disabled).toBe(false);
      expect(f.host.textContent).not.toContain(m.own_drafts_open_studio());
    } finally {
      await f.close();
    }
  });
}

test('continues through a terminal page, returns with fresh metadata, and deliberately starts over', async () => {
  const requests: (string | undefined)[] = [];
  const reader: OwnDraftReader = {
    async list({ cursor }) {
      requests.push(cursor);
      if (cursor === undefined) return page('First window', 'cursor-one');
      if (cursor === 'cursor-one') return page('Second window', 'cursor-two');
      return page('Terminal window', null);
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    await f.move('next');
    await f.move('next');
    expect(f.host.textContent).toContain('Terminal window');
    expect(f.host.textContent).not.toContain('First window');
    await f.move('previous');
    expect(f.host.textContent).toContain('Second window');
    await f.move('first');
    expect(f.host.textContent).toContain('First window');
    expect(requests).toEqual([undefined, 'cursor-one', 'cursor-two', 'cursor-one', undefined]);
    expect(Boolean(pageButton(f.host, 'previous'))).toBe(false);
  } finally {
    await f.close();
  }
});

test('an empty terminal window can return, and preparation never claims the inventory is empty', async () => {
  let firstPageReads = 0;
  const requests: (string | undefined)[] = [];
  const reader: OwnDraftReader = {
    async list({ cursor }) {
      requests.push(cursor);
      if (cursor) return page(null, null);
      firstPageReads++;
      if (firstPageReads < 3) return page('One draft', 'empty-terminal');
      return page(null, null, 'preparing');
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    await f.move('next');
    expect(f.host.textContent).toContain(m.own_drafts_empty_page());
    expect(f.host.querySelectorAll('li')).toHaveLength(0);
    expect(pageButton(f.host, 'next')).toBeUndefined();
    await f.move('previous');
    expect(f.host.textContent).toContain('One draft');
    await f.click(m.own_drafts_refresh());
    expect(f.host.textContent).toContain(m.own_drafts_preparing());
    expect(f.host.textContent).not.toContain('No server-saved drafts are available.');
    expect(requests).toEqual([undefined, 'empty-terminal', undefined, undefined]);
  } finally {
    await f.close();
  }
});

test('locator repair keeps rows usable and cannot replace a selected draft with a delayed page', async () => {
  const f = await mountOwnDrafts();
  const clock = controlledReadTimers(2000, 5000);
  let requests = 0;
  let finish!: (value: OwnDraftPageData) => void;
  let observer: AbortSignal | undefined;
  const reader: OwnDraftReader = {
    async list(request, signal) {
      if (++requests === 1) return page('Available now', null, 'preparing');
      expect(request.authnEpoch).toBe(identity.authnEpoch);
      observer = signal;
      return new Promise<OwnDraftPageData>((resolve) => {
        finish = resolve;
      });
    },
    async resume() {
      return selected(row({ title: 'Available now' }));
    },
  };
  try {
    await f.render({ identity, active: true, reader });
    await f.click(m.search_collection_check_stop());
    expect(clock.timers.size).toBe(0);
    await f.click(m.search_collection_check_start());
    await clock.fireNext();
    await f.click(m.own_drafts_inspect());
    expect(observer?.aborted).toBe(true);
    await act(async () => finish(page('Delayed inventory', null)));
    expect(f.host.textContent).toContain('Available now');
    expect(f.host.textContent).not.toContain('Delayed inventory');
    expect(clock.timers.size).toBe(0);
  } finally {
    clock.restore();
    await f.close();
  }
});

test('Previous and cursor-free First retain exact failed targets for Retry', async () => {
  const requests: (string | undefined)[] = [];
  let cursorOneReads = 0;
  let previousFails = true;
  let firstFails = true;
  let firstReads = 0;
  const reader: OwnDraftReader = {
    async list({ cursor }) {
      requests.push(cursor);
      if (cursor === undefined) {
        firstReads++;
        if (firstReads > 1 && firstFails) {
          firstFails = false;
          return 'unavailable';
        }
        return page('First window', 'cursor-one');
      }
      if (cursor === 'cursor-two') return page('Last window', null);
      cursorOneReads++;
      if (cursorOneReads > 1 && previousFails) {
        previousFails = false;
        return 'unavailable';
      }
      return page('Middle window', 'cursor-two');
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    await f.move('next');
    await f.move('next');
    await f.move('previous');
    expect(f.host.textContent).toContain(m.own_drafts_unavailable());
    expect(f.host.querySelectorAll('li')).toHaveLength(0);
    await f.click('Retry this page');
    expect(f.host.textContent).toContain('Middle window');
    await f.move('first');
    expect(f.host.textContent).toContain(m.own_drafts_unavailable());
    await f.click('Retry this page');
    expect(f.host.textContent).toContain('First window');
    expect(requests).toEqual([undefined, 'cursor-one', 'cursor-two', 'cursor-one', 'cursor-one', undefined, undefined]);
    expect(Boolean(pageButton(f.host, 'previous'))).toBe(false);
  } finally {
    await f.close();
  }
});

test('keeps eight predecessors and follows a refetched page when branching after Previous', async () => {
  const requests: (string | undefined)[] = [];
  let secondWindowReads = 0;
  const reader: OwnDraftReader = {
    async list({ cursor }) {
      requests.push(cursor);
      if (cursor === undefined) return page('Window 0', 'cursor-1');
      if (cursor === 'branch-after-return') return page('Branched window', null);
      const index = Number(cursor.slice('cursor-'.length));
      if (index === 2 && ++secondWindowReads === 2) return page('Window 2 refreshed', 'branch-after-return');
      return page(`Window ${index}`, `cursor-${index + 1}`);
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    for (let index = 0; index < 10; index++) await f.move('next');
    expect(f.host.textContent).toContain('Window 10');
    expect(Boolean(pageButton(f.host, 'first'))).toBe(true);
    for (let index = 0; index < 8; index++) await f.move('previous');
    expect(f.host.textContent).toContain('Window 2 refreshed');
    expect(Boolean(pageButton(f.host, 'previous'))).toBe(false);
    await f.move('next');
    expect(f.host.textContent).toContain('Branched window');
    expect(requests.at(-1)).toBe('branch-after-return');
  } finally {
    await f.close();
  }
});

test('rapid activation admits one request; replacement retires a late cursor and a selected body', async () => {
  let finishNext!: (value: Awaited<ReturnType<OwnDraftReader['list']>>) => void;
  let nextSignal: AbortSignal | undefined;
  let finishBody!: (value: Awaited<ReturnType<OwnDraftReader['resume']>>) => void;
  let bodySignal: AbortSignal | undefined;
  let nextCalls = 0;
  const readerA: OwnDraftReader = {
    list(request, signal) {
      if (!request.cursor) return Promise.resolve(page('A first window', 'a-next'));
      nextCalls++;
      nextSignal = signal;
      return new Promise((resolve) => {
        finishNext = resolve;
      });
    },
    resume(_request, signal) {
      bodySignal = signal;
      return new Promise((resolve) => {
        finishBody = resolve;
      });
    },
  };
  const readerB: OwnDraftReader = {
    list: async () => page('B window', null),
    resume: async () => 'unavailable',
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader: readerA });
    const continueButton = pageButton(f.host, 'next')!;
    await act(async () => {
      continueButton.click();
      continueButton.click();
    });
    expect(nextCalls).toBe(1);
    expect(f.host.textContent).toContain('A first window');
    expect(f.host.textContent).toContain(m.own_drafts_loading());
    expect(button(f.host, m.own_drafts_inspect()).disabled).toBe(true);
    expect(f.host.querySelector('a[href*="/studio?"]')).toBeNull();
    expect(pageButton(f.host, 'next')).toBe(continueButton);
    expect(continueButton.getAttribute('aria-disabled')).toBe('true');
    await f.render({ identity, active: true, reader: readerB });
    expect(nextSignal?.aborted).toBe(true);
    await f.render({ identity, active: true, reader: readerA });
    expect(f.host.textContent).toContain('A first window');
    await act(async () => finishNext(page('Late A window', null)));
    expect(f.host.textContent).toContain('A first window');
    expect(f.host.textContent).not.toContain('Late A window');

    await f.click('Inspect draft privately');
    expect(bodySignal?.aborted).toBe(false);
    await f.click('Return to drafts');
    expect(bodySignal?.aborted).toBe(true);
    await f.move('next');
    await act(async () => finishBody(selected(row(), 'Late selected bytes')));
    expect(f.host.querySelector('article')).toBeNull();
    expect(f.host.textContent).not.toContain('Late selected bytes');
  } finally {
    await f.close();
  }
});

test('a new private term retires a pending match without sending search text or moving the author', async () => {
  const f = await mountOwnDrafts();
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: f.window.document });
  const clock = controlledReadTimers(350);
  let finish!: (value: OwnDraftPageData) => void;
  const requests: Parameters<OwnDraftReader['list']>[0][] = [];
  let pending: AbortSignal | undefined;
  const reader: OwnDraftReader = {
    async list(request, signal) {
      requests.push(request);
      if (!request.cursor) return page('The nearest sunset', 'later');
      pending = signal;
      return new Promise<OwnDraftPageData>((resolve) => {
        finish = resolve;
      });
    },
    async resume() {
      throw new Error('Search must not open a body');
    },
  };
  try {
    await f.render({ identity, active: true, reader });
    const input = f.host.querySelector<HTMLInputElement>('input[type=search]')!;
    await act(async () => user.type(input, 'distant'));
    await clock.fireNext();
    await act(async () => {
      await user.clear(input);
      await user.type(input, 'sunset');
    });
    expect(pending?.aborted).toBe(true);
    await act(async () => finish(page('Distant title', null)));
    expect(f.host.textContent).toContain('The nearest sunset');
    expect(f.host.textContent).not.toContain('Distant title');
    expect(f.window.document.activeElement).toBe(input);
    expect(requests[1]).toEqual({ accountId, authnEpoch: identity.authnEpoch, cursor: 'later' });
    expect(clock.timers.size).toBe(0);
  } finally {
    clock.restore();
    await f.close();
  }
});

test('refresh retries the same cursor and filters new metadata only for the same private visit', async () => {
  const f = await mountOwnDrafts();
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: f.window.document });
  const requests: Parameters<OwnDraftReader['list']>[0][] = [];
  const reader: OwnDraftReader = {
    async list(request) {
      requests.push(request);
      if (request.accountId !== accountId)
        return { ...page(null, null), viewer: { accountId: request.accountId, authnEpoch: identity.authnEpoch } };
      if (!request.cursor) return page('New post', 'older');
      if (requests.length === 3) return 'unavailable';
      return page(requests.length === 2 ? 'Early notes' : 'Different draft', null);
    },
    async resume() {
      throw new Error('Filtering does not request a body');
    },
  };
  const input = () => f.host.querySelector<HTMLInputElement>('input[type=search]')!;
  try {
    await f.render({ identity, active: true, reader });
    await f.move('next');
    await act(async () => user.type(input(), 'Early'));
    await f.click(m.own_drafts_refresh());
    expect(f.host.querySelector('input[type=search]')).toBeNull();
    await f.click(m.own_drafts_retry());
    expect(requests.slice(1)).toEqual(Array(3).fill({ accountId, authnEpoch: identity.authnEpoch, cursor: 'older' }));
    expect(input().value).toBe('Early');
    expect(f.host.textContent).toContain(m.rwdraftfind_no_match({ total: 1 }));
    expect(f.host.querySelector('li')).toBeNull();
    const other = { ...identity, accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000099' };
    await f.render({ identity: other, active: true, reader });
    expect(f.host.textContent).toContain(m.own_drafts_empty());
    expect(f.host.querySelector('input[type=search]')).toBeNull();
    await f.render({ identity, active: true, reader });
    expect(input().value).toBe('');
    expect(f.host.textContent).toContain('New post');
  } finally {
    await f.close();
  }
});

test.each(['viewer', 'epoch'] as const)('%s mismatch permanently retires pagination', async (mismatch) => {
  let reads = 0;
  const reader: OwnDraftReader = {
    async list() {
      reads++;
      return reads === 1
        ? page('Admitted window', 'next')
        : {
            ...page('Retired window', null),
            viewer:
              mismatch === 'viewer'
                ? { accountId: 'another-account', authnEpoch: identity.authnEpoch }
                : { accountId, authnEpoch: identity.authnEpoch + 1 },
          };
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    await f.move('next');
    expect(f.host.querySelector('[role="status"]')?.textContent).toBe(m.own_drafts_denied({}, { locale: 'en' }));
    expect(f.host.textContent).not.toContain('Admitted window');
    expect(f.host.textContent).not.toContain('Retired window');
    expect([...f.host.querySelectorAll('button')]).toHaveLength(0);
    await f.render({ identity, active: false, reader });
    expect(f.host.querySelector('[role="status"]')?.textContent).toBe(m.own_drafts_sign_in({}, { locale: 'en' }));
    expect(reads).toBe(2);
  } finally {
    await f.close();
  }
});

test.each(['stale', 'concealed'] as const)('%s selection reloads its page without reopening a row', async (failure) => {
  const requests: (string | undefined)[] = [];
  let inspections = 0;
  const reader: OwnDraftReader = {
    async list(request) {
      requests.push(request.cursor);
      if (!request.cursor) return page('First window', 'older');
      return page(inspections ? 'Replacement window' : 'Original title', null);
    },
    async resume() {
      inspections++;
      return failure;
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    await f.move('next');
    await f.click(m.own_drafts_inspect());
    expect(requests).toEqual([undefined, 'older']);
    expect(f.host.textContent).not.toContain('Original title');
    expect(f.host.querySelector('a[href*="/studio?"]')).toBeNull();
    const reload = button(f.host, m.rwdraftcontinue_reload());
    expect(f.window.document.activeElement).toBe(reload);
    expect(f.window.document.getElementById(reload.getAttribute('aria-describedby')!)?.textContent).toBe(
      failure === 'stale' ? m.rwdraftcontinue_changed() : m.own_drafts_selection_unavailable(),
    );
    await act(async () => {
      reload.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      reload.click();
    });
    expect(requests).toEqual([undefined, 'older', 'older']);
    expect(inspections).toBe(1);
    expect(f.host.textContent).toContain('Replacement window');
    expect(f.window.document.activeElement).toBe(f.host.querySelector('h1'));
    await f.move('previous');
    expect(f.host.textContent).toContain('First window');
  } finally {
    await f.close();
  }
});

test('a replacement reader restores only the heading and late failures respect focus outside inspection', async () => {
  let finish!: (value: 'unavailable') => void;
  const reader: OwnDraftReader = {
    list: async () => page('Private title', null),
    resume: async () => selected(),
  };
  const replacement: OwnDraftReader = {
    list: async () => page('New page', null),
    resume: () =>
      new Promise<'unavailable'>((resolve) => {
        finish = resolve;
      }),
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    await f.click(m.own_drafts_inspect());
    expect(f.host.textContent).toContain('Selected server body');
    button(f.host, m.own_drafts_return()).focus();
    await f.render({ identity, active: true, reader: replacement });
    expect(f.window.document.activeElement).toBe(f.host.querySelector('h1'));
    expect(f.host.textContent).not.toContain('Private title');
    expect(f.host.textContent).not.toContain('Selected server body');
    await f.click(m.own_drafts_inspect());
    const outside = f.window.document.createElement('button');
    f.window.document.body.append(outside);
    outside.focus();
    await act(async () => finish('unavailable'));
    expect(f.host.textContent).toContain(m.own_drafts_retry_selection());
    expect(f.window.document.activeElement).toBe(outside);
    await f.render({ identity, active: false, reader: replacement });
    expect(f.window.document.activeElement).toBe(outside);
    expect(f.host.textContent).toContain(m.own_drafts_sign_in());
  } finally {
    await f.close();
  }
});

test('keyboard movement focuses the inventory heading only while its handoff remains active', async () => {
  let finishRefresh!: (value: Awaited<ReturnType<OwnDraftReader['list']>>) => void;
  let firstReads = 0;
  const reader: OwnDraftReader = {
    list(request) {
      if (request.cursor) return Promise.resolve(page('Older window', null));
      firstReads++;
      if (firstReads === 1) return Promise.resolve(page('First window', 'older'));
      return new Promise((resolve) => {
        finishRefresh = resolve;
      });
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    const refresh = button(f.host, m.own_drafts_refresh());
    refresh.focus();
    await act(async () => {
      refresh.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      refresh.click();
    });
    expect(f.window.document.activeElement).toBe(refresh);
    expect(f.host.textContent).toContain('First window');
    const outside = f.window.document.createElement('button');
    f.window.document.body.append(outside);
    outside.focus();
    await act(async () => finishRefresh(page('First window again', 'older')));
    expect(f.window.document.activeElement).toBe(outside);
    expect(f.host.textContent).toContain('First window again');

    const next = pageButton(f.host, 'next')!;
    await act(async () => {
      next.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      next.click();
    });
    expect(f.window.document.activeElement).toBe(f.host.querySelector('h1'));
  } finally {
    await f.close();
  }
});

test('rejects malformed next coordinates and requires explicit First', async () => {
  let reads = 0;
  const requests: (string | undefined)[] = [];
  const reader: OwnDraftReader = {
    async list({ cursor }) {
      requests.push(cursor);
      reads++;
      return reads === 1 ? page('Unadmitted window', '') : page('First window', null);
    },
    async resume() {
      return 'unavailable';
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    expect(f.host.textContent).toContain(m.own_drafts_restart_required());
    expect(f.host.querySelectorAll('li')).toHaveLength(0);
    expect(Boolean(pageButton(f.host, 'next'))).toBe(false);
    await f.click(m.own_drafts_first_page());
    expect(f.host.textContent).toContain('First window');
    expect(requests).toEqual([undefined, undefined]);
  } finally {
    await f.close();
  }
});

test('a mismatched resume path cannot open the private editor or offer a Studio shortcut', async () => {
  const entry = row();
  const reader: OwnDraftReader = {
    async list() {
      return {
        ...page(null, null),
        drafts: [{ ...entry, actions: { ...entry.actions, resume: '/wrong-post' } }],
      };
    },
    async resume() {
      throw new Error('No admission');
    },
  };
  const f = await mountOwnDrafts();
  try {
    await f.render({ identity, active: true, reader });
    expect(button(f.host, m.own_drafts_inspect()).disabled).toBe(true);
    expect(f.host.textContent).not.toContain(m.own_drafts_open_studio());
    expect(f.host.textContent).toContain(m.rw_drafts_queue_hint());
    expect(f.host.querySelector('article')).toBeNull();
  } finally {
    await f.close();
  }
});
