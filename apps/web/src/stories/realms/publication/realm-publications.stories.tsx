import type { PublicationPrepare, PublicationPresentation } from '../../../community/realm-publication-preparation';
import { useMemo, useRef, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { sessionQuery } from '../../../session/query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { RealmShelf, type RealmShelfTransport } from '../../../session/community-application';
import type { PublishedSubject, RealmHome } from '../../../community/realm-page-model';
import publicationsRecording from '../../../kernel/recorded/realm-publications.json';
import { classicBooks, classicSummary } from '../../../kernel/fixtures/classic-books';
import { storyPublicationReview, type StoryDecision } from '../../../kernel/fake/publication-review';
import realmRecording from '../../../kernel/recorded/realm.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { BookRealmPublication } from '../../../features/catalogue/book-realm-publication';
import { communityPublicationVisitHref } from '../../../features/pages/subject-visit-navigation';
import { realmShelfReturn } from '../../../community/realm-reading-return';
import { communityCurrentClaim } from '../claims/community-current-claim';
import { PatternStory } from '../../page';
import { PublicationControls, usePublicationControls } from '../../../community/publication-controls-view';
import { pickText } from '@rezics/composition';

const meta = {
  title: 'Realms/Publication/Publications',
  id: 'patterns-community-realm-publications',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Realm publication shelf pages through published Subjects and lets curators select existing Subjects. These fixtures exercise continuation, review, retry and head conflicts.',
      },
    },
    viewport: {
      options: {
        phone: { name: 'Phone', styles: { width: '390px', height: '844px' } },
        desktop: { name: 'Desktop', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Mode =
  | 'ready'
  | 'sparse'
  | 'empty'
  | 'denied'
  | 'unavailable'
  | 'stale'
  | 'loading'
  | 'conflict'
  | 'uncertain'
  | 'authority';

const subjects = classicBooks.map((book, index) => {
  const { types, label, cover } = classicSummary(book.id);
  return {
    id: book.id,
    labels: book.title,
    types,
    label: label.value,
    cover,
    publicationId: publicationsRecording.items[index]!.publicationId,
  } satisfies PublishedSubject;
});
const selectedTitle = () => pickText(subjects[0]!.labels, getLocale()).text;
const credit = subjects[0]!.cover!.credit!;
const realm = realmRecording.realm;
function review(subject: (typeof subjects)[number], current: StoryDecision) {
  const title = pickText(subject.labels, getLocale());
  return storyPublicationReview(
    'story-viewer',
    {
      realmId: realm.realmId,
      contextId: realm.contextId,
      title: { state: 'available', value: realm.title },
    },
    subject.id,
    {
      label: { state: 'available', value: title.text, language: title.lang ?? getLocale() },
      cover: subject.cover ? { state: 'available', value: subject.cover } : { state: 'empty' },
    },
    current,
  );
}

// The generated-shape producer fixture and its explicit private session describe the same viewer.
function PublicationStory({ children, signedOut = false }: { children: ReactNode; signedOut?: boolean }) {
  const client = useMemo(() => {
    const client = new QueryClient();
    client.setQueryData(
      sessionQuery.queryKey,
      signedOut
        ? { state: 'signed-out', subject: null, csrfToken: null }
        : { state: 'signed-in', subject: 'story-viewer', csrfToken: 'story-csrf-token' },
    );
    return client;
  }, [signedOut]);
  return (
    <PatternStory visitor={signedOut ? 'Signed Out' : 'Signed In'}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </PatternStory>
  );
}

const sendUnavailable = async () => ({ kind: 'unavailable' as const });

function BookShelves() {
  const preparing = useRef(true);
  const book = subjects[0]!;
  return (
    <PublicationStory>
      <div className="mx-auto max-w-3xl p-4 sm:p-8">
        <BookRealmPublication
          work={book.id}
          title={selectedTitle()}
          transport={{
            inventory: async (work, _signal, cursor) => {
              if (work !== book.id) return { kind: 'denied' };
              if (cursor !== undefined && cursor !== 'later-shelves') return { kind: 'stale' };
              if (preparing.current) {
                preparing.current = false;
                return {
                  kind: 'read',
                  reader: 'story-viewer',
                  value: { scope: 'same-home', allRealms: 'preparing', state: 'preparing' },
                };
              }
              return {
                kind: 'read',
                reader: 'story-viewer',
                value: {
                  scope: 'same-home',
                  allRealms: 'preparing',
                  state: 'ready',
                  items: cursor ? [{ realmId: realm.realmId, title: realm.title }] : [],
                  next: cursor ? null : 'later-shelves',
                },
              };
            },
            prepare: async ({ realmId, subjectId }) => {
              if (realmId !== realm.realmId || subjectId !== book.id) return { kind: 'denied' };
              return {
                kind: 'ready',
                preparation: review(book, {
                  verdict: 'adopt',
                  publicationId: book.publicationId,
                  decidedAt: publicationsRecording.items[0]!.publishedAt,
                }),
              };
            },
            send: async () => ({ kind: 'denied' }),
          }}
        />
      </div>
    </PublicationStory>
  );
}

async function findBookShelves(canvasElement: HTMLElement) {
  const view = within(canvasElement);
  const heading = m.realm_publication_same_home_heading();
  const shelf = within(await view.findByRole('region', { name: heading }));
  const destination = view.getByRole('textbox', { name: m.realm_publication_destination() });
  return { view, shelf, destination };
}

export const BookById: Story = {
  tags: ['interaction', '!dev'],
  render: () => <BookShelves />,
  play: async ({ canvasElement }) => {
    const { view, destination } = await findBookShelves(canvasElement);
    await userEvent.type(destination, realm.realmId);
    await expect(await view.findByRole('button', { name: m.realm_publication_withdraw() })).toBeEnabled();
    await expect(destination).toHaveFocus();
    await userEvent.clear(destination);
    await expect(view.queryByRole('button', { name: m.realm_publication_withdraw() })).toBeNull();
  },
};
export const BookSameHomeSparse: Story = {
  render: () => <BookShelves />,
  play: async ({ canvasElement }) => {
    const { view, shelf, destination } = await findBookShelves(canvasElement);
    await userEvent.click(await shelf.findByRole('button', { name: m.search_collection_check_stop() }));
    await userEvent.type(destination, 'another-realm');
    await userEvent.click(shelf.getByRole('button', { name: m.search_collection_check_start() }));
    const current = await shelf.findByRole('button', { name: realm.title }, { timeout: 6000 });
    await expect(current).toBeEnabled();
    await expect(current).toHaveFocus();
    await expect(destination).toHaveValue('another-realm');
    await expect(view.queryByRole('button', { name: m.realm_publication_withdraw() })).toBeNull();
    await expect(shelf.queryByText(m.realm_publication_same_home_empty())).toBeNull();
  },
};

export const BookSameHomeReview: Story = {
  render: () => <BookShelves />,
  play: async ({ canvasElement }) => {
    const { view, shelf, destination } = await findBookShelves(canvasElement);
    const choice = await shelf.findByRole('button', { name: realm.title }, { timeout: 6000 });
    await expect(destination).toHaveValue('');
    await expect(shelf.queryByRole('button', { name: m.realm_publication_same_home_next() })).toBeNull();
    choice.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('button', { name: m.realm_publication_withdraw() })).toBeEnabled();
    await expect(view.getByRole('textbox', { name: m.realm_publication_destination() })).toHaveValue(realm.realmId);
  },
};

function Example({
  mode = 'ready',
  signedOut = false,
  current = 'adopt',
  preparationFailure,
  labelState,
  coverState,
}: {
  mode?: Mode;
  signedOut?: boolean;
  current?: 'adopt' | 'withdraw' | 'reject' | null;
  preparationFailure?: 'denied' | 'unavailable';
  labelState?: Exclude<PublicationPresentation['label']['state'], 'available'>;
  coverState?: Exclude<PublicationPresentation['cover']['state'], 'available'>;
}) {
  const first = subjects[0]!;
  const latest = new Map<string, StoryDecision>();
  for (const subject of subjects) {
    const verdict = mode === 'empty' ? null : subject === first ? current : 'adopt';
    latest.set(
      subject.id,
      verdict
        ? { verdict, publicationId: subject.publicationId!, decidedAt: publicationsRecording.items[0]!.publishedAt }
        : null,
    );
  }
  const visible: PublishedSubject[] = subjects.map((subject) =>
    subject === first
      ? {
          ...subject,
          ...(labelState ? { labels: {}, label: null } : {}),
          ...(coverState ? { cover: null } : {}),
        }
      : subject,
  );
  const admitted = () =>
    visible.flatMap((subject) => {
      const value = latest.get(subject.id);
      return value?.verdict === 'adopt' ? [{ ...subject, publicationId: value.publicationId }] : [];
    });
  let attempts = 0;
  let original: Parameters<NonNullable<RealmShelfTransport['change']>>[0] | undefined;
  let interrupted = preparationFailure;
  const transport: RealmShelfTransport = {
    prepare: async ({ subjectId }) => {
      if (interrupted) {
        const kind = interrupted;
        if (kind === 'unavailable') interrupted = undefined;
        return { kind };
      }
      const subject = subjects.find((item) => item.id === subjectId);
      if (!subject) return { kind: 'denied' };
      const preparation = review(subject, latest.get(subjectId) ?? null);
      for (const display of Object.values(preparation.subject.presentation)) {
        if (subject === first && labelState) display.label = { state: labelState };
        if (subject === first && coverState) display.cover = { state: coverState };
      }
      return { kind: 'ready', preparation };
    },
    publications: async ({ cursor }) => {
      if (mode === 'sparse' && cursor === 'publications-next')
        return { kind: 'page', items: [], next: 'further', unavailable: 1 };
      if (mode === 'loading') return new Promise(() => {});
      if (mode === 'denied' || mode === 'unavailable' || mode === 'stale') return { kind: mode };
      return { kind: 'page', items: cursor ? admitted().slice(-1) : admitted(), next: null, unavailable: 0 };
    },
    change: async (input) => {
      const head = latest.get(input.subjectId);
      attempts++;
      if (mode === 'authority') return { kind: 'denied' };
      if (mode === 'conflict' && attempts === 1) {
        const publicationId = crypto.randomUUID();
        latest.set(input.subjectId, { publicationId, verdict: 'adopt', decidedAt: new Date().toISOString() });
        return { kind: 'conflict', currentHead: publicationId };
      }
      if (mode === 'uncertain' && attempts === 1) {
        original = structuredClone(input);
        return { kind: 'unavailable' };
      }
      if (original) {
        await expect(input).toEqual(original);
        original = undefined;
      }
      if (input.expectedHead !== head?.publicationId)
        return { kind: 'conflict', currentHead: head?.publicationId ?? null };
      const publicationId = crypto.randomUUID();
      latest.set(input.subjectId, {
        publicationId,
        verdict: input.action === 'publish' ? 'adopt' : input.action,
        decidedAt: new Date().toISOString(),
      });
      return { kind: 'saved', head: publicationId };
    },
  };
  const search = async (query: string) =>
    visible.flatMap((subject, index) =>
      Object.values(subject.labels).some((label) => label.toLowerCase().includes(query.trim().toLowerCase()))
        ? [
            {
              id: subject.id,
              title: pickText(subject.labels, getLocale()).text,
              types: subject.types,
              typeLabel: '',
              year: classicBooks[index]!.year,
              cover: subject.cover,
            },
          ]
        : [],
    );
  const paged = current === 'adopt' && mode !== 'empty';
  const realm: RealmHome = {
    id: realmRecording.realm.realmId,
    continuity: communityCurrentClaim,
    title: realmRecording.realm.title,
    visibility: 'public',
    viewer: null,
    boards: [],
    published: mode === 'sparse' ? [] : paged ? admitted().slice(0, -1) : admitted(),
    publicationNext: paged ? 'publications-next' : null,
  };
  return (
    <PublicationStory signedOut={signedOut}>
      <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-8">
        <RealmShelf realm={realm} transport={transport} search={search} />
      </div>
    </PublicationStory>
  );
}
async function selectWork(canvasElement: HTMLElement, find = false, title = selectedTitle()) {
  const view = within(canvasElement);
  await userEvent.click(await view.findByRole('button', { name: m.realm_publication_curate() }));
  if (find) {
    await userEvent.type(view.getByRole('combobox', { name: m.realm_publication_choose() }), title);
    await userEvent.click(await screen.findByRole('option'));
    return;
  }
  const trigger = await view.findByRole('button', { name: m.realm_publication_review_item({ title }) });
  trigger.focus();
  await userEvent.keyboard('{Enter}');
}
async function withdraw(canvasElement: HTMLElement) {
  await selectWork(canvasElement);
  await userEvent.click(await within(canvasElement).findByRole('button', { name: m.realm_publication_withdraw() }));
}
export const NoCurrentDecision: Story = {
  render: () => <Example current={null} />,
  play: async ({ canvasElement }) => {
    await selectWork(canvasElement, true);
    const view = within(canvasElement);
    await expect(await view.findByRole('button', { name: m.realm_publication_publish() })).toBeEnabled();
    await expect(view.queryByRole('button', { name: m.realm_publication_withdraw() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_publication_reject() })).toBeNull();
    await expect(view.queryByRole('link', { name: selectedTitle() })).toBeNull();
  },
};
export const CurrentAdopted: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await selectWork(canvasElement);
    const selected = await view.findByRole('group', { name: m.realm_publication_selected() });
    await expect(selected).toHaveTextContent(credit.rightsHolder);
    await expect(within(selected).getByRole('link', { name: credit.via.name })).toHaveAttribute('href', credit.via.url);
  },
};
export const CurrentRejected: Story = {
  render: () => <Example current="reject" />,
  play: ({ canvasElement }) => selectWork(canvasElement, true),
};
export const CurrentWithdrawn: Story = {
  render: () => <Example current="withdraw" />,
  play: ({ canvasElement }) => selectWork(canvasElement, true),
};
export const ConcealedLabelAvailableCover: Story = {
  render: () => <Example labelState="concealed" />,
  play: ({ canvasElement }) => selectWork(canvasElement, false, m.library_subject_unavailable()),
};
export const AvailableLabelConcealedCover: Story = {
  render: () => <Example coverState="concealed" />,
  play: ({ canvasElement }) => selectWork(canvasElement),
};
export const EmptyPresentation: Story = {
  render: () => <Example labelState="empty" coverState="empty" />,
  play: ({ canvasElement }) => selectWork(canvasElement, false, m.library_subject_unavailable()),
};
export const UnavailablePresentation: Story = {
  render: () => <Example labelState="unavailable" coverState="unavailable" />,
  play: ({ canvasElement }) => selectWork(canvasElement, false, m.library_subject_unavailable()),
};
export const PreparationDenied: Story = {
  render: () => <Example preparationFailure="denied" />,
  play: ({ canvasElement }) => selectWork(canvasElement),
};
export const PreparationUnavailable: Story = {
  render: () => <Example preparationFailure="unavailable" />,
  play: ({ canvasElement }) => selectWork(canvasElement),
};
export const Rest: Story = { render: () => <Example signedOut /> };
export const Sparse: Story = {
  render: () => <Example mode="sparse" signedOut />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(
      await view.findByRole('link', { name: pickText(subjects.at(-1)!.labels, getLocale()).text }),
    ).toBeVisible();
  },
};
export const LaterItems: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_publications_more() }));
    await view.findByRole('link', { name: pickText(subjects.at(-1)!.labels, getLocale()).text });
  },
};
export const Empty: Story = { render: () => <Example mode="empty" /> };
export const Loading: Story = {
  render: () => <Example mode="loading" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_publications_more() }));
    await expect(view.getByRole('button', { name: m.realm_shelf_loading() })).toBeDisabled();
  },
};
export const Denied: Story = {
  render: () => <Example mode="denied" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_publications_more() }));
    await view.findByText(m.realm_shelf_denied());
    await expect(view.queryByText(m.realm_published_empty())).toBeNull();
  },
};
export const Unavailable: Story = {
  render: () => <Example mode="unavailable" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_publications_more() }));
    await view.findByText(m.realm_shelf_unavailable());
    await expect(view.queryByText(m.realm_published_empty())).toBeNull();
  },
};
export const CursorExpired: Story = {
  render: () => <Example mode="stale" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.realm_publications_more() }));
    await view.findByText(m.realm_shelf_stale());
    await userEvent.click(view.getByRole('button', { name: m.realm_shelf_restart() }));
    await view.findByText(m.realm_shelf_stale());
  },
};
export const WithdrawAndRepublish: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await withdraw(canvasElement);
    await view.findByText(m.realm_publication_removed());
    await userEvent.click(view.getByRole('button', { name: m.realm_publication_read() }));
    await view.findByText(m.realm_publication_current_withdrawn());
    await expect(view.queryByText(m.realm_publication_removed())).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.realm_publication_publish() }));
    await view.findByText(m.realm_publication_saved());
    await expect(view.getByRole('link', { name: selectedTitle() })).toHaveAttribute(
      'href',
      communityPublicationVisitHref(
        { id: subjects[0]!.id, label: selectedTitle() },
        realm.realmId,
        realmShelfReturn({
          href: `/${getLocale()}/realms/${realm.realmId}`,
          locale: getLocale(),
          node: 'publications',
          id: subjects[0]!.id,
        }) ?? '',
        getLocale(),
      ),
    );
  },
};
export const Conflict: Story = {
  render: () => <Example mode="conflict" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await withdraw(canvasElement);
    await view.findByText(m.realm_publication_conflict());
    await userEvent.click(await view.findByRole('button', { name: m.realm_publication_withdraw() }));
    await view.findByText(m.realm_publication_removed());
  },
};
export const Uncertain: Story = {
  render: () => <Example mode="uncertain" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await withdraw(canvasElement);
    await view.findByText(m.realm_publication_uncertain());
    await expect(await view.findByText(m.realm_publication_current_adopted())).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.realm_publication_retry() }));
    await view.findByText(m.realm_publication_removed());
  },
};
export const CurrentAuthorityDenied: Story = {
  render: () => <Example mode="authority" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await withdraw(canvasElement);
    await view.findByText(m.realm_publication_denied());
    await expect(view.getByRole('link', { name: selectedTitle() })).toBeVisible();
  },
};

