import { memberPageLabel } from '../../../library/collections/directory/collection-page-trail';
import { listReadingDestination } from '../../../library/collections/collection-list-link';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { exactCollectionShare, exactCollectionShareFixture } from '../../../kernel/fake/collection-exact-share';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareCollectionSave, prepareSavedCollection } from '../../../kernel/fake/favorite-records';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Lists/Collections/Exact Member Share',
  id: 'pages-collection-exact-member-share',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Share an exact occurrence from the public Collection and read it at its installed address.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const { collection, original, duplicate, laterPageCursor, absentId, restricted } = exactCollectionShare;
const memberPath = (collectionId: string, memberId: string) => `/collections/${collectionId}/members/${memberId}`;
const publicPath = memberPath(collection.id, duplicate.id);
const fragment = `#collection-member-${duplicate.id}`;
const exact = exactCollectionShareFixture();
const parent = exactCollectionShareFixture();
const locator = exactCollectionShareFixture({ paginated: true });
const title = duplicate.subject.label.value;
const duplicateNoteText = duplicate.note.replace(/\s+/g, ' ');
const pointRead = {
  collectionId: collection.id,
  memberId: duplicate.id,
  credentials: 'omit',
  hasAuthorization: false,
  status: 200,
};

let parentHistory: PageStoryContext['router']['history'] | undefined;
let locatorHistory: PageStoryContext['router']['history'] | undefined;

function captureParentVisit({ router }: PageStoryContext) {
  parentHistory = router.history;
  return () => {
    if (parentHistory === router.history) parentHistory = undefined;
  };
}

function captureLocatorVisit({ router }: PageStoryContext) {
  locatorHistory = router.history;
  return () => {
    if (locatorHistory === router.history) locatorHistory = undefined;
  };
}

function inspect(occurrence: HTMLElement, label: string) {
  return within(occurrence).getByRole('button', { name: `${m.collection_reading_inspect()}: ${label}` });
}

async function expectSharedNote(occurrence: HTMLElement) {
  const note = occurrence.querySelector<HTMLElement>('[data-slot="collection-member-note"]')!;
  await expect(note).toBeVisible();
  await expect(note).toHaveTextContent(duplicate.note, { normalizeWhitespace: false });
  const reading = within(occurrence);
  await expect(reading.getByText(m.collection_reading_note(), { exact: true })).toBeVisible();
  await expect(reading.getAllByText(duplicateNoteText, { exact: true })).toHaveLength(1);
  await expect(note.scrollHeight).toBeLessThanOrEqual(note.clientHeight + 1);
  await expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth + 1);
  await expect(note.clientWidth).toBeGreaterThan(occurrence.closest('[data-collection-members]')!.clientWidth / 2);
}

async function copyShare(detail: HTMLElement, expected: string, click: (button: HTMLElement) => Promise<void>) {
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const copied: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (value: string) => void copied.push(value) },
  });
  try {
    await click(within(detail).getByRole('button', { name: m.collection_reading_share_from_here() }));
    await expect(await within(detail).findByText(m.collection_reading_copy_done())).toBeVisible();
    // Main accepts the copied link and rejects the same path on the preview host.
    const main = browserPublicOrigin();
    const local = new URL(expected, window.location.origin);
    await expect(listReadingDestination(local.href, main, getLocale())).toBeUndefined();
    await expect(copied).toEqual([main + expected]);
    const destination = listReadingDestination(copied[0]!, main, getLocale());
    await expect(destination).toBe(expected);
    return destination!;
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
}

