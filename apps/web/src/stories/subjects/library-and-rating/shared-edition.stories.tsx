import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { bookStoryEntry, prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { memberShelfFixture } from '../../../kernel/fake/library-member-fixture';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { atlasEditions, book, bookEditions, bookSubjectMap, bookSummary } from '../../../kernel/fixtures/book-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { prepareBookVisit } from '../../support/book-showcase-story';
import { bookShelfState, visitGuestShelf } from '../../support/book-shelf';
import { chooseSelectValue } from '../../support/select-option';

const meta = {
  title: 'Subjects/Library and Rating/Shared Edition',
  id: 'pages-subjects-shared-edition',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'collections', 'reading_progress'],
    docs: {
      description: {
        component:
          'Same-title editions on the actual Subject and Library routes. The preview substitutes a recorded account for the external sign-in page and follows the emitted return address. A simulated catalogue merge sends the English paperback to a Japanese digital edition with the same title.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const translation = bookEditions[3]!;
const digital = bookEditions[12]!;
const overview = () => subjectHref({ id: translation.id, label: book.label }, getLocale()).href;
type Scenario = 'first' | 'readable' | 'existing' | 'lost' | 'unavailable' | 'withdrawn' | 'merged' | 'merged-read';

function prepareEditionVisit(scenario: Scenario, signedIn: boolean) {
  const readable = scenario === 'readable';
  const release = readable ? prepareBookVisit('edition-reading', signedIn) : prepareBookShowcase();
  const selected = readable ? bookEditions.find(({ id }) => id === atlasEditions[1].id)! : translation;
  setLibraryMemberStoryState('first-use');
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  const editions = [selected, digital].map((original) => {
    const listing = readable && atlasEditions.find(({ id }) => id === original.id);
    const item = {
      ...original,
      labels: { en: book.label },
      ...(listing && { descriptions: { en: listing.description } }),
    };
    bookSubjectMap.set(item.id, item);
    return { original, item };
  });
  const previous = globalThis.fetch;
  const entries = new Map<string, Record<string, unknown>>();
  function remember(subjectId: string, entry: Record<string, unknown>) {
    const row = { ...entry, subjectId, subject: bookSummary(subjectId, getLocale()) };
    entries.set(subjectId, row);
    memberShelfFixture.acceptFirstSave(subjectId, row as Parameters<typeof memberShelfFixture.acceptFirstSave>[1]);
  }
  const saved = {
    state: 'completed',
    audience: 'private',
    revision: 2,
    createdAt: '2026-10-20T12:00:00Z',
    updatedAt: '2026-11-10T12:00:00Z',
  };
  if (signedIn) {
    remember(digital.id, { ...saved, incarnationId: crypto.randomUUID() });
    if (scenario === 'existing')
      remember(translation.id, { ...saved, state: 'paused', incarnationId: crypto.randomUUID() });
  }
  let unavailable = signedIn && scenario === 'unavailable';
  const visit = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const id = url.pathname.split('/').at(-1);
    if (scenario === 'merged-read' || (signedIn && (scenario === 'withdrawn' || scenario === 'merged'))) {
      const page =
        url.pathname === '/v1/pages:read' && method === 'POST'
          ? ((await new Request(input instanceof Request ? input.clone() : url, init).json()) as {
              target?: { subject?: string };
              overviewAddress?: unknown;
            })
          : null;
      if (page?.target?.subject === translation.id || url.pathname === '/v1/subjects/' + translation.id) {
        if (scenario === 'withdrawn') return Response.json({ code: 'not_found' }, { status: 404 });
        if (page?.overviewAddress)
          return Response.json({ overviewAddress: { id: digital.id, labels: { en: book.label } } });
        return Response.json(
          { redirect: { from: translation.id, to: digital.id } },
          { status: 308, headers: { location: '/v1/subjects/' + digital.id } },
        );
      }
    }
    if (signedIn && id && url.pathname === '/v1/libraryEntries/' + id && (id === digital.id || id === selected.id)) {
      if (method === 'GET') {
        if (id === translation.id && unavailable) {
          unavailable = false;
          return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
        }
        if (entries.has(id)) return Response.json({ libraryEntry: entries.get(id) });
      }
      if (method === 'PUT') {
        const response = await previous(input, init);
        if (response.ok && globalThis.fetch === visit) {
          const { libraryEntry } = await response.clone().json();
          remember(id, { ...libraryEntry, incarnationId: crypto.randomUUID() });
          if (scenario === 'lost') throw new Error('The stored response did not reach the reader');
        }
        return response;
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = visit;
  return () => {
    if (globalThis.fetch === visit) globalThis.fetch = previous;
    for (const { item, original } of editions)
      if (bookSubjectMap.get(item.id) === item) bookSubjectMap.set(item.id, original);
    memberShelfFixture.select(null);
    release();
  };
}

function SharedEdition({ scenario = 'first', review = false }: { scenario?: Scenario; review?: boolean }) {
  const [returned, setReturned] = useState<string | null>(review ? overview() + '?slot=save' : null);
  const signedIn = returned !== null;
  const start =
    scenario === 'readable'
      ? subjectHref({ id: book.id, label: bookSummary(book.id, getLocale()).label.value }, getLocale()).href
      : overview();
  const prepare = useCallback(() => prepareEditionVisit(scenario, signedIn), [scenario, signedIn]);
  return (
    <div
      className="contents"
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a[href^="/auth/sign-in?"]');
        if (!(link instanceof HTMLAnchorElement)) return;
        event.preventDefault();
        const target = new URL(link.href).searchParams.get('return_to');
        if (target?.startsWith('/' + getLocale() + '/subjects/')) setReturned(target);
      }}
    >
      <PageStory
        path={returned ?? start}
        visitor={signedIn ? 'Signed In' : 'Signed Out'}
        {...(signedIn && { accountId: accounts.accounts[0]!.id, credentialMode: 'session' as const })}
        prepareFixture={prepare}
        previewNewTabs
      />
    </div>
  );
}
export const First: Story = { name: 'Add a shared paperback after simulated sign-in', render: () => <SharedEdition /> };
export const ReadablePair: Story = {
  name: 'Choose a readable Japanese edition from the work and review its shelf status',
  render: () => <SharedEdition scenario="readable" />,
};
export const Review: Story = { render: () => <SharedEdition review /> };
export const AlreadySaved: Story = { render: () => <SharedEdition scenario="existing" review /> };
export const LostReply: Story = { render: () => <SharedEdition scenario="lost" review /> };
/** Cover the actual guest link, confirmation boundary and lost reply together, with the same signed-in reader. */
export const RecoverAfterSignIn: Story = {
  render: () => <SharedEdition scenario="lost" />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const portal = within(context.canvasElement.ownerDocument.body);
    const heading = m.library_edition_guest_title();
    const opener = await visitGuestShelf(context.canvasElement, overview() + '?slot=save', heading);
    await userEvent.click(opener);
    const dialog = await portal.findByRole('dialog', { name: heading });
    await userEvent.click(within(dialog).getByRole('link', { name: m.account_sign_in() }));
    const selector = await bookShelfState(context);
    await expect(bookStoryEntry(translation.id)).toBeUndefined();
    const planned = recordedBookState('planned')!;
    await chooseSelectValue(selector, planned);
    const confirm = await canvas.findByRole('button', { name: m.library_edition_confirm() });
    await expect(bookStoryEntry(translation.id)).toBeUndefined();
    await userEvent.click(confirm);
    const retry = await canvas.findByRole('button', { name: m.library_edition_recheck() });
    await expect(bookStoryEntry(translation.id)).toMatchObject({ state: planned, audience: 'private', revision: 1 });
    await userEvent.click(retry);
    const shelf = await canvas.findByRole('link', { name: m.library_history_open_library() });
    await waitFor(() => expect(shelf).toHaveFocus());
    await expect(bookStoryEntry(translation.id)?.revision).toBe(1);
    await expect(bookStoryEntry(digital.id)).toBeUndefined();
  },
};
export const Unavailable: Story = { render: () => <SharedEdition scenario="unavailable" review /> };
export const Withdrawn: Story = { render: () => <SharedEdition scenario="withdrawn" /> };
export const Merged: Story = { render: () => <SharedEdition scenario="merged" /> };

export const MergedReading: Story = {
  name: 'Open the old paperback link after a merge',
  render: () => <SharedEdition scenario="merged-read" />,
  play: async ({ canvasElement }) => {
    const add = await within(canvasElement).findByRole('button', { name: m.library_subject_add() });
    await expect(add).toBeVisible();
    const link = canvasElement.querySelector('a[data-view="details"]');
    await expect(link).toHaveAttribute('href', expect.stringContaining('/subjects/' + digital.id + '/'));
  },
};

export const MergedReview: Story = {
  name: 'Return from sign-in after the selected paperback changed',
  render: () => <SharedEdition scenario="merged" review />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = await canvas.findByRole('link', { name: m.library_review_view_current() });
    await expect(await canvas.findByRole('link', { name: m.library_history_open_library() })).toBeVisible();
    await expect(current).toHaveAttribute('href', `/${getLocale()}/subjects/${translation.id}`);
    await expect(canvas.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
    // The digital edition's pre-existing Read state lives in the visit. Only a PUT populates bookStoryEntry here.
    await expect(bookStoryEntry(translation.id)).toBeUndefined();
    await expect(bookStoryEntry(digital.id)).toBeUndefined();
  },
};