const prepareLong: PublicationPrepare = async () => {
  const preparation = review(subjects[0]!, null);
  preparation.subject.presentation.original.label = {
    state: 'available',
    value: Array(12).fill(selectedTitle()).join(' · '),
    language: getLocale(),
  };
  return { kind: 'ready', preparation };
};

// Constructed text stress from the recorded subject; it supplies no new publication receipt or permission.
function LongSelection() {
  const subject = subjects[0]!;
  const title = Array(12).fill(pickText(subject.labels, getLocale()).text).join(' · ');
  const control = usePublicationControls(
    realmRecording.realm.realmId,
    sendUnavailable,
    () => {},
    subjects,
    true,
    '',
    prepareLong,
  );
  return (
    <section className="min-w-0 space-y-4">
      <h2 className="text-xl font-semibold">{m.realm_published_heading()}</h2>
      <PublicationControls
        control={control}
        refresh={async () => {}}
        search={async () => [{ id: subject.id, title, types: subject.types, typeLabel: '', cover: subject.cover }]}
      />
    </section>
  );
}

async function chooseLongSelection({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(canvasElement);
  await userEvent.click(view.getByRole('button', { name: m.realm_publication_curate() }));
  await userEvent.type(view.getByRole('combobox', { name: m.realm_publication_choose() }), selectedTitle());
  await userEvent.click(await within(document.body).findByRole('option'));
  const selected = view.getByRole('group', { name: m.realm_publication_selected() });
  await expect(selected).toHaveTextContent(credit.rightsHolder);
  await expect(within(selected).getByRole('heading', { level: 4 })).toHaveTextContent(
    Array(12).fill(pickText(subjects[0]!.labels, getLocale()).text).join(' · '),
  );
  await expect(view.getByRole('button', { name: m.realm_publication_change() })).toBeEnabled();
  await expect(view.getByRole('button', { name: m.realm_publication_publish() })).toBeEnabled();
  await expect(view.queryByText(m.realm_publication_saved())).toBeNull();
}

export const LongSelectedSubject: Story = {
  render: () => (
    <PublicationStory>
      <LongSelection />
    </PublicationStory>
  ),
  play: chooseLongSelection,
};
export const LongSelectedSubjectRtl: Story = {
  render: () => (
    <PublicationStory>
      <div dir="rtl">
        <LongSelection />
      </div>
    </PublicationStory>
  ),
  play: chooseLongSelection,
};
