import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, createElement, useSyncExternalStore } from 'react';
import type { StudioState } from '../src/studio/controller';
import type { BookOrganizerPort, BookStructure, ExactDocument, StudioPort, StudioResult } from '../src/studio/contract';
import type { HostedDraftLanguageRequest, HostedDraftLanguages, HostedOwnedBook } from '../src/studio/hosted-contract';
import { installPostReadingDom } from './post-reading-dom';
import { selectOptions, selectTrigger } from './support/select';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { visitedPageName } = await import('../src/stories/support/visited-page-name');
const { default: userEvent } = await import('@testing-library/user-event');
const { findByRole, getAllByRole, getByRole, queryByRole } = await import('@testing-library/dom');
const { getLocale, overwriteGetLocale, setLocale } = await import('../src/paraglide/runtime.js');
const { fromPlainText } = await import('@rezics/document');
const { StudioController } = await import('../src/studio/controller');
const { BookOrganizer } = await import('../src/studio/book-organizer');
const { BookOrganizationCanvas, useBookOrganization } = await import('../src/studio/book-organization-canvas');

function OrganizationHarness({
  controller,
  chapterLanguageOwner,
  state,
  onOpen = () => {},
  outlineVisible = true,
}: {
  controller: InstanceType<typeof StudioController>;
  chapterLanguageOwner?: HostedOwnedBook;
  state?: StudioState;
  onOpen?: (post: string) => void;
  outlineVisible?: boolean;
}) {
  const live = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const current = state ?? live;
  const organization = useBookOrganization(controller, current);
  return (
    <>
      {outlineVisible ? (
        <BookOrganizer controller={controller} state={current} onOpen={onOpen} onOrganize={organization.open} />
      ) : null}
      <BookOrganizationCanvas
        organization={organization}
        chapterLanguageOwner={chapterLanguageOwner}
        active
        disabled={Boolean(current.busy) || controller.hasUnresolvedCommand()}
        onCancel={organization.discard}
      />
    </>
  );
}

afterAll(() => dom.restore());

async function chooseOption(control: HTMLButtonElement, name: string, index = 0) {
  const user = userEvent.setup({ document });
  await act(async () => user.click(control));
  const list = document.getElementById(control.getAttribute('aria-controls')!)!;
  const option = getAllByRole(list, 'option', { name, exact: true })[index]!;
  await act(async () => user.click(option));
}

async function openOrganizationMenu(user: ReturnType<typeof userEvent.setup>, host: HTMLElement, name: string) {
  await act(async () => user.click(getByRole(host, 'button', { name, exact: true })));
  return getByRole(document.body, 'menu');
}

async function chooseOrganizationAction(user: ReturnType<typeof userEvent.setup>, menu: HTMLElement, name: string) {
  await act(async () => user.click(getByRole(menu, 'menuitem', { name, exact: true })));
}

const unavailable = async () => ({ ok: false as const, error: { kind: 'unavailable' as const, message: 'Unused' } });
const port: StudioPort = {
  isCurrent: () => true,
  documents: unavailable,
  open: unavailable,
  createDraft: unavailable,
  saveDraft: unavailable,
  versions: unavailable,
  revision: unavailable,
  reviewPublication: unavailable,
  publish: unavailable,
  publications: unavailable,
};