export const ShareFromCollection: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`/collections/${collection.id}?layout=grid`}
      prepareFixture={parent.prepare}
      onReady={captureParentVisit}
    />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const region = await waitFor(() => {
      const reading = canvasElement.querySelector<HTMLElement>('[data-slot="collection-reading-region"]');
      expect(reading).toBeVisible();
      return within(reading!);
    });
    const secondLabel = m.library_member_occurrence({ title, position: 2 });
    const items = region.getAllByRole('listitem');
    await expect(items).toHaveLength(2);
    const [first, second] = items;
    await expect(first).toHaveAttribute('id', `collection-member-${original.id}`);
    await expect(second).toHaveAttribute('id', fragment.slice(1));
    await expect(parent.reads).toHaveLength(0);

    await userEvent.click(inspect(second!, secondLabel));
    const detail = await within(second!).findByRole('region', { name: secondLabel });
    const note = within(detail).getByText(duplicateNoteText, { exact: true });
    await expect(note).toBeVisible();
    const grid = second!.closest('[data-collection-members]')!;
    await expect(note.clientWidth).toBeGreaterThan(Math.min(480, grid.clientWidth / 2));
    const href = await copyShare(detail, `/${getLocale()}${publicPath}?layout=grid${fragment}`, (button) =>
      userEvent.click(button),
    );
    await expect(note).toBeVisible();

    await expect(parentHistory).toBeDefined();
    parentHistory!.push(href);
    const point = await waitFor(() => {
      const surface = canvasElement.querySelector<HTMLElement>('[data-collection-shared-member]');
      expect(surface).toBeVisible();
      return surface!;
    });
    const reading = within(point);
    const occurrence = reading.getByRole('listitem');
    await expect(reading.getAllByRole('listitem')).toHaveLength(1);
    await expect(occurrence).toHaveAttribute('id', fragment.slice(1));
    await expect(occurrence.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'grid');
    await expectSharedNote(occurrence);
    await expect(inspect(occurrence, title)).toHaveAttribute('aria-expanded', 'false');
    await expect(reading.queryByText(original.note!, { exact: true })).toBeNull();
    await expect(parent.reads).toContainEqual(pointRead);
    for (const read of parent.reads) await expect(read).toEqual(pointRead);
  },
};

