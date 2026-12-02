import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { exactCollectionShare, exactCollectionShareFixture } from '../../../kernel/fake/collection-exact-share';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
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

const { collection, original, duplicate, absentId, restricted } = exactCollectionShare;
const memberPath = (collectionId: string, memberId: string) => `/collections/${collectionId}/members/${memberId}`;
const publicPath = memberPath(collection.id, duplicate.id);
const fragment = `#collection-member-${duplicate.id}`;
const exact = exactCollectionShareFixture();
const parent = exactCollectionShareFixture();
const title = duplicate.subject.label.value;
const pointRead = {
  collectionId: collection.id,
  memberId: duplicate.id,
  credentials: 'omit',
  hasAuthorization: false,
  status: 200,
};

let parentHistory: PageStoryContext['router']['history'] | undefined;

function captureParentVisit({ router }: PageStoryContext) {
  parentHistory = router.history;
  return () => {
    if (parentHistory === router.history) parentHistory = undefined;
  };
}

function inspect(occurrence: HTMLElement, label: string) {
  return within(occurrence).getByRole('button', { name: `${m.collection_reading_inspect()}: ${label}`, exact: true });
}

async function copyShare(detail: HTMLElement, click: (button: HTMLElement) => Promise<void>) {
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const copied: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (value: string) => void copied.push(value) },
  });
  try {
    await click(within(detail).getByRole('button', { name: m.collection_reading_share_from_here(), exact: true }));
    await expect(await within(detail).findByText(m.collection_reading_copy_done())).toBeVisible();
    await expect(copied).toHaveLength(1);
    return new URL(copied[0]!);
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
    // The initial session observation replaces the public reading owner and its open inspection.
    await waitFor(() =>
      expect(canvasElement.querySelector('#phone-account-state')).toHaveTextContent(m.account_sign_in()),
    );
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
    const detail = await within(second!).findByRole('region', { name: secondLabel, exact: true });
    await expect(within(detail).getByText(duplicate.note, { exact: true })).toBeVisible();
    const copied = await copyShare(detail, (button) => userEvent.click(button));
    const href = `${copied.pathname}${copied.search}${copied.hash}`;
    await expect(copied.origin).toBe(window.location.origin);
    await expect(href).toBe(`/${getLocale()}${publicPath}?layout=grid${fragment}`);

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
    await userEvent.click(inspect(occurrence, title));
    const pointDetail = within(await within(occurrence).findByRole('region', { name: title, exact: true }));
    await expect(pointDetail.getByText(duplicate.note, { exact: true })).toBeVisible();
    await expect(reading.queryByText(original.note!, { exact: true })).toBeNull();
    await expect(parent.reads).toContainEqual(pointRead);
    for (const read of parent.reads) await expect(read).toEqual(pointRead);
  },
};

export const ReadExactOccurrence: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${publicPath}?layout=grid&cursor=other-window${fragment}`}
      prepareFixture={exact.prepare}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const locale = getLocale();
    const returnHref = `/${locale}${publicPath}?layout=grid${fragment}`;
    const heading = await canvas.findByRole('heading', { level: 1, name: collection.title });
    const main = within(await canvas.findByRole('main'));
    await expect(within(heading).getByRole('link')).toHaveAttribute(
      'href',
      `/${locale}/collections/${collection.id}?layout=grid`,
    );
    const region = within(main.getByRole('region', { name: m.library_collection_members() }));
    await expect(region.getAllByRole('listitem')).toHaveLength(1);
    const occurrence = region.getByRole('listitem');
    await expect(occurrence).toHaveAttribute('id', fragment.slice(1));
    await expect(occurrence.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'grid');

    const subject = within(occurrence).getByRole('link', { name: title, exact: true });
    const subjectAddress = new URL(subject.getAttribute('href')!, window.location.origin);
    await expect(subjectAddress.pathname).toContain(`/subjects/${original.subjectId}/`);
    await expect(subjectAddress.searchParams.get('via')).toBe(returnHref);

    await userEvent.click(inspect(occurrence, title));
    const detail = await within(occurrence).findByRole('region', { name: title, exact: true });
    await expect(within(detail).getByText(duplicate.note, { exact: true })).toBeVisible();
    await expect(main.queryByText(original.note!, { exact: true })).toBeNull();
    const copied = await copyShare(detail, (button) => userEvent.click(button));
    await expect(copied.href).toBe(new URL(returnHref, window.location.origin).href);

    await expect(exact.reads).toContainEqual(pointRead);
    const readsBeforeReturn = exact.reads.length;
    await userEvent.click(subject);
    const back = await waitFor(() => {
      const link = canvas
        .getAllByRole('link', { name: m.recording_reader_return(), exact: true })
        .find((candidate) => candidate.getAttribute('href') === returnHref);
      expect(link).toBeDefined();
      return link!;
    });
    await userEvent.click(back);
    const returned = within(await canvas.findByRole('region', { name: m.library_collection_members() })).getByRole(
      'listitem',
    );
    await expect(returned).toHaveAttribute('id', fragment.slice(1));
    await expect(returned.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'grid');
    await waitFor(() => expect(exact.reads.length).toBeGreaterThan(readsBeforeReturn));
    for (const read of exact.reads) await expect(read).toEqual(pointRead);
  },
};

function unavailable(collectionId: string, memberId: string, visitor: 'Signed Out' | 'Signed In'): Story {
  const fixture = exactCollectionShareFixture();
  return {
    render: () => (
      <PageStory visitor={visitor} path={memberPath(collectionId, memberId)} prepareFixture={fixture.prepare} />
    ),
    play: async ({ canvas }) => {
      const main = within(await canvas.findByRole('main'));
      await expect(await main.findByRole('heading', { level: 1, name: m.not_found_heading() })).toBeVisible();
      await expect(main.queryByText(collection.title)).toBeNull();
      await expect(main.queryByText(restricted.title)).toBeNull();
      await expect(main.queryByText(duplicate.note)).toBeNull();
      await expect(main.queryByRole('region', { name: m.library_collection_members() })).toBeNull();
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