test('placement Selects retain labels, exact parents, root and saved-document eligibility', async () => {
  const exact = { postId: 'post', revisionId: 'saved-revision', sha256: 'a'.repeat(64) };
  const part = (occurrenceId: string, parentOccurrenceId: string | null = null) => ({
    occurrenceId,
    parentOccurrenceId,
    title: 'Same title',
    target: { kind: 'part' as const },
  });
  const structure: BookStructure = {
    catalogueId: 'book',
    revision: 'structure',
    canOrganize: true,
    limits: { maxDepth: 2, maxPlacements: 10 },
    placements: [
      part('first'),
      part('second'),
      part('too-deep', 'first'),
      {
        occurrenceId: 'chapter',
        parentOccurrenceId: null,
        title: 'Chapter',
        target: { kind: 'chapter', document: exact },
      },
    ],
  };
  const controller = new StudioController(
    {
      visitKey: 'placement',
      projectId: 'book',
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
      initialSelection: {
        revision: {
          exact,
          title: 'Saved document',
          body: fromPlainText('Saved', 'blocks'),
          mediaIds: [],
          savedAt: '2026-11-13T00:00:00Z',
        },
        permissions: { edit: true, publish: true },
      },
    },
    port,
    { change: unavailable },
  );
  const organize = spyOn(controller, 'organize').mockResolvedValue(true);
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const initial = controller.snapshot();
  const render = async (state = initial) =>
    act(async () => {
      root.render(createElement(OrganizationHarness, { controller, state, onOpen: () => {} }));
    });
  const user = userEvent.setup({ document });
  try {
    await render();
    await act(async () => user.click(getByRole(host, 'button', { name: 'Add part or chapter', exact: true })));
    const form = host.querySelector<HTMLFormElement>('.studio-placement-form')!;
    const kind = selectTrigger(form);
    const parent = selectTrigger(form, 1);
    const title = getByRole<HTMLInputElement>(form, 'textbox', { name: 'Placement title' });
    expect(form.querySelector('select')).toBeNull();
    expect([...form.querySelectorAll('label')].map((label) => label.htmlFor)).toContain(kind.id);
    expect([...form.querySelectorAll('label')].map((label) => label.htmlFor)).toContain(parent.id);
    expect(kind.textContent).toContain('Saved document as chapter');
    expect(parent.textContent).toContain('Book root');
    expect(document.getElementById(kind.getAttribute('aria-describedby')!)!.textContent).toContain('Saved document');
    expect((await selectOptions(parent)).map((option) => option.textContent)).toEqual([
      'Book root',
      'Same title',
      'Same title',
    ]);
    await chooseOption(parent, 'Same title', 1);
    expect(parent.textContent).toContain('Same title');
    await act(async () => user.type(title, 'Placed'));
    await act(async () => user.click(kind));
    await act(async () => user.keyboard('{Escape}'));
    expect(kind.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(kind);
    expect(organize).not.toHaveBeenCalled();
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(title.value).toBe('Placed');
    expect(submit.disabled).toBe(false);
    await act(async () => user.click(submit));
    expect(organize).toHaveBeenLastCalledWith({
      kind: 'insert',
      parentOccurrenceId: 'second',
      beforeOccurrenceId: null,
      title: 'Placed',
      target: { kind: 'chapter', document: exact },
    });
    await chooseOption(parent, 'Book root');
    expect(parent.textContent).toContain('Book root');
    await chooseOption(kind, 'Part');
    expect(kind.textContent).toContain('Part');
    await act(async () => user.type(title, 'Root part'));
    await act(async () => user.click(submit));
    expect(organize).toHaveBeenLastCalledWith({
      kind: 'insert',
      parentOccurrenceId: null,
      beforeOccurrenceId: null,
      title: 'Root part',
      target: { kind: 'part' },
    });
    await chooseOption(kind, 'Saved document as chapter');
    await act(async () => user.type(title, 'Next'));
    for (const flag of ['dirty', 'snapshotPending', 'invalid', 'uploading'] as const) {
      await render({ ...initial, selected: { ...initial.selected!, [flag]: true } });
      expect(submit.disabled).toBe(true);
    }
    await render({ ...initial, selected: null });
    expect(submit.disabled).toBe(true);
    await render({ ...initial, busy: 'organize' });
    expect(kind.disabled).toBe(true);
    expect(parent.disabled).toBe(true);
    expect(organize).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    organize.mockRestore();
  }
});

test('Move to uses labelled exact destinations, retains failures and rechecks the current outline before one saved move', async () => {
  const exact = { postId: 'post', revisionId: 'pinned-revision', sha256: 'b'.repeat(64) };
  const part = (occurrenceId: string) => ({
    occurrenceId,
    parentOccurrenceId: null,
    title: 'Same title',
    target: { kind: 'part' as const },
  });
  const chapter = (occurrenceId: string, parentOccurrenceId: string) => ({
    occurrenceId,
    parentOccurrenceId,
    title: occurrenceId,
    target: { kind: 'chapter' as const, document: exact },
  });
  const structure: BookStructure = {
    catalogueId: 'book',
    revision: 'initial',
    canOrganize: true,
    limits: { maxDepth: 3, maxPlacements: 10 },
    placements: [
      part('origin'),
      chapter('source', 'origin'),
      part('distant'),
      chapter('anchor', 'distant'),
      part('empty'),
    ],
  };
  const moved: BookStructure = {
    ...structure,
    revision: 'moved',
    placements: [
      structure.placements[0]!,
      structure.placements[2]!,
      { ...structure.placements[1]!, parentOccurrenceId: 'distant' },
      ...structure.placements.slice(3),
    ],
  };
  const requests: Parameters<BookOrganizerPort['change']>[0][] = [];
  let fail = true;
  const controller = new StudioController(
    {
      visitKey: 'move',
      projectId: 'book',
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
    },
    port,
    {
      change: async (input) => {
        requests.push(input);
        return fail
          ? { ok: false, error: { kind: 'stale', message: 'Refresh the outline.' } }
          : { ok: true, value: moved };
      },
    },
  );
  const disconnect = controller.connect();
  controller.toggleOccurrence('source', true);
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const render = async () =>
    act(async () =>
      root.render(createElement(OrganizationHarness, { controller, state: controller.snapshot(), onOpen: () => {} })),
    );
  const user = userEvent.setup({ document });
  try {
    await render();
    await chooseOrganizationAction(user, await openOrganizationMenu(user, host, 'Organize source'), 'Move to…');
    const form = host.querySelector<HTMLFormElement>('.studio-move-form')!;
    expect(form.textContent).toContain('Pinned version: pinned-revision');
    const parent = selectTrigger(form);
    const before = selectTrigger(form, 1);
    const parents = await selectOptions(parent);
    expect(parents.map((option) => option.textContent)).toEqual(['Book root', '2 · Same title', '3 · Same title']);
    await chooseOption(parent, '2 · Same title');
    expect(before.textContent).toContain('End of list');
    expect((await selectOptions(before)).map((option) => option.textContent)).toEqual(['2.1 · anchor', 'End of list']);
    await chooseOption(before, '2.1 · anchor');
    expect(requests).toHaveLength(0);
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(async () => user.click(submit));
    expect(host.querySelector('.studio-move-form')).toBe(form);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      expectedRevision: 'initial',
      change: { kind: 'move', occurrenceId: 'source', parentOccurrenceId: 'distant', beforeOccurrenceId: 'anchor' },
    });
    // The form's rendered options can lag the controller's current structure.
    const snapshot = controller.snapshot();
    const fresh = spyOn(controller, 'snapshot').mockReturnValue({
      ...snapshot,
      structure: {
        ...structure,
        revision: 'refreshed',
        placements: structure.placements.filter((placement) => placement.occurrenceId !== 'anchor'),
      },
    });
    await act(async () => user.click(submit));
    expect(requests).toHaveLength(1);
    fresh.mockRestore();
    await render();
    fail = false;
    await act(async () => user.click(submit));
    expect(requests).toHaveLength(2);
    expect(requests[1]!.change).toEqual(requests[0]!.change);
    expect(host.querySelector('.studio-move-form')).toBeNull();
    expect(controller.snapshot().structure!.revision).toBe('moved');
    expect(
      controller.snapshot().structure!.placements.find(({ occurrenceId }) => occurrenceId === 'source'),
    ).toMatchObject({
      parentOccurrenceId: 'distant',
      target: { kind: 'chapter', document: exact },
    });
    expect(controller.snapshot().selectedOccurrences).toEqual(new Set(['source']));
  } finally {
    await act(async () => root.unmount());
    disconnect();
    host.remove();
  }
});

