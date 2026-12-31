import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { act, createElement as h, type ComponentType } from 'react';
import { env } from '../.storybook/cloudflare-workers';
import { storyKernelOrigin } from '../.storybook/kernel-origin';
import * as start from '../.storybook/react-start';
import definitions from '../src/kernel/recorded/definitions-release.json';
import recording from '../src/kernel/recorded/library-collection.json';
import recorded from '../src/kernel/recorded/library-collection-members.json';
import { installWindowGlobals } from './support/dom-globals';
import { mountDiscovery } from './support/discovery-dom';

const { id, curatorAccountId: owner } = recording.collection;
const path = '/en/collections/' + id;
const collection = '/v1/collections/' + id;
const list = collection + '/members';
const original = { ...recorded.members[0]!, note: 'Original occurrence note' };
const duplicate = { ...original, id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9e1', note: 'Duplicate occurrence note' };
const { window, root, host, client, close } = await mountDiscovery(path);
const globals = [
  'location',
  'HTMLAnchorElement',
  'HTMLFormElement',
  'HTMLTextAreaElement',
  'FocusEvent',
  'KeyboardEvent',
  'MouseEvent',
  'PointerEvent',
];
const restoreGlobals = installWindowGlobals(window, globals, { restoreAlso: ['Request', '__rezicsStoryContext'] });
document.head.innerHTML = '<link rel="canonical" href="' + window.location.href + '">';
const release = start.prepareStoryServerRequests();
mock.module('cloudflare:workers', () => ({ env }));
const previousOrigin = process.env.REZICS_STORYBOOK_KERNEL_ORIGIN;
process.env.REZICS_STORYBOOK_KERNEL_ORIGIN = storyKernelOrigin;
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { createRouter, createRootRoute, createMemoryHistory, RouterContextProvider } =
  await import('@tanstack/react-router');
const { default: userEvent } = await import('@testing-library/user-event');
const { LibraryQueryProvider } = await import('./helpers/library-query');
const { Route } = await import('../src/routes/collections/$id');
const { sessionQuery } = await import('../src/session/query');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
const { setLocale, getLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const locale = getLocale();
setLocale('en', { reload: false });
let cursor: string | undefined;
spyOn(Route, 'useParams').mockImplementation(() => ({ id }) as never);
spyOn(Route, 'useSearch').mockImplementation(() => ({ cursor }) as never);
spyOn(Route, 'useLoaderData').mockImplementation(() => undefined as never);
const Screen = Route.options.component as ComponentType;

afterAll(async () => {
  setLocale(locale, { reload: false });
  if (previousOrigin === undefined) delete process.env.REZICS_STORYBOOK_KERNEL_ORIGIN;
  else process.env.REZICS_STORYBOOK_KERNEL_ORIGIN = previousOrigin;
  release();
  mock.restore();
  try {
    await close();
  } finally {
    restoreGlobals();
  }
});

async function settle(action?: () => void) {
  await act(async () => {
    action?.();
    await Bun.sleep(10);
  });
}
async function until(ready: () => boolean) {
  for (let i = 0; i < 100 && !ready(); i++) await settle();
  expect(ready()).toBe(true);
}
const button = (name: string) => [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === name);
const menuItem = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"], button')].find(
    (node) => node.textContent?.trim() === name,
  );
const click = (target: HTMLElement) => settle(() => target.click());
function fill(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  return settle(() => {
    const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new window.InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
  });
}
const occurrence = (memberId: string) =>
  host.querySelector<HTMLElement>('[data-collection-member-id="' + memberId + '"]');
const editor = () => host.querySelector<HTMLFormElement>('#collection-edit-form');
const row = (memberId: string) => host.querySelector<HTMLElement>('[data-member="' + memberId + '"]')!;
async function edit() {
  await until(() => !!button(m.library_collection_edit()));
  await click(button(m.library_collection_edit())!);
  await until(() => !!editor());
}
async function note(memberId: string) {
  const details = row(memberId).querySelector<HTMLDetailsElement>('[data-collection-note-editor]')!;
  if (!details.open) await click(details.querySelector('summary')!);
  const field = details.querySelector('textarea')!;
  expect(field.getAttribute('aria-label')).toBe(
    m.library_member_note() + ': ' + row(memberId).getAttribute('aria-label'),
  );
  return field;
}
async function save() {
  const submit = host.querySelector<HTMLButtonElement>('#collection-primary-save')!;
  expect(submit.disabled).toBe(false);
  expect(submit.getAttribute('form')).toBe(editor()!.id);
  await settle(() => editor()!.requestSubmit());
}

type Member = Omit<(typeof recorded.members)[number], 'note'> & { note: string | null };
type Write = {
  path: string;
  method: string;
  body: Record<string, unknown>;
  key: string | null;
  authorization: string | null;
};

// The mounted route reads owner management data and submits the revision-bound plan
// through the Website session. A lost receipt hides a successful mutation until exact retry.
function native(members: Member[]) {
  const parent = {
    ...recording.collection,
    membershipKind: 'curated',
    visibility: 'private',
    memberCount: members.length,
  };
  const reads: boolean[] = [];
  const pages: URLSearchParams[] = [];
  const writes: Write[] = [];
  const actions: unknown[] = [];
  const unexpected: string[] = [];
  const receipts = new Map<string, Response>();
  const faults = {
    publishBeforeNote: false,
    loseNextReceipt: false,
    refuseNextReplay: false,
    failNextRead: false,
    staleCursor: false,
  };
  const unavailable = () => Response.json({ code: 'temporarily_unavailable' }, { status: 503 });
  const transport = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(String(input), window.location.href), init);
    const { pathname: path, searchParams } = new URL(request.url);
    const { method, headers } = request;
    const authorization = headers.get('authorization');
    const body = request.body ? ((await request.json()) as Record<string, unknown>) : {};
    if (path === '/api/search/suggestions') {
      const { subject } = original;
      return Response.json({
        subjects: [
          { id: subject.id, type: subject.type, labels: { en: subject.label.value }, summary: null, facts: {} },
        ],
        types: { [subject.type]: { en: 'Book' } },
      });
    }
    if (path === '/v1/definitions/active') return Response.json({ digest: definitions.digest });
    if (path.startsWith('/v1/definitions/releases/')) return Response.json(definitions);
    if (path === '/v1/platform/exposure') return Response.json({ admitted: ['collections'] });
    if (authorization !== 'Bearer recorded-story-token') {
      unexpected.push('Missing owner credential on ' + path);
      return Response.json({}, { status: 403 });
    }
    if (path === '/v1/collections' && method === 'GET') return Response.json({ collections: [], next: null });
    if (path === '/v1/viewerActions' && method === 'POST') {
      actions.push(body);
      return Response.json({
        resources: [
          {
            type: 'library.collection',
            id,
            viewerActions: [
              {
                action: 'collection:update',
                operations: [
                  'collection.update',
                  'collection_member.update',
                  'collection_member.create',
                  'collection_member.move',
                ],
              },
            ],
          },
        ],
      });
    }
    if (path === collection && method === 'GET') {
      reads.push(searchParams.get('ownerManagement') === 'true');
      if (faults.failNextRead) {
        faults.failNextRead = false;
        return unavailable();
      }
      return Response.json({ collection: parent });
    }
    if (path === list && method === 'GET') {
      pages.push(searchParams);
      if (faults.staleCursor && searchParams.has('cursor')) {
        faults.staleCursor = false;
        return Response.json({ code: 'stale_cursor' }, { status: 409 });
      }
      const offset = searchParams.get('cursor') === 'later-page' ? 1 : 0;
      return Response.json({
        members: members.slice(offset, offset + 3),
        next: members.length > offset + 3 ? 'unloaded-page' : null,
      });
    }
    const key = headers.get('idempotency-key');
    writes.push({ path, method, body, key, authorization });
    if (path === collection && method === 'PATCH') {
      if (body.revision !== parent.revision) return Response.json({ code: 'conflict' }, { status: 409 });
      Object.assign(parent, body, { revision: parent.revision + 1 });
      return Response.json({ collection: parent });
    }
    if (path === list && method === 'POST') {
      if (body.expectedVisibility !== parent.visibility) return Response.json({ code: 'conflict' }, { status: 409 });
      const member = { ...original, note: body.note as string };
      members.push(member);
      parent.memberCount++;
      parent.revision++;
      return Response.json({ member }, { status: 201 });
    }
    if (key && receipts.has(key)) {
      if (faults.refuseNextReplay) {
        faults.refuseNextReplay = false;
        return Response.json({ code: 'forbidden' }, { status: 403 });
      }
      return receipts.get(key)!.clone();
    }
    const move = method === 'POST' && path.endsWith(':move');
    const index = members.findIndex((member) => path === list + '/' + member.id + (move ? ':move' : ''));
    if (key && index >= 0 && (method === 'PATCH' || move)) {
      if (faults.publishBeforeNote && method === 'PATCH') {
        faults.publishBeforeNote = false;
        parent.visibility = 'public';
        parent.revision++;
      }
      if (headers.get('if-match') !== `"${parent.revision}"`)
        return Response.json({ code: 'conflict' }, { status: 409 });
      const member = members[index]!;
      if (move) {
        members.splice(index, 1);
        if (body.after === null) members.unshift(member);
        else members.push(member);
        parent.revision++;
      } else member.note = body.note as string;
      const response = Response.json(
        { member },
        move ? { headers: { 'Library-Collection-Revision': String(parent.revision) } } : {},
      );
      receipts.set(key, response.clone());
      if (faults.loseNextReceipt) {
        faults.loseNextReceipt = false;
        return unavailable();
      }
      return response;
    }
    unexpected.push(method + ' ' + path);
    return Response.json({}, { status: 404 });
  });
  return { parent, reads, pages, writes, actions, members, faults, unexpected, transport };
}

