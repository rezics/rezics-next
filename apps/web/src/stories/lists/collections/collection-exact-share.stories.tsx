import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { exactCollectionShare, exactCollectionShareFixture } from '../../../kernel/fake/collection-exact-share';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Lists/Collections/Exact Member Share',
  id: 'pages-collection-exact-member-share',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The installed public member address reads one synthetic Collection occurrence and conceals unavailable addresses.',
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

    const subject = within(occurrence).getByRole('link', { name: duplicate.subject.label.value });
    const subjectAddress = new URL(subject.getAttribute('href')!, window.location.origin);
    await expect(subjectAddress.pathname).toContain(`/subjects/${original.subjectId}/`);
    await expect(subjectAddress.searchParams.get('via')).toBe(returnHref);

    await userEvent.click(within(occurrence).getByRole('button', { name: m.collection_reading_inspect() }));
    const note = occurrence.querySelector('[data-slot="collection-member-note"]');
    await expect(note).toHaveTextContent(duplicate.note);
    await expect(main.queryByText(original.note!)).toBeNull();

    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const copied: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => void copied.push(value) },
    });
    try {
      await userEvent.click(within(occurrence).getByRole('button', { name: m.collection_reading_share_from_here() }));
      await expect(await within(occurrence).findByText(m.collection_reading_copy_done())).toBeVisible();
      await expect(copied).toEqual([new URL(returnHref, window.location.origin).href]);
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }

    const read = {
      collectionId: collection.id,
      memberId: duplicate.id,
      credentials: 'omit',
      hasAuthorization: false,
      status: 200,
    };
    await expect(exact.reads).toContainEqual(read);
    const readsBeforeReturn = exact.reads.length;
    await userEvent.click(subject);
    const [back] = await canvas.findAllByRole('link', { name: m.recording_reader_return() });
    await expect(back).toHaveAttribute('href', returnHref);
    await userEvent.click(back!);
    const returned = within(await canvas.findByRole('region', { name: m.library_collection_members() })).getByRole(
      'listitem',
    );
    await expect(returned).toHaveAttribute('id', fragment.slice(1));
    await expect(returned.closest('[data-collection-members]')).toHaveAttribute('data-collection-layout', 'grid');
    await waitFor(() => expect(exact.reads.length).toBeGreaterThan(readsBeforeReturn));
    for (const pointRead of exact.reads) await expect(pointRead).toEqual(read);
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