test('current locale translates nested placement and removal names while authored titles and exact versions stay unchanged', async () => {
  const previousLocale = getLocale;
  overwriteGetLocale(() => 'en');
  const exact = { postId: 'post', revisionId: 'pinned-revision-α', sha256: 'c'.repeat(64) };
  const saved = { ...exact, revisionId: 'saved-revision-β', sha256: 'd'.repeat(64) };
  const partTitle = 'Part One / 作者 {title}';
  const nestedTitle = 'Nested unchanged';
  const chapterTitle = 'Chapter <raw> & 原稿';
  const draftTitle = 'Saved manuscript / 原文';
  const structure: BookStructure = {
    catalogueId: 'book-unchanged',
    revision: 'structure-unchanged',
    canOrganize: true,
    limits: { maxDepth: 4, maxPlacements: 10 },
    placements: [
      { occurrenceId: 'part', parentOccurrenceId: null, title: partTitle, target: { kind: 'part' } },
      { occurrenceId: 'nested', parentOccurrenceId: 'part', title: nestedTitle, target: { kind: 'part' } },
      {
        occurrenceId: 'chapter',
        parentOccurrenceId: 'nested',
        title: chapterTitle,
        target: { kind: 'chapter', document: exact },
      },
    ],
  };
  const controller = new StudioController(
    {
      visitKey: 'localized-placement',
      projectId: 'book',
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
      initialSelection: {
        revision: {
          exact: saved,
          title: draftTitle,
          body: fromPlainText('Saved', 'blocks'),
          mediaIds: [],
          savedAt: '2026-11-13T00:00:00Z',
        },
        permissions: { edit: true, publish: true },
      },
    },
    port,
    { change: unavailable },
  );
  const organize = spyOn(controller, 'organize').mockResolvedValue(true);
  const onOpen = spyOn({ open(_postId: string) {} }, 'open');
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const render = () =>
    act(async () =>
      root.render(createElement(OrganizationHarness, { controller, state: controller.snapshot(), onOpen })),
    );
  const user = userEvent.setup({ document });
  try {
    await render();
    expect(getByRole(host, 'region', { name: 'Book table of contents' })).toBeTruthy();
    await act(async () => user.click(getByRole(host, 'button', { name: 'Add part or chapter', exact: true })));
    const form = host.querySelector<HTMLFormElement>('.studio-placement-form')!;
    const input = getByRole(form, 'textbox', { name: 'Placement title' }) as HTMLInputElement;
    await act(async () => user.type(input, 'New chapter / 原稿'));
    overwriteGetLocale(() => 'ja');
    await render();
    expect(getByRole(host, 'region', { name: 'ブックの目次' })).toBeTruthy();
    expect(getByRole(host, 'heading', { name: '目次' })).toBeTruthy();
    expect(host.textContent).toContain('3 / 10');
    expect(getByRole(form, 'heading').textContent).toBe('部または章を追加');
    expect(getByRole(form, 'textbox', { name: '配置タイトル' })).toBe(input);
    expect(input.value).toBe('New chapter / 原稿');
    const kind = getByRole(form, 'combobox', { name: '追加' }) as HTMLButtonElement;
    const parent = getByRole(form, 'combobox', { name: '配置先' }) as HTMLButtonElement;
    expect(kind.textContent).toContain('保存済み文書を章として追加');
    expect(parent.textContent).toContain('本の最上位');
    expect(document.getElementById(kind.getAttribute('aria-describedby')!)!.textContent).toBe(
      `選択中の文書：${draftTitle}。配置する前にすべての変更を保存してください。`,
    );
    expect((await selectOptions(parent)).map((option) => option.textContent)).toContain(`— ${nestedTitle}`);
    await chooseOption(parent, `— ${nestedTitle}`);
    await act(async () => user.click(getByRole(form, 'button', { name: '章を追加', exact: true })));
    expect(organize).toHaveBeenLastCalledWith({
      kind: 'insert',
      parentOccurrenceId: 'nested',
      beforeOccurrenceId: null,
      title: 'New chapter / 原稿',
      target: { kind: 'chapter', document: saved },
    });
    await chooseOption(kind, '部');
    expect(kind.textContent).toContain('部');
    expect(getByRole(form, 'button', { name: '部を追加', exact: true })).toBeTruthy();
    const chapterMenu = () => openOrganizationMenu(user, host, `「${chapterTitle}」を整理`);
    const menu = await chapterMenu();
    for (const name of ['上へ移動', '下へ移動', '一階層下げる', '一階層上げる'])
      expect(getByRole(menu, 'menuitem', { name: `「${chapterTitle}」を${name}`, exact: true })).toBeTruthy();
    await act(async () => user.keyboard('{Escape}'));
    await act(async () => user.click(getByRole(host, 'button', { name: chapterTitle, exact: true })));
    expect(onOpen).toHaveBeenCalledWith(exact.postId);
    await chooseOrganizationAction(user, await chapterMenu(), '保存済みバージョンを使用');
    expect(organize).toHaveBeenLastCalledWith({ kind: 'pin', occurrenceId: 'chapter', document: saved });
    await chooseOrganizationAction(user, await chapterMenu(), `「${chapterTitle}」を一階層上げる`);
    expect(organize).toHaveBeenLastCalledWith({
      kind: 'move',
      occurrenceId: 'chapter',
      parentOccurrenceId: 'part',
      beforeOccurrenceId: null,
    });
    await chooseOrganizationAction(user, await chapterMenu(), '名前を変更');
    const renameForm = getByRole<HTMLFormElement>(host, 'form', { name: '名前を変更', exact: true });
    expect(renameForm.textContent).toContain(`固定バージョン：${exact.revisionId}`);
    const rename = getByRole(renameForm, 'textbox', { name: '配置タイトル' }) as HTMLInputElement;
    expect(rename.value).toBe(chapterTitle);
    await act(async () => user.clear(rename));
    await act(async () => user.type(rename, 'Renamed / 改稿'));
    await act(async () => user.click(getByRole(renameForm, 'button', { name: '名前を変更', exact: true })));
    expect(organize).toHaveBeenLastCalledWith({ kind: 'rename', occurrenceId: 'chapter', title: 'Renamed / 改稿' });
    const callsBeforeRemoval = organize.mock.calls.length;
    await chooseOrganizationAction(user, await chapterMenu(), '削除…');
    const leafConfirmation = getByRole(host, 'group', { name: `「${chapterTitle}」を削除`, exact: true });
    expect(leafConfirmation.textContent).toContain('この配置を削除しますか？文書と過去の公開版は保持されます。');
    await act(async () =>
      user.click(getByRole(leafConfirmation.closest('form')!, 'button', { name: '配置を保持', exact: true })),
    );
    expect(organize.mock.calls).toHaveLength(callsBeforeRemoval);
    await chooseOrganizationAction(user, await openOrganizationMenu(user, host, `「${partTitle}」を整理`), '削除…');
    const confirmation = getByRole(host, 'group', { name: `「${partTitle}」を削除`, exact: true });
    expect(confirmation.textContent).toContain(
      'この配置とその配下の配置を削除しますか？文書と過去の公開版は保持されます。',
    );
    expect(organize.mock.calls).toHaveLength(callsBeforeRemoval);
    await act(async () =>
      user.click(getByRole(confirmation.closest('form')!, 'button', { name: '配置を削除', exact: true })),
    );
    expect(organize).toHaveBeenLastCalledWith({ kind: 'remove', occurrenceId: 'part' });
    expect(getByRole(host, 'button', { name: partTitle, exact: true }).textContent).toBe(partTitle);
    expect(getByRole(host, 'button', { name: chapterTitle, exact: true }).textContent).toBe(chapterTitle);
    const details = await openResourceDetails(host, '構成のバージョン');
    expect([...details.querySelectorAll('dt')].map((label) => label.textContent)).toEqual(['カタログ', '改訂']);
    expect([...details.querySelectorAll('dd')].map((value) => value.textContent)).toEqual([
      'book-unchanged',
      'structure-unchanged',
    ]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    organize.mockRestore();
    onOpen.mockRestore();
    overwriteGetLocale(previousLocale);
  }
});

test('navigation dismissal retains a pending organization form and exact unknown retry cannot erase newer values', async () => {
  setLocale('en', { reload: false });
  const structure: BookStructure = {
    catalogueId: 'book',
    revision: 'before',
    canOrganize: true,
    limits: { maxDepth: 3, maxPlacements: 10 },
    placements: [{ occurrenceId: 'part', parentOccurrenceId: null, title: 'Original', target: { kind: 'part' } }],
  };
  const requests: Parameters<BookOrganizerPort['change']>[0][] = [];
  let finish!: () => void;
  const acknowledgement = new Promise<void>((resolve) => (finish = resolve));
  const controller = new StudioController(
    {
      visitKey: 'retained-organization',
      projectId: 'book',
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
    },
    port,
    {
      change: async (input) => {
        requests.push(input);
        if (requests.length === 1) return { ok: false, error: { kind: 'uncertain', message: 'Response lost' } };
        await acknowledgement;
        return {
          ok: true,
          value: { ...structure, revision: 'after', placements: [{ ...structure.placements[0]!, title: 'Submitted' }] },
        };
      },
    },
  );
  const disconnect = controller.connect();
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const user = userEvent.setup({ document });
  const render = (outlineVisible = true) =>
    act(async () => root.render(<OrganizationHarness controller={controller} outlineVisible={outlineVisible} />));
  try {
    await render();
    await chooseOrganizationAction(user, await openOrganizationMenu(user, host, 'Organize Original'), 'Rename');
    const form = getByRole(host, 'form', { name: 'Rename', exact: true });
    const title = getByRole(form, 'textbox', { name: 'Placement title' }) as HTMLInputElement;
    await act(async () => user.clear(title));
    await act(async () => user.type(title, 'Submitted'));
    await act(async () => user.click(getByRole(form, 'button', { name: 'Rename', exact: true })));
    expect(controller.hasUnresolvedCommand()).toBe(true);
    await render(false);
    expect(host.querySelector('.studio-toc')).toBeNull();
    expect(getByRole(host, 'form', { name: 'Rename', exact: true })).toBe(form);
    await act(async () => user.clear(title));
    await act(async () => user.type(title, 'Newer local title'));
    let replay!: ReturnType<typeof controller.retry>;
    await act(async () => {
      replay = controller.retry();
    });
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    expect(requests[0]!.change).toEqual({ kind: 'rename', occurrenceId: 'part', title: 'Submitted' });
    await act(async () => {
      finish();
      await replay;
    });
    expect(title.value).toBe('Newer local title');
    expect(getByRole(form, 'button', { name: 'Rename', exact: true }).hasAttribute('disabled')).toBe(false);
    await render();
    expect(getByRole(host, 'button', { name: 'Submitted', exact: true })).toBeTruthy();
    expect(title.value).toBe('Newer local title');
  } finally {
    finish();
    await act(async () => root.unmount());
    disconnect();
    host.remove();
  }
});

test('add, rename and remove recheck current identities without resetting retained fields on structure replacement', async () => {
  const structure: BookStructure = {
    catalogueId: 'book',
    revision: 'before',
    canOrganize: true,
    limits: { maxDepth: 3, maxPlacements: 10 },
    placements: [{ occurrenceId: 'part', parentOccurrenceId: null, title: 'Part', target: { kind: 'part' } }],
  };
  const controller = new StudioController(
    {
      visitKey: 'current-organization',
      projectId: 'book',
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
    },
    port,
    { change: unavailable },
  );
  const organize = spyOn(controller, 'organize').mockResolvedValue(false);
  const snapshot = controller.snapshot();
  const fresh = spyOn(controller, 'snapshot').mockReturnValue(snapshot);
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const user = userEvent.setup({ document });
  const render = (state = snapshot) =>
    act(async () => root.render(<OrganizationHarness controller={controller} state={state} />));
  const removed = { ...snapshot, structure: { ...structure, revision: 'after', placements: [] } };
  try {
    await render();
    await act(async () => user.click(getByRole(host, 'button', { name: 'Add part or chapter', exact: true })));
    const form = host.querySelector<HTMLFormElement>('.studio-placement-form')!;
    await chooseOption(selectTrigger(form), 'Part');
    const parent = selectTrigger(form, 1);
    await chooseOption(parent, 'Part');
    expect(parent.textContent).toContain('Part');
    const title = getByRole(form, 'textbox', { name: 'Placement title' }) as HTMLInputElement;
    await act(async () => user.type(title, 'Retained part'));
    const submit = getByRole<HTMLButtonElement>(form, 'button', { name: 'Add part', exact: true });
    fresh.mockReturnValue(removed);
    await act(async () => user.click(submit));
    expect(organize).not.toHaveBeenCalled();
    await render(removed);
    expect(title.value).toBe('Retained part');
    expect(parent.textContent).toContain('Choose a destination');
    expect(submit.disabled).toBe(true);
    fresh.mockReturnValue(snapshot);
    await render();
    expect(parent.textContent).toContain('Part');
    fresh.mockReturnValue(removed);
    await render(removed);
    await chooseOption(parent, 'Book root');
    expect(title.value).toBe('Retained part');
    expect(submit.disabled).toBe(false);
    fresh.mockReturnValue(snapshot);
    await render();
    await act(async () => user.click(getByRole(form, 'button', { name: 'Cancel', exact: true })));
    for (const action of ['Rename', 'Remove…']) {
      await chooseOrganizationAction(user, await openOrganizationMenu(user, host, 'Organize Part'), action);
      const currentForm = host.querySelector<HTMLFormElement>('.studio-organization-form')!;
      if (action === 'Rename') {
        await act(async () => user.type(getByRole(currentForm, 'textbox', { name: 'Placement title' }), ' changed'));
      }
      fresh.mockReturnValue(removed);
      await act(async () => user.click(currentForm.querySelector<HTMLButtonElement>('button[type="submit"]')!));
      expect(organize).not.toHaveBeenCalled();
      fresh.mockReturnValue(snapshot);
      await act(async () =>
        user.click(
          getByRole(currentForm, 'button', { name: action === 'Rename' ? 'Cancel' : 'Keep placement', exact: true }),
        ),
      );
    }
  } finally {
    await act(async () => root.unmount());
    organize.mockRestore();
    fresh.mockRestore();
    host.remove();
  }
});

const languageId = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
const languageOwner: HostedOwnedBook = {
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  viewer: { accountId: languageId(1), authnEpoch: 2 },
  item: {
    catalogueId: languageId(2),
    threadId: languageId(3),
    postRevisionId: languageId(4),
    postVisibility: 'draft',
    headRevisionId: languageId(5),
    publicationId: null,
    createdAt: '2026-11-15T01:00:00Z',
  },
};
const chapterId = languageId(6);

async function chapterLanguages(exact: ExactDocument, french: 'absent' | 'attached', limits: BookStructure['limits']) {
  const { catalogueId, headRevisionId: revisionId } = languageOwner.item;
  const structure: BookStructure = {
    catalogueId,
    revision: revisionId,
    canOrganize: true,
    limits,
    placements: [
      {
        occurrenceId: chapterId,
        parentOccurrenceId: null,
        title: 'Chapter',
        defaultLanguage: 'en',
        target: { kind: 'chapter', document: exact },
      },
    ],
  };
  const revision = { catalogueId, revisionId, kind: 'structure', sourceRevisionId: null } as const;
  const canonical = {
    language: 'en',
    title: 'Chapter',
    isDefault: true,
    target: { threadId: languageId(7), ...exact },
  };
  const alternate = {
    language: 'fr',
    title: 'Ouverture',
    isDefault: false,
    target: { threadId: languageId(11), postId: languageId(12), revisionId: languageId(13), sha256: 'b'.repeat(64) },
  };
  const actions = await import('../src/studio/hosted-actions');
  const read = spyOn(actions, 'readHostedDraftLanguages').mockImplementation(
    async ({ data }): Promise<StudioResult<HostedDraftLanguages>> => {
      const { query } = data as HostedDraftLanguageRequest;
      const next = 'cursor' in query && query.cursor !== null;
      expect(data).toEqual({
        catalogueId,
        revisionId,
        occurrenceId: chapterId,
        expectedViewer: languageOwner.viewer,
        locale: 'en',
        query: 'cursor' in query ? { cursor: next && french === 'attached' ? 'en' : null } : { language: 'fr' },
      });
      if ('cursor' in query) {
        const items = next ? [alternate] : [canonical];
        const nextCursor = french === 'attached' && !next ? 'en' : null;
        return { ok: true, value: { ...revision, occurrenceId: chapterId, items, nextCursor } };
      }
      const selected = french === 'attached' ? alternate : canonical;
      return {
        ok: true,
        value: {
          ...revision,
          occurrence: {
            occurrenceId: chapterId,
            parentId: null,
            position: 0,
            kind: 'chapter',
            availability: 'available',
            selectedLanguage: selected.language,
            title: selected.title,
            target: selected.target,
          },
        },
      };
    },
  );
  return { structure, read };
}

test('chapter language form uses an inspected exact saved version and replays an uncertain association without saving a Post', async () => {
  const previousLocale = getLocale();
  setLocale('en', { reload: false });
  const { editionDocumentDigest } = await import('../src/content-editions/edition-model');
  const currentBody = fromPlainText('Current saved body'),
    oldBody = fromPlainText('Earlier saved body');
  const exact = {
    postId: languageId(8),
    revisionId: languageId(9),
    sha256: await editionDocumentDigest(currentBody),
  };
  const historical = {
    exact: { ...exact, revisionId: languageId(10), sha256: await editionDocumentDigest(oldBody) },
    title: 'Saved title',
    body: oldBody,
    mediaIds: [],
    savedAt: '2026-11-15T01:00:00Z',
  };
  const { structure, read } = await chapterLanguages(exact, 'absent', { maxDepth: 3, maxPlacements: 10 });
  const writes: Parameters<BookOrganizerPort['change']>[0][] = [];
  const save = mock(unavailable);
  const bookPort: BookOrganizerPort = {
    canBindChapterLanguage: () => true,
    change: async (input) => {
      writes.push(structuredClone(input));
      return writes.length === 1
        ? { ok: false, error: { kind: 'uncertain', message: 'Recover the same command' } }
        : { ok: true, value: { ...structure, revision: 'associated-head' } };
    },
  };
  const controller = new StudioController(
    {
      visitKey: 'language-association',
      projectId: structure.catalogueId,
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
      initialSelection: {
        revision: { ...historical, exact, body: currentBody },
        permissions: { edit: true, publish: true },
      },
    },
    {
      ...port,
      saveDraft: save,
      versions: async () => ({
        ok: true,
        value: { items: [{ exact: historical.exact, savedAt: historical.savedAt }], nextCursor: null },
      }),
      revision: async () => ({ ok: true, value: historical }),
    },
    bookPort,
  );
  const disconnect = controller.connect();
  const host = document.body.appendChild(document.createElement('main')),
    root = createRoot(host),
    user = userEvent.setup({ document });
  try {
    expect(await controller.navigateVersions('first')).toBe(true);
    expect(await controller.inspectVersion(historical.exact)).toBe(true);
    await act(async () =>
      root.render(<OrganizationHarness controller={controller} chapterLanguageOwner={languageOwner} />),
    );
    await act(async () => user.click(getByRole(host, 'button', { name: 'Organize Chapter', exact: true })));
    await act(async () =>
      user.click(getByRole(document.body, 'menuitem', { name: 'Chapter body languages', exact: true })),
    );
    const form = getByRole(host, 'form', { name: 'Chapter body languages' });
    await act(async () => user.click(getByRole(form, 'button', { name: 'Use saved version · Post · Saved title' })));
    const selected = getByRole(form, 'region', { name: 'Selected saved version' });
    expect(selected.textContent).toContain('The inspected historical version will be attached.');
    const details = await openResourceDetails(selected, 'Exact document version');
    expect(details.textContent).toContain(historical.exact.revisionId);
    expect(details.textContent).toContain(historical.exact.sha256);
    await closeResourceDetails(details);
    await act(async () => user.type(getByRole(form, 'textbox', { name: 'Language code' }), 'fr'));
    expect(getByRole(form, 'button', { name: 'Declare this language as the default' }).hasAttribute('disabled')).toBe(
      true,
    );
    const title = getByRole(form, 'textbox', { name: 'Chapter title in this language' });
    await act(async () => {
      await user.clear(title);
      await user.type(title, 'Ouverture');
    });
    await act(async () => user.click(getByRole(form, 'button', { name: 'Review edit' })));
    const review = getByRole(form, 'region', { name: 'Review edit' });
    expect((await findByRole(review, 'alert')).textContent).toContain('No saved version could be confirmed');
    expect(writes).toHaveLength(0);
    await act(async () => user.click(getByRole(review, 'button', { name: 'Attach or replace for this language' })));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      catalogueId: languageOwner.item.catalogueId,
      expectedRevision: languageOwner.item.headRevisionId,
      change: {
        kind: 'bind-language',
        occurrenceId: chapterId,
        language: 'fr',
        title: 'Ouverture',
        document: historical.exact,
        makeDefault: false,
      },
    });
    await act(async () => user.click(getByRole(form, 'button', { name: 'Recover the same association', exact: true })));
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
    expect(save).not.toHaveBeenCalled();
    expect(controller.snapshot().selected?.source.revision.exact).toEqual(exact);
    expect(controller.snapshot().selected?.body).toBe(currentBody);
  } finally {
    await act(async () => root.unmount());
    read.mockRestore();
    disconnect();
    host.remove();
    setLocale(previousLocale, { reload: false });
  }
});