let dispose: (() => void) | undefined;
afterEach(async () => {
  await act(async () => root.render(null));
  dispose?.();
  client.clear();
});

async function visit(members: Member[], initialAdmission: boolean) {
  cursor = members.length ? 'later-page' : undefined;
  const address = path + (cursor ? '?cursor=' + cursor : '');
  window.history.replaceState(null, '', address);
  start.setStoryRequestContext({ visitor: 'Signed In', accountId: owner, url: window.location.href });
  const fixture = native(members);
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  const invalidate = spyOn(router, 'invalidate').mockResolvedValue(undefined);
  const exposure = browserObservation(client);
  const stop = exposure.subscribe(() => {});
  dispose = () => {
    stop();
    invalidate.mockRestore();
    fixture.transport.mockRestore();
    expect(fixture.unexpected).toEqual([]);
  };
  await router.load();
  client.setQueryData(sessionQuery.queryKey, {
    state: 'signed-in',
    subject: owner,
    csrfToken: start.storySessionCsrfToken(),
  });
  const reader = exposure.getSnapshot();
  if (reader.state !== 'signed-in') throw new Error('Missing curator observation');
  const exposureKey = viewerExposureQuery(reader.observation).queryKey;
  function admit(enabled: boolean) {
    client.setQueryData(exposureKey, {
      state: 'ready',
      subject: owner,
      admitted: enabled ? ['collections'] : [],
    });
  }
  admit(initialAdmission);
  await settle(() => root.render(h(LibraryQueryProvider, { client }, h(RouterContextProvider, { router }, h(Screen)))));
  if (!initialAdmission) {
    expect(fixture.reads).toEqual([]);
    expect(fixture.actions).toEqual([]);
    expect(fixture.pages).toEqual([]);
    expect(host.textContent).not.toContain(recording.collection.title);
    await settle(() => admit(true));
  }
  await until(() => button(m.library_collection_add_items())?.disabled === false);
  expect(fixture.reads).toEqual([false]);
  expect(fixture.pages.map((page) => page.get('cursor'))).toEqual([cursor ?? null]);
  expect(fixture.actions).toEqual([{ resources: [{ type: 'library.collection', id }] }]);
  return fixture;
}