export const ReadExactOccurrence: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${publicPath}?layout=list&cursor=other-window${fragment}`}
      prepareFixture={exact.prepare}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const locale = getLocale();
    const returnHref = `/${locale}${publicPath}?layout=list${fragment}`;
    const heading = await canvas.findByRole('heading', { level: 1, name: collection.title });
    const main = within(await canvas.findByRole('main'));
    await expect(within(heading).getByRole('link')).toHaveAttribute(
      'href',
      `/${locale}/collections/${collection.id}?layout=list`,
    );
    const region = within(main.getByRole('region', { name: m.library_collection_members() }));
    await expect(region.getAllByRole('listitem')).toHaveLength(1);
    const occurrence = region.getByRole('listitem');
    await expect(occurrence).toHaveAttribute('id', fragment.slice(1));
    await expect(occurrence.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'list');

    const subject = within(occurrence).getByRole('link', { name: title });
    const artwork = occurrence.querySelector<HTMLElement>('[data-slot="cover"]')!;
    artwork.scrollIntoView({ block: 'center' });
    const { x, y, width, height } = artwork.getBoundingClientRect();
    await expect(artwork.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)?.closest('a')).toBe(subject);
    const subjectAddress = new URL(subject.getAttribute('href')!, window.location.origin);
    await expect(subjectAddress.pathname).toContain(`/subjects/${original.subjectId}/`);
    await expect(subjectAddress.searchParams.get('via')).toBe(returnHref);

    const opener = inspect(occurrence, title);
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expectSharedNote(occurrence);
    opener.focus();
    await userEvent.keyboard('{Enter}');
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    const detail = await within(occurrence).findByRole('region', { name: title });
    await expectSharedNote(occurrence);
    await expect(main.queryByText(original.note!, { exact: true })).toBeNull();
    await copyShare(detail, returnHref, async (button) => {
      button.focus();
      await userEvent.keyboard('{Enter}');
    });
    await expect(within(detail).getByRole('button', { name: m.collection_reading_share_from_here() })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(opener).toHaveFocus();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expect(within(occurrence).queryByRole('region', { name: title })).toBeNull();
    await expectSharedNote(occurrence);

    await expect(exact.reads).toContainEqual(pointRead);
    const readsBeforeReturn = exact.reads.length;
    subject.focus();
    await userEvent.keyboard('{Enter}');
    const back = await waitFor(() => {
      const link = canvas
        .getAllByRole('link', { name: m.rw_collections_back() })
        .find((candidate) => candidate.getAttribute('href') === returnHref);
      expect(link).toBeDefined();
      return link!;
    });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = within(await canvas.findByRole('region', { name: m.library_collection_members() })).getByRole(
      'listitem',
    );
    await expect(returned).toHaveAttribute('id', fragment.slice(1));
    await expect(returned.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'list');
    await expectSharedNote(returned);
    await waitFor(() => expect(exact.reads.length).toBeGreaterThan(readsBeforeReturn));
    for (const read of exact.reads) await expect(read).toEqual(pointRead);
  },
};

async function expectNoShareContent(main: HTMLElement) {
  const page = within(main);
  await expect(await page.findByRole('heading', { level: 1, name: m.not_found_heading() })).toBeVisible();
  await expect(page.queryByText(collection.title)).toBeNull();
  await expect(page.queryByText(restricted.title)).toBeNull();
  await expect(page.queryByText(duplicateNoteText, { exact: true })).toBeNull();
  await expect(page.queryByRole('region', { name: m.library_collection_members() })).toBeNull();
  await expect(main.querySelector('[data-collection-shared-member], [data-slot="collection-member-note"]')).toBeNull();
}

function unavailable(collectionId: string, memberId: string, visitor: 'Signed Out' | 'Signed In'): Story {
  const fixture = exactCollectionShareFixture();
  return {
    render: () => (
      <PageStory visitor={visitor} path={memberPath(collectionId, memberId)} prepareFixture={fixture.prepare} />
    ),
    play: async ({ canvas }) => {
      await expectNoShareContent(await canvas.findByRole('main'));
      await expect(fixture.reads).toContainEqual({
        collectionId,
        memberId,
        credentials: 'omit',
        hasAuthorization: false,
        status: 404,
      });
    },
  };
}

export const MissingOccurrence = unavailable(collection.id, absentId, 'Signed Out');
export const RestrictedCollection = unavailable(restricted.id, duplicate.id, 'Signed In');

function unavailableAfterVisit(disposition: 'withdrawn' | 'private'): Story {
  const fixture = exactCollectionShareFixture();
  let history: PageStoryContext['router']['history'] | undefined;
  function captureVisit({ router }: PageStoryContext) {
    history = router.history;
    return () => {
      if (history === router.history) history = undefined;
    };
  }
  return {
    render: () => (
      <PageStory
        visitor="Signed Out"
        path={`${publicPath}${fragment}`}
        prepareFixture={fixture.prepare}
        onReady={captureVisit}
      />
    ),
    play: async ({ canvas, userEvent }) => {
      const reading = within(await canvas.findByRole('region', { name: m.library_collection_members() }));
      const occurrence = reading.getByRole('listitem');
      await expect(occurrence).toHaveAttribute('id', fragment.slice(1));
      await expectSharedNote(occurrence);
      await expect(fixture.reads).toContainEqual(pointRead);
      await userEvent.click(within(occurrence).getByRole('link', { name: title }));
      await waitFor(() => {
        const href = `/${getLocale()}${publicPath}${fragment}`;
        expect(
          canvas
            .getAllByRole('link', { name: m.rw_collections_back() })
            .some((link) => link.getAttribute('href') === href),
        ).toBe(true);
      });
      const readsBeforeReturn = fixture.reads.length;
      await expect(history).toBeDefined();
      const denied = Promise.withResolvers<void>();
      fixture.setDisposition(disposition, denied.promise);
      try {
        history!.back();
        await waitFor(() => expect(fixture.reads.length).toBeGreaterThan(readsBeforeReturn));
        await expect(canvas.queryByText(duplicateNoteText, { exact: true })).toBeNull();
        await expect(canvas.queryByRole('region', { name: m.library_collection_members() })).toBeNull();
      } finally {
        denied.resolve();
      }
      await expectNoShareContent(await canvas.findByRole('main'));
      const returnedReads = fixture.reads.slice(readsBeforeReturn);
      await expect(returnedReads.length).toBeGreaterThan(0);
      for (const read of returnedReads) await expect(read).toEqual({ ...pointRead, status: 404 });
    },
  };
}

export const WithdrawnAfterVisit = unavailableAfterVisit('withdrawn');
export const PrivateAfterVisit = unavailableAfterVisit('private');

async function contextLink(page: ReturnType<typeof within>) {
  const link = await page.findByRole('link', { name: m.collection_reading_find_in_collection() });
  if (!(link instanceof HTMLAnchorElement) || !link.getAttribute('href'))
    throw new Error('The Collection context link must have a destination');
  return link;
}

async function expectReadingOrder(canvasElement: HTMLElement, memberIds: string[]) {
  return waitFor(async () => {
    const area = canvasElement.querySelector<HTMLElement>('[data-slot="collection-reading-region"]');
    await expect(area).toBeVisible();
    const reading = within(area!);
    const rows = reading.getAllByRole('listitem');
    await expect(rows.map((row) => row.dataset.collectionMemberId)).toEqual(memberIds);
    return rows;
  });
}

export const FindExactOccurrenceInCollection: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`/collections/${collection.id}?layout=list`}
      prepareFixture={locator.prepare}
      onReady={captureLocatorVisit}
    />
  ),
  play: async ({ canvas, canvasElement, globals, userEvent }) => {
    await expectReadingOrder(canvasElement, [original.id]);
    const more = await canvas.findByRole('link', {
      name: (name) => name.startsWith(memberPageLabel(m.library_next_page())),
    });
    await userEvent.click(more);
    const [source] = await expectReadingOrder(canvasElement, [duplicate.id]);
    await expect(locator.listCursors).toContain(null);
    await expect(locator.listCursors).toContain(laterPageCursor);

    const label = m.library_member_occurrence({ title, position: 1 });
    await userEvent.click(inspect(source!, label));
    const details = await within(source!).findByRole('region', { name: label });
    const shareAddress = await copyShare(details, `/${getLocale()}${publicPath}${fragment}`, (button) =>
      userEvent.click(button),
    );
    locatorHistory!.push(shareAddress);

    const locate = await contextLink(canvas);
    const [landing] = await expectReadingOrder(canvasElement, [duplicate.id]);
    await expectSharedNote(landing!);
    const target = new URL(locate.href, window.location.origin);
    await expect(target.pathname).toBe(`/${getLocale()}${publicPath}`);
    await expect(target.searchParams.get('view')).toBe('context');
    await expect(target.searchParams.has('layout')).toBe(false);
    await expect(target.searchParams.has('cursor')).toBe(false);
    await expect(landing!.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'list');
    await expect(locator.contextReads).toHaveLength(0);
    const listReadsBeforeContext = locator.listCursors.length;
    async function activate(action: HTMLElement) {
      if (globals.viewport?.value === 'phone390') {
        await userEvent.click(action);
      } else {
        action.focus();
        await userEvent.keyboard('{Enter}');
      }
    }

    await activate(locate);
    const [earlier, chosen] = await expectReadingOrder(canvasElement, [original.id, duplicate.id]);
    await waitFor(() => expect(chosen).toHaveFocus());
    await expect(earlier!.querySelector('[data-collection-note-available]')).toHaveTextContent(original.note!);
    await expect(chosen!.querySelector('[data-collection-note-available]')).toHaveTextContent(duplicateNoteText);
    await expect(locator.contextReads).toContainEqual(pointRead);
    await expect(locator.listCursors).toHaveLength(listReadsBeforeContext);

    locatorHistory!.back();
    const returnAction = await contextLink(canvas);
    await expect(returnAction.href).toBe(target.href);
    locator.reorder();
    const readsBeforeReorder = locator.contextReads.length;
    await activate(returnAction);
    const [relocated] = await expectReadingOrder(canvasElement, [duplicate.id, original.id]);
    await waitFor(() => expect(relocated).toHaveFocus());
    await expect(relocated!.querySelector('[data-collection-note-available]')).toHaveTextContent(duplicateNoteText);
    await expect(locator.contextReads.length).toBeGreaterThan(readsBeforeReorder);
    await expect(locator.listCursors).toHaveLength(listReadsBeforeContext);
    for (const read of locator.contextReads) await expect(read).toEqual(pointRead);
  },
};

function contextUnavailableAfterVisit(disposition: 'withdrawn' | 'private'): Story {
  const fixture = exactCollectionShareFixture();
  let history: PageStoryContext['router']['history'] | undefined;
  function captureVisit({ router }: PageStoryContext) {
    history = router.history;
    return () => {
      if (history === router.history) history = undefined;
    };
  }
  return {
    render: () => (
      <PageStory
        visitor={disposition === 'private' ? 'Signed In' : 'Signed Out'}
        path={`${publicPath}?view=context&layout=list`}
        prepareFixture={fixture.prepare}
        onReady={captureVisit}
      />
    ),
    play: async ({ canvas, canvasElement, userEvent }) => {
      const [, occurrence] = await expectReadingOrder(canvasElement, [original.id, duplicate.id]);
      await waitFor(() => expect(occurrence).toHaveFocus());
      await expect(fixture.contextReads).toContainEqual(pointRead);
      const subject = within(occurrence!).getByRole('link', { name: title });
      await userEvent.click(subject);
      await waitFor(() => {
        expect(history?.location.pathname).toContain(`/subjects/${duplicate.subjectId}/`);
        expect(canvas.queryByRole('region', { name: m.library_collection_members() })).toBeNull();
      });

      const readsBeforeReturn = fixture.contextReads.length;
      const denied = Promise.withResolvers<void>();
      fixture.setDisposition(disposition, denied.promise);
      try {
        history!.back();
        await waitFor(() => expect(fixture.contextReads.length).toBeGreaterThan(readsBeforeReturn));
        await expect(canvas.queryByText(collection.title)).toBeNull();
        await expect(canvas.queryByText(duplicateNoteText, { exact: true })).toBeNull();
        await expect(canvas.queryByRole('region', { name: m.library_collection_members() })).toBeNull();
      } finally {
        denied.resolve();
      }
      await expectNoShareContent(await canvas.findByRole('main'));
      for (const read of fixture.contextReads.slice(readsBeforeReturn)) {
        await expect(read).toEqual({ ...pointRead, status: 404 });
      }
      await expect(fixture.listCursors).toHaveLength(0);
    },
  };
}

export const WithdrawnContextAfterVisit = contextUnavailableAfterVisit('withdrawn');
export const PrivateContextAfterVisit = contextUnavailableAfterVisit('private');

const movedGuide = exactCollectionShareFixture({ paginated: 'sparse' });

export const MovedEntry: Story = {
  name: 'Find a reading guide entry that moved off this page',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`/collections/${collection.id}?layout=grid&cursor=${laterPageCursor}${fragment}`}
      prepareFixture={() => {
        const close = movedGuide.prepare();
        movedGuide.moveLaterEntry('empty');
        return close;
      }}
    />
  ),
  play: async ({ canvas }) => {
    await expect(await contextLink(canvas)).toBeVisible();
    await expect(canvas.getByText(m.library_dynamic_page_reader_empty())).toBeVisible();
    await expect(movedGuide.contextReads).toHaveLength(0);
  },
};

function returnToGuide(change: 'empty' | 'restart' | 'private'): Story {
  const guide = exactCollectionShareFixture({ paginated: 'sparse' });
  const grid = change !== 'restart';
  return {
    tags: ['!dev', 'interaction'],
    render: () => (
      <PageStory
        visitor="Signed Out"
        path={`/collections/${collection.id}${grid ? '?layout=grid' : ''}`}
        prepareFixture={guide.prepare}
        onReady={captureLocatorVisit}
      />
    ),
    play: async ({ canvas, canvasElement, globals, userEvent }) => {
      async function activate(link: HTMLElement) {
        if (globals.viewport?.value === 'phone390') await userEvent.click(link);
        else {
          link.focus();
          await userEvent.keyboard('{Enter}');
        }
      }
      const next = () =>
        canvas.findByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) });
      const visit = async () => {
        const [row] = await expectReadingOrder(canvasElement, [duplicate.id]);
        await expect(row!).toHaveTextContent(duplicateNoteText);
        await activate(within(row!).getByRole('link', { name: title }));
        return waitFor(() => {
          const back = canvas
            .getAllByRole('link', { name: m.rw_collections_back() })
            .find((link) => link.getAttribute('href')?.endsWith(fragment));
          expect(back).toBeDefined();
          return back!;
        });
      };
      await expectReadingOrder(canvasElement, [original.id]);
      await activate(await next());
      await canvas.findByText(m.library_dynamic_page_reader_empty());
      await activate(await next());
      const back = await visit();
      const history = locatorHistory!;
      const later = new URL(back.getAttribute('href')!, window.location.origin);
      await expect(later.searchParams.get('cursor')).toBe(laterPageCursor);
      await expect(guide.listCursors).toContain(exactCollectionShare.sparseCursor);
      if (change === 'private') {
        const pending = Promise.withResolvers<void>();
        guide.setDisposition('private', pending.promise);
        try {
          history.back();
          await waitFor(() => expect(guide.deniedListReads()).toBeGreaterThan(0));
          await expect(canvas.queryByText(collection.title)).toBeNull();
          await expect(canvas.queryByRole('region', { name: m.library_collection_members() })).toBeNull();
        } finally {
          pending.resolve();
        }
        await expectNoShareContent(await canvas.findByRole('main'));
        await expect(canvas.queryByRole('link', { name: m.collection_reading_find_in_collection() })).toBeNull();
        return;
      }
      if (change === 'empty') {
        history.back();
        const [returned] = await expectReadingOrder(canvasElement, [duplicate.id]);
        await waitFor(() => expect(returned).toHaveFocus());
        await expect(history.location.href).toBe(later.pathname + later.search + later.hash);
        await visit();
      }
      guide.moveLaterEntry(change);
      if (change === 'empty') history.back();
      else await activate(back);
      const locate = await contextLink(canvas);
      await expect(canvas.getByText(m.library_collection_return_missing_occurrence())).toBeVisible();
      if (change === 'empty') {
        await expect(await next()).toHaveAttribute('href', expect.stringContaining(exactCollectionShare.movedCursor));
      } else {
        await expect(canvas.getByText(m.library_collections_cursor_reset())).toBeVisible();
        const [sameWork] = await expectReadingOrder(canvasElement, [original.id]);
        await expect(sameWork).not.toHaveFocus();
      }
      const address = new URL(locate.href);
      await expect(address.pathname).toBe(`/${getLocale()}${publicPath}`);
      await expect(address.searchParams.has('cursor')).toBe(false);
      await expect(address.searchParams.get('view')).toBe('context');
      await expect(guide.contextReads).toHaveLength(0);
      const reads = guide.listCursors.length;
      await activate(locate);
      const [anchor] = await expectReadingOrder(canvasElement, [duplicate.id]);
      await waitFor(() => expect(anchor).toHaveFocus());
      await expectSharedNote(anchor!);
      await expect(anchor!.closest('[data-collection-members]')).toHaveAttribute(
        'data-collection-layout',
        grid ? 'grid' : 'list',
      );
      await expect(guide.contextReads).toEqual([pointRead]);
      await expect(guide.listCursors).toHaveLength(reads);
    },
  };
}

export const ReturnToMovedEntry = returnToGuide('empty');
export const ReturnAfterRestart = returnToGuide('restart');
export const PrivateListAfterVisit = returnToGuide('private');

const saved = exactCollectionShareFixture();
const privateNote = 'Bring my translation to the next reading group.';
const reader = '01a17a3a-20f5-72aa-9f14-f4cc56678189';

let newSave: ReturnType<typeof prepareCollectionSave>;

function savedCollection(start: 'public' | 'private' | 'unsaved'): Story {
  function prepareVisit() {
    const release = prepareStoryServerRequests();
    const closeShare = saved.prepare();
    if (start === 'private') saved.setDisposition('private', Promise.resolve());
    let closeFavorites: () => void;
    if (start === 'unsaved') {
      newSave = prepareCollectionSave(reader, saved.collectionVisible, exactCollectionShare.namesake);
      closeFavorites = newSave.close;
    } else {
      closeFavorites = prepareSavedCollection(getLocale(), privateNote, saved.collectionVisible);
    }
    return () => {
      closeFavorites();
      closeShare();
      release();
    };
  }
  return {
    parameters: {
      admitted: [
        'personal_library',
        'collections',
        'content_favorite.list',
        ...(start === 'unsaved' ? ['content_favorite.save'] : []),
        'content_favorite.states',
        'content_favorite.remove',
        'content_favorite.update',
        'content_favorite.records',
      ],
    },
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={reader}
        credentialMode="session"
        nativeFavorites
        path={start === 'unsaved' ? `/collections/${collection.id}` : '/favorites'}
        prepareFixture={prepareVisit}
        onReady={captureParentVisit}
      />
    ),
  };
}

export const SavedCollection: Story = {
  ...savedCollection('public'),
  name: 'Reader saved another member’s public collection',
};

export const SavedCollectionNowPrivate: Story = {
  ...savedCollection('private'),
  name: 'Reader’s note after the collection becomes private',
};

export const ReturnToSavedCollection: Story = {
  ...SavedCollection,
  name: 'Reopen a shared selection and return to Favorites after access changes',
  tags: ['!dev', 'interaction'],
  async play({ canvas, canvasElement, userEvent }) {
    const row = async () => (await canvas.findByText(privateNote)).closest('li')!;
    const first = await row();
    const savedId = first.dataset.favoriteId!;
    const book = () =>
      canvasElement.querySelector<HTMLAnchorElement>(`a[data-saved-source][href*="/subjects/${duplicate.subjectId}/"]`);
    const otherHref = book()!.href;
    const history = parentHistory!;
    const source = within(first).getByRole('link', { name: collection.title });
    const parentHref = `/${getLocale()}/collections/${collection.id}`;
    await expect(source).toHaveAttribute('href', parentHref);
    await userEvent.click(source);
    await canvas.findByRole('button', { name: m.library_follow_privately() });
    const actions = canvas.getByRole('button', { name: m.library_collection_actions() });
    await userEvent.click(actions);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(body.getByText(m.favorites_unsave_link(), { exact: true })).toBeVisible());
    await expect(body.queryByText(m.rwcountshelf_followers())).toBeNull();
    await expect(canvasElement.querySelector('[data-collection-edit]')).toBeNull();
    await userEvent.keyboard('{Escape}');
    history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: collection.title })).toHaveFocus());

    // The reader also received an exact member link. Their Favorite addresses the parent only.
    const address = `/${getLocale()}${publicPath}${fragment}`;
    history.push(address);
    const reading = within(await canvas.findByRole('region', { name: m.library_collection_members() }));
    const member = reading.getByRole('listitem');
    await expect(member).toHaveAttribute('id', fragment.slice(1));
    await expectSharedNote(member);
    await expect(canvas.queryByText(privateNote)).toBeNull();
    await expect(canvas.getByRole('link', { name: collection.title })).toHaveAttribute('href', parentHref);
    await expect(saved.reads).toContainEqual(pointRead);
    history.back();
    await expect(await row()).toHaveAttribute('data-favorite-id', savedId);

    saved.setDisposition('private', Promise.resolve());
    history.push(address);
    await canvas.findByRole('heading', { level: 1, name: m.not_found_heading() });
    await expectNoShareContent(canvas.getByRole('main'));
    await expect(canvas.queryByText(privateNote)).toBeNull();
    await expect(saved.reads).toContainEqual({ ...pointRead, status: 404 });
    history.back();
    const returned = await row();
    await expect(returned).toHaveAttribute('data-favorite-id', savedId);
    const unavailable = within(returned);
    await expect(await unavailable.findByText(m.favorites_content_unavailable())).toBeVisible();
    await expect(unavailable.queryByRole('link')).toBeNull();
    await expect(canvas.queryByText(collection.title)).toBeNull();
    await expect(canvas.queryByText(duplicateNoteText)).toBeNull();
    const other = book();
    await expect(other).toBeVisible();
    await expect(other?.href).toBe(otherHref);
    await userEvent.click(
      unavailable.getByRole('button', { name: (name) => name.startsWith(m.library_copy_more_actions()) }),
    );
    await expect(unavailable.getByRole('button', { name: m.favorites_edit_note() })).toBeEnabled();
  },
};

export const SavePublicCollection: Story = {
  ...savedCollection('unsaved'),
  name: 'Save a public reading list with a familiar title',
};

export const SaveAndFindCollection: Story = {
  ...SavePublicCollection,
  name: 'Find the list just saved among two with the same title',
  tags: ['!dev', 'interaction'],
  async play({ canvas, canvasElement, userEvent }) {
    const body = within(canvasElement.ownerDocument.body);
    const parentHref = `/${getLocale()}/collections/${collection.id}`;
    const siblingHref = `/${getLocale()}/collections/${exactCollectionShare.namesake.id}`;
    await canvas.findByRole('button', { name: m.library_follow_privately() });
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_actions() }));
    const save = await body.findByText(m.favorites_save(), { exact: true });
    await waitFor(() => expect(save).toBeVisible());
    await userEvent.click(save);
    const receipt = await body.findByText([m.favorites_heading(), m.library_visibility_private()].join(' · '));
    await waitFor(() => expect(receipt).toBeVisible());
    await expect(canvasElement.ownerDocument.querySelector('[data-slot="toast-title"] bdi')).toHaveTextContent(
      collection.title,
    );
    await expect(newSave.state.writes).toHaveLength(1);
    const [savedId] = newSave.state.writes;

    // A move from another device changed manual order while the reader was away from Favorites.
    newSave.moveNamesakeFirst();
    const account =
      canvas.queryByRole('button', { name: m.shell_you() }) ?? canvas.getByRole('button', { name: m.account_menu() });
    await userEvent.click(account);
    const favorites = await body.findByRole('link', { name: m.favorites_heading() });
    await waitFor(() => expect(body.getByText('Avery Reader')).toBeVisible());
    await waitFor(() => expect(favorites).toBeVisible());
    await userEvent.click(favorites);
    const marked = async () => (await canvas.findByText(m.favorites_last_save())).closest('li')!;
    const chosen = await marked();
    const history = parentHistory!;
    const source = within(chosen).getByRole('link', { name: collection.title + ' · ' + m.favorites_last_save() });
    const links = canvas.getAllByRole('link', { name: (name) => name.startsWith(collection.title) });
    await expect(links).toHaveLength(2);
    await expect(links[0]).toHaveAttribute('href', siblingHref);
    await expect(links[0]).toHaveAccessibleName(collection.title);
    await expect(source).toHaveAttribute('href', parentHref);
    await expect(chosen).toHaveAttribute('data-favorite-id', savedId);
    await expect(newSave.state.reads).toBeGreaterThan(0);
    const reads = newSave.state.reads;
    await userEvent.click(source);
    await canvas.findByRole('button', { name: m.library_follow_privately() });
    await expect(history.location.href).toBe(parentHref);
    await expect(canvas.getByRole('main')).toHaveTextContent('Mira Okabe');

    saved.setDisposition('private', Promise.resolve());
    history.back();
    const hidden = await marked();
    await waitFor(() => expect(hidden).toHaveFocus());
    await expect(newSave.state.reads).toBeGreaterThan(reads);
    await expect(hidden).toHaveAttribute('data-favorite-id', savedId);
    await expect(within(hidden).getByText(m.favorites_content_unavailable())).toBeVisible();
    await expect(within(hidden).queryByRole('link')).toBeNull();
    await expect(hidden).not.toHaveTextContent(collection.title);
    await expect(canvas.getByRole('main')).not.toHaveTextContent('Mira Okabe');
    const other = canvas.getByRole('link', { name: collection.title });
    await expect(other).toHaveAttribute('href', siblingHref);
    await expect(canvas.getAllByText(m.favorites_last_save())).toHaveLength(1);
    await expect(newSave.state.writes).toHaveLength(1);
  },
};