test('confirmed alternate-language removal targets the reviewed chapter and retains the dirty editor', async () => {
  const previousLocale = getLocale();
  setLocale('en', { reload: false });
  const exact = { postId: languageId(8), revisionId: languageId(9), sha256: 'a'.repeat(64) };
  const { structure, read } = await chapterLanguages(exact, 'attached', { maxDepth: 2, maxPlacements: 10 });
  const writes: Parameters<BookOrganizerPort['change']>[0][] = [];
  const save = mock(unavailable);
  const open = mock(unavailable);
  const create = mock(unavailable);
  const consent = mock(unavailable);
  const controller = new StudioController(
    {
      visitKey: 'remove-chapter-language',
      projectId: structure.catalogueId,
      title: 'Book',
      profile: { kind: 'book', structure },
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: true,
      canPublish: true,
      initialSelection: {
        revision: {
          exact,
          title: 'Saved title',
          body: fromPlainText('Saved body', 'blocks'),
          mediaIds: [],
          savedAt: '2026-11-15T01:00:00Z',
        },
        permissions: { edit: true, publish: true },
      },
    },
    { ...port, saveDraft: save, open, createDraft: create },
    {
      canBindChapterLanguage: () => true,
      createSourceConsent: consent,
      change: async (input) => {
        writes.push(structuredClone(input));
        return writes.length === 1
          ? { ok: false, error: { kind: 'uncertain', message: 'Recover the same command' } }
          : { ok: true, value: { ...structure, revision: 'unbound-head' } };
      },
    },
  );
  const disconnect = controller.connect();
  const unsaved = fromPlainText('Writer text still in the editor', 'blocks');
  controller.changeBody(unsaved);
  const before = controller.snapshot();
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const user = userEvent.setup({ document });
  try {
    await act(async () =>
      root.render(<OrganizationHarness controller={controller} chapterLanguageOwner={languageOwner} />),
    );
    await act(async () => user.click(getByRole(host, 'button', { name: 'Organize Chapter', exact: true })));
    await act(async () =>
      user.click(getByRole(document.body, 'menuitem', { name: 'Chapter body languages', exact: true })),
    );
    const form = getByRole(host, 'form', { name: 'Chapter body languages' });
    const language = getByRole(form, 'textbox', { name: 'Language code' });
    const review = () => getByRole<HTMLButtonElement>(form, 'button', { name: 'Review language removal' });
    const reviewName = 'Remove a language from the draft?';
    await act(async () => {
      await user.clear(getByRole(form, 'textbox', { name: 'Chapter title in this language' }));
      await user.type(language, 'en');
    });
    expect(review().disabled).toBe(true);
    const second = await findByRole(form, 'button', { name: visitedPageName(2) });
    await act(async () => user.click(second));
    expect(await findByRole(form, 'button', { name: /Ouverture/ })).toBeDefined();
    expect((language as HTMLInputElement).value).toBe('en');
    await act(async () => user.click(getByRole(form, 'button', { name: visitedPageName(1) })));
    expect(queryByRole(form, 'button', { name: /Ouverture/ })).toBeNull();
    await act(async () => {
      await user.clear(language);
      await user.type(language, 'fr');
    });
    await act(async () => user.click(review()));
    const confirmation = getByRole(form, 'region', { name: reviewName });
    await findByRole(confirmation, 'heading', { name: 'Current draft · fr' });
    expect(confirmation.textContent).toContain('Ouverture');
    expect(writes).toHaveLength(0);
    await act(async () => user.click(getByRole(confirmation, 'button', { name: 'Keep language' })));
    expect(queryByRole(form, 'region', { name: reviewName })).toBeNull();
    expect(document.activeElement).toBe(review());
    expect(writes).toHaveLength(0);

    await act(async () => user.click(review()));
    const confirm = await findByRole(form, 'button', { name: 'Remove draft language' });
    const snapshot = spyOn(controller, 'snapshot');
    try {
      snapshot.mockReturnValue({ ...before, structure: { ...structure, revision: 'another-head' } });
      await act(async () => confirm.click());
      snapshot.mockReturnValue({
        ...before,
        selected: { ...before.selected!, editorGeneration: before.selected!.editorGeneration + 1 },
      });
      await act(async () => confirm.click());
      expect(writes).toHaveLength(0);
    } finally {
      snapshot.mockRestore();
    }

    await act(async () => user.click(confirm));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      catalogueId: languageOwner.item.catalogueId,
      expectedRevision: languageOwner.item.headRevisionId,
    });
    expect(writes[0]?.change).toEqual({ kind: 'remove-language', occurrenceId: chapterId, language: 'fr' });
    await act(async () => user.click(getByRole(form, 'button', { name: 'Recover the same association' })));
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
    expect(controller.snapshot().structure?.revision).toBe('unbound-head');
    expect(controller.snapshot().selected).toBe(before.selected);
    expect(controller.snapshot().selected?.body).toBe(unsaved);
    expect(save).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(consent).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    read.mockRestore();
    disconnect();
    host.remove();
    setLocale(previousLocale, { reload: false });
  }
});