test('An admitted curator can add a book, preserve a conflicted note and recover each save step without repeating confirmed writes', async () => {
  window.happyDOM.setWindowSize({ width: 390, height: 844 });
  const { writes, reads, parent, faults } = await visit([], false);
  const add = button(m.library_collection_add_items())!;
  await click(add);
  const form = host.querySelector<HTMLFormElement>('form[aria-label="' + m.library_collection_add_items() + '"]')!;
  const picker = form.querySelector<HTMLInputElement>('[role="combobox"]')!;
  expect(document.activeElement).toBe(picker);
  await fill(picker, 'Snow');
  await until(() => !!document.querySelector('[role="option"]')?.textContent?.includes(original.subject.label.value));
  await click(document.querySelector<HTMLElement>('[role="option"]')!);
  await click(form.querySelector('summary')!);
  await fill(form.querySelector('textarea')!, 'Initial note');
  await click(button(m.library_collection_add_selected())!);
  await until(() => !form.isConnected && !!host.textContent?.includes('Initial note'));
  expect(document.activeElement).toBe(button(m.library_collection_add_items())!);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    path: list,
    method: 'POST',
    body: {
      target: { family: 'subject', id: original.subjectId },
      expectedVisibility: 'private',
      note: 'Initial note',
    },
    authorization: 'Bearer recorded-story-token',
  });

  await edit();
  expect(reads.at(-1)).toBe(true);
  expect(editor()!.querySelector('details')!.open).toBe(false);
  expect(row(original.id).querySelector<HTMLDetailsElement>('[data-collection-note-editor]')!.open).toBe(false);
  await fill(await note(original.id), 'Keep my unsaved note');
  const draftRevision = parent.revision;
  parent.revision++;
  await save();
  await until(
    () => !!host.querySelector('[data-conflict-basis] [data-collection-basis="' + (draftRevision + 1) + '"]'),
  );
  expect(host.querySelector('[data-save-outcome="conflict"][role="alert"]')).not.toBeNull();
  expect((await note(original.id)).value).toBe('Keep my unsaved note');
  expect(writes).toHaveLength(2);
  expect(writes[1]).toMatchObject({ path: collection, method: 'PATCH', body: { revision: draftRevision } });
  await click(button(m.collection_save_review_current())!);
  expect(host.querySelector('[data-conflict-basis]')).toBeNull();
  const draft = await note(original.id);
  expect(draft.value).toBe('Keep my unsaved note');
  await fill(draft, 'Saved note');
  const beforeSave = reads.length;
  faults.loseNextReceipt = true;
  await save();
  await until(() => !!button(m.collection_save_retry_original()));
  expect(host.querySelector('[data-save-outcome="confirmed"][data-save-step="metadata"]')).not.toBeNull();
  expect(host.querySelector('[data-save-outcome="unknown"]')).not.toBeNull();
  expect(writes).toHaveLength(4);
  expect(writes[2]).toMatchObject({ path: collection, method: 'PATCH', body: { revision: draftRevision + 1 } });
  expect(writes[3]).toMatchObject({
    path: list + '/' + original.id,
    method: 'PATCH',
    key: expect.stringMatching(/^"[0-9a-f-]{36}"$/),
  });
  expect(writes[3]!.body).toEqual({ note: 'Saved note' });
  expect(reads).toHaveLength(beforeSave);

  faults.refuseNextReplay = true;
  await click(button(m.collection_save_retry_original())!);
  await until(() => !!host.textContent?.includes(m.library_loans_unknown_refusal()));
  expect(host.querySelector('[data-save-outcome="unknown"]')).not.toBeNull();
  expect(host.querySelector('[data-conflict-basis]')).toBeNull();
  expect(button(m.collection_save_review_current())).toBeUndefined();
  expect(button(m.library_collection_cancel())!.disabled).toBe(true);
  expect(writes[4]).toEqual(writes[3]);
  expect(reads).toHaveLength(beforeSave);

  const revision = parent.revision;
  faults.failNextRead = true;
  await click(button(m.collection_save_retry_original())!);
  await until(
    () =>
      !!host.textContent?.includes(m.collection_save_basis_unavailable()) && !!button(m.library_collection_reload()),
  );
  expect(writes[5]).toEqual(writes[3]);
  expect(reads).toHaveLength(beforeSave + 1);
  expect(writes).toHaveLength(6);
  expect(button(m.collection_save_retry_original())).toBeUndefined();
  await click(button(m.library_collection_reload())!);
  await until(
    () =>
      !editor() &&
      !!occurrence(original.id)?.textContent?.includes('Saved note') &&
      !host.textContent?.includes(m.collection_save_basis_unavailable()),
  );
  expect(reads).toHaveLength(beforeSave + 2);
  expect(writes).toHaveLength(6);
  expect(parent.revision).toBe(revision);
  const summary = host.querySelector<HTMLElement>('[data-collection-edit-review] summary')!;
  const results = summary.closest('details')!;
  expect(results.open).toBe(false);
  expect(summary.textContent).toContain(m.collection_save_outcomes_heading());
  await click(summary);
  expect(results.open).toBe(true);
  expect(results.querySelectorAll('[data-collection-save-outcomes] [data-save-outcome="confirmed"]')).toHaveLength(2);

  start.setStoryRequestContext({ visitor: 'Signed Out', url: window.location.href });
  await settle(() =>
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null }),
  );
  await until(() => !host.querySelector('[data-collection-edit-review]'));
  expect(writes).toHaveLength(6);
  expect(host.textContent).not.toContain('Saved note');
  expect(host.textContent).not.toContain(parent.title);
});

test('Publishing between the parent save and a private note stops the note until the curator reviews the audience', async () => {
  const { writes, members, faults, parent } = await visit(
    [recorded.members[1]!, { ...original }, { ...duplicate }],
    true,
  );
  await edit();
  const text = 'Private notes for the second reading';
  await fill(await note(duplicate.id), text);
  faults.publishBeforeNote = true;
  await save();
  await until(() => !!button(m.collection_save_review_current()));
  expect(parent.visibility).toBe('public');
  expect(members[2]!.note).toBe(duplicate.note);
  await click(button(m.collection_save_review_current())!);
  expect((await note(duplicate.id)).value).toBe(text);
  expect(writes).toHaveLength(2);
  expect(host.querySelector('[data-collection-save]')!.textContent).toContain('Public → Private');
  await save();
  await until(() => !editor() && !!occurrence(duplicate.id)?.textContent?.includes(text));
  expect(writes[2]!.body.visibility).toBe('private');
  expect(parent.visibility).toBe('private');
  expect(members[1]!.note).toBe(original.note);
  expect(members[2]!.note).toBe(text);
});

test('A later-page move addresses one occurrence, retries the same command, then reads only the requested page or one stale-cursor restart', async () => {
  window.happyDOM.setWindowSize({ width: 1024, height: 844 });
  const others = recorded.members.slice(1);
  const { writes, reads, members, pages, faults, parent } = await visit(
    [others[0]!, { ...original }, { ...duplicate }, ...others.slice(1)],
    true,
  );
  const user = userEvent.setup({ document });
  const startMove = m.library_collection_boundary_start();
  const endMove = m.library_collection_boundary_end();
  async function menu(memberId: string) {
    const trigger = row(memberId).querySelector<HTMLButtonElement>(
      'button[aria-label^="' + m.library_collection_actions() + ':"]',
    )!;
    await act(async () => {
      trigger.focus();
      await user.keyboard('{Enter}');
    });
    await until(() => !!menuItem(endMove));
    return trigger.getAttribute('aria-label');
  }
  await edit();
  await fill(await note(duplicate.id), 'Unsent occurrence note');
  await click(editor()!.querySelector('summary')!);
  const title = host.querySelector<HTMLInputElement>('#collection-edit-title')!;
  await fill(title, 'Unsent title');
  const opener = await menu(duplicate.id);
  expect(opener).toContain(m.library_member_occurrence({ title: original.subject.label.value, position: 2 }));
  for (const name of [startMove, endMove]) expect(menuItem(name)!.getAttribute('aria-disabled')).toBe('true');
  await act(async () => {
    await user.keyboard('{Escape}');
  });
  await until(() => !menuItem(endMove) && document.activeElement?.getAttribute('aria-label') === opener);
  expect(title.value).toBe('Unsent title');
  expect((await note(duplicate.id)).value).toBe('Unsent occurrence note');
  expect(row(duplicate.id).querySelector('button[aria-description]')?.getAttribute('aria-description')).toBe(
    m.library_collection_boundary_help(),
  );
  await click(button(m.library_collection_cancel())!);
  await until(() => !!menuItem(m.library_collection_draft_navigation_leave()));
  await click(menuItem(m.library_collection_draft_navigation_leave())!);
  await until(() => !editor());
  expect(writes).toEqual([]);

  await edit();
  const draft = await note(duplicate.id);
  expect(draft.value).toBe(duplicate.note);
  await fill(draft, 'Saved occurrence note');
  await save();
  await until(() => !editor() && !!occurrence(duplicate.id)?.textContent?.includes('Saved occurrence note'));
  expect(host.querySelector('[data-collection-edit-review]')?.textContent).toContain(
    m.collection_save_outcomes_heading(),
  );
  expect(writes.map((w) => w.path)).toEqual([collection, list + '/' + duplicate.id]);
  expect(writes[1]!.body).toEqual({ note: 'Saved occurrence note' });
  await edit();
  const beforeRevision = parent.revision;
  const beforeMove = reads.length;
  const beforePages = pages.length;
  await menu(duplicate.id);
  faults.loseNextReceipt = true;
  await click(menuItem(endMove)!);
  await until(() => !!button(m.library_collection_boundary_retry()));
  expect(writes).toHaveLength(3);
  const move = writes[2]!;
  expect(move).toEqual({
    path: list + '/' + duplicate.id + ':move',
    method: 'POST',
    body: {},
    key: expect.stringMatching(/^"[0-9a-f-]{36}"$/),
    authorization: 'Bearer recorded-story-token',
  });
  expect(reads).toHaveLength(beforeMove);
  expect(pages).toHaveLength(beforePages);
  expect(button(m.library_collection_cancel())!.disabled).toBe(true);
  const selection = row(duplicate.id).querySelector('[role="checkbox"]')!;
  expect(selection.matches(':disabled, [aria-disabled="true"]')).toBe(true);
  const locked = await note(duplicate.id);
  expect(locked.disabled).toBe(true);
  expect(locked.value).toBe('Saved occurrence note');
  faults.refuseNextReplay = true;
  await click(button(m.library_collection_boundary_retry())!);
  await until(() => !!host.textContent?.includes(m.library_loans_unknown_refusal()));
  expect(writes[3]).toEqual(move);
  expect(button(m.library_collection_boundary_refresh())).toBeUndefined();
  expect(reads).toHaveLength(beforeMove);
  expect(pages).toHaveLength(beforePages);

  faults.failNextRead = true;
  await click(button(m.library_collection_boundary_retry())!);
  await until(() => !!host.textContent?.includes(m.library_collection_boundary_refresh_failed()));
  expect(writes[4]).toEqual(move);
  expect(button(m.library_collection_boundary_retry())).toBeUndefined();
  expect(button(m.library_collection_cancel())!.disabled).toBe(true);
  expect(reads).toHaveLength(beforeMove + 1);
  await click(button(m.library_collection_boundary_refresh())!);
  await until(() => !editor() && !occurrence(duplicate.id) && !!occurrence(original.id));
  expect(parent.revision).toBe(beforeRevision + 1);
  expect(reads).toHaveLength(beforeMove + 2);
  expect(pages).toHaveLength(beforePages + 1);
  expect(writes).toHaveLength(5);
  expect(members.at(-1)).toMatchObject({ id: duplicate.id, note: 'Saved occurrence note' });
  expect(occurrence(original.id)!.textContent).toContain(original.note);

  await edit();
  const beforeStart = pages.length;
  await menu(original.id);
  faults.staleCursor = true;
  await click(menuItem(startMove)!);
  await until(() => !editor() && !!occurrence(others[0]!.id));
  expect(writes).toHaveLength(6);
  expect(writes[5]).toMatchObject({
    path: list + '/' + original.id + ':move',
    method: 'POST',
    key: expect.stringMatching(/^"[0-9a-f-]{36}"$/),
  });
  expect(writes[5]!.body).toEqual({ after: null });
  expect(writes[5]!.key).not.toBe(move.key);
  expect(pages.slice(beforeStart).map((page) => page.get('cursor'))).toEqual(['later-page', null]);
  expect(host.querySelector('[data-collection-member-id]')?.getAttribute('data-collection-member-id')).toBe(
    original.id,
  );
  expect(parent.revision).toBe(beforeRevision + 2);
  expect(members.map((member) => member.id)).toEqual([original.id, ...others.map((member) => member.id), duplicate.id]);
  expect(members[0]).toEqual(original);
  expect(members.at(-1)).toMatchObject({ id: duplicate.id, note: 'Saved occurrence note' });
  for (const page of pages) {
    expect([null, 'later-page']).toContain(page.get('cursor'));
    expect(Number(page.get('limit'))).toBeGreaterThan(0);
    expect(Number(page.get('limit'))).toBeLessThanOrEqual(100);
  }
});
