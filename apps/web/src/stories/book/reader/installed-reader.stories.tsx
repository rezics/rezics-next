import { openReaderPanel } from '../../support/reader-panel';
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Suspense, use, useState } from 'react';
import { ReadingLayoutContext } from '../../../books/reader/reading-layout';
import { hostedBookAddressHref, hostedBookHref, hostedBookSubjectHref } from '../../../books/reader/address';
import {
  preparePublicationChoices,
  prepareStressCheckpoint,
  stressCheckpointChapter,
  stressCheckpointReader,
} from '../../../kernel/fake/book-catalogue-stress';
import {
  archiveEdition,
  prepareArchiveComparison,
  withdrawArchiveOpening,
} from '../../../kernel/fake/book-count-comparison';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { prepareHostedBookProgressReturn } from '../../../kernel/fake/hosted-book-progress-return';
import {
  afterwordCatalogue,
  comparisonStoryChapter,
  type ChapterChangeStory,
  prepareWithdrawnRelease,
  releaseStoryChapter,
  releaseStoryChapterTitle,
  type ReleaseStoryEdition,
} from '../../../kernel/fake/hosted-book-release-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import {
  chapterReaderId,
  prepareFirstChapterSave,
  prepareChangedChapter,
} from '../../../kernel/fake/library-checkpoint-story';
import { setLibraryEntriesStoryMode, setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import {
  harborBook,
  catalogueStressChapterTitle,
  catalogueStressPartLabel,
  catalogueStressVolume,
  catalogueStressVolumeSubject,
  novelCatalogueStress,
} from '../../../kernel/fixtures/book-catalogue-stress';
import { bookSeries, bookLong } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { expand } from '../../support/book-catalogue-story';

const meta = {
  title: 'Book/Reader/Installed Reader',
  id: 'pages-book-installed-reader',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Open a single book, compare volumes or return to a saved passage.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const entry = hostedBookSubjectHref(novelCatalogueStress.id, 'en').slice('/en'.length);
const chapterTitle = (chapter: number) => catalogueStressChapterTitle(novelCatalogueStress, chapter);
const contentsButton = (title: string) => `${m.book_reader_contents()} · ${title}`;

export const PublicationSelection: Story = {
  render: () => <PageStory visitor="Signed Out" path={entry} />,
};

const prepareVolumes = () => preparePublicationChoices(bookSeries.id);
const prepareEmpty = () => preparePublicationChoices(bookLong.id);

export const PublishedVolumes: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={hostedBookSubjectHref(bookSeries.id, 'en').slice('/en'.length)}
      prepareFixture={prepareVolumes}
    />
  ),
};

export const NoPublishedBooks: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={hostedBookSubjectHref(bookLong.id, 'en').slice('/en'.length)}
      prepareFixture={prepareEmpty}
    />
  ),
};

export const ReturnToVolume: Story = {
  ...PublishedVolumes,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    const heading = await canvas.findByText(m.book_reader_catalogues_heading());
    const choices = within(heading.closest('section')!);
    const second = within(choices.getByRole('list')).getAllByRole('link')[1]!;
    const name = second.textContent!;
    second.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await canvas.findByRole('link', { name: /The windfall/ }));
    await canvas.findByRole('article');
    canvas.getByRole('link', { name: m.book_reader_catalogues_return() }).focus();
    await userEvent.keyboard('{Enter}');
    const selected = await canvas.findByRole('link', { name });
    await waitFor(() => expect(selected).toHaveFocus());
  },
};

const scrollMode: Decorator = (Story) => (
  <ReadingLayoutContext value={{ mode: 'scroll' }}>
    <Story />
  </ReadingLayoutContext>
);

async function chapterDrawer(canvasElement: HTMLElement, chapter: number) {
  const drawer = await openReaderPanel(canvasElement, 'chapter-outline');
  const selected = await within(drawer).findByRole('link', { current: 'location' });
  await expect(selected).toHaveTextContent(chapterTitle(chapter));
  const target = new URL(selected.getAttribute('href')!, window.location.origin);
  await expect(target.searchParams.get('view')).toBe('chapter');
  await expect(target.searchParams.get('bodySha256')).toMatch(/^[0-9a-f]{64}$/);
  await expect(selected.closest('[data-occurrence]')).toHaveAttribute(
    'data-occurrence',
    target.searchParams.get('occurrence')!,
  );
  return { drawer, selected, target };
}

async function focusNextChapter(canvasElement: HTMLElement, chapter: number) {
  const steps = canvasElement.querySelector<HTMLElement>('[data-slot="chapter-steps"]')!;
  const next = await within(steps).findByRole('link', { name: `${m.book_reader_next()} ${chapterTitle(chapter)}` });
  next.focus({ preventScroll: true });
  return next;
}

export const GuestTraversal: Story = {
  ...PublicationSelection,
  decorators: [scrollMode],
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expand(canvas, contentsButton(catalogueStressVolume(1)));
    await expect(canvas.queryByRole('link', { name: m.book_reader_catalogues_return() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.publication_back() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${novelCatalogueStress.id}`,
    );
    await expand(canvas, contentsButton(catalogueStressPartLabel(1)));
    await userEvent.click(
      await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · ${chapterTitle(1)}` }),
    );
    const chapterReady = async (number: number) => {
      const title = await canvas.findByRole('heading', { level: 1, name: chapterTitle(number) });
      await expect(title).toBeVisible();
      await expect(
        canvasElement.querySelector('[data-phone-navigation], [data-shell-header], [data-shell-desktop-navigation]'),
      ).toBeNull();
      await expect(await canvas.findByRole('article')).toBeVisible();
      await expect(canvasElement.querySelector('[data-slot="checkpoint-panel"]')).toBeNull();
      const { drawer, target } = await chapterDrawer(canvasElement, number);
      await expect(target.searchParams.get('catalogueReturn')).toBe('1');
      const expanded = drawer.querySelectorAll('[role="treeitem"][aria-expanded="true"] button.chapter-branch');
      await expect(Array.from(expanded, (branch) => branch.textContent)).toEqual([
        catalogueStressVolume(1),
        catalogueStressPartLabel(1),
      ]);
      return drawer;
    };
    const first = await chapterReady(1);
    await userEvent.click(first.querySelector<HTMLElement>('[data-slot="sheet-close"]')!);
    await waitFor(() => expect(first).not.toBeInTheDocument());
    const next = await focusNextChapter(canvasElement, 2);
    await userEvent.click(next);

    const second = await chapterReady(2);
    const previous = await within(second).findByRole('link', { name: chapterTitle(1) });
    previous.focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(second).not.toBeInTheDocument());
    await expect(await canvas.findByRole('heading', { level: 1, name: chapterTitle(1) })).toBeVisible();
  },
};

export const ContinueReading: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={stressCheckpointReader}
      credentialMode="session"
      path={entry}
      prepareFixture={prepareStressCheckpoint}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const resume = await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() });
    const target = new URL(resume.getAttribute('href')!, window.location.origin);
    await expect(target.searchParams.get('view')).toBe('chapter');
    await expect(target.searchParams.get('bodySha256')).toMatch(/^[0-9a-f]{64}$/);
    await userEvent.click(resume);
    await expect(
      await canvas.findByRole('heading', { level: 1, name: chapterTitle(stressCheckpointChapter) }),
    ).toBeVisible();
    await expect(await canvas.findByRole('article')).toBeVisible();
  },
};

export const SavedPlaceAfterTurn: Story = {
  ...ContinueReading,
  decorators: [scrollMode],
  name: 'Reading chapter 3 with chapter 2 saved',
  play: async (context) => {
    await ContinueReading.play!(context);
    const { canvas, canvasElement, userEvent } = context;
    const next = chapterTitle(stressCheckpointChapter + 1);
    await focusNextChapter(canvasElement, stressCheckpointChapter + 1);
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: next })).toBeVisible();
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const saved = await canvas.findByRole('link', { name: m.book_reader_checkpoint_go() });
    const cue = within(saved).getByText('Chapter 0002');
    await expect(cue).toBeVisible();
    await expect(cue.scrollWidth).toBeLessThanOrEqual(cue.clientWidth);
    await expect(saved).toHaveAccessibleDescription(expect.stringContaining(chapterTitle(stressCheckpointChapter)));
  },
};

function ExactRelease({ edition, withdrawn }: { edition: ReleaseStoryEdition; withdrawn?: boolean }) {
  const { address } = use(releaseStoryChapter(edition));
  return (
    <PageStory
      visitor="Signed Out"
      path={hostedBookAddressHref(address, 'en')}
      {...(withdrawn ? { prepareFixture: prepareWithdrawnRelease } : {})}
    />
  );
}

function MobileReturn() {
  const { address } = use(releaseStoryChapter('earlier'));
  const [pending, setPending] = useState<string>();
  const [returned, setReturned] = useState<{ path: string; withdrawn: boolean }>();
  const complete = (withdrawn: boolean) => {
    if (pending) setReturned({ path: pending, withdrawn });
    setPending(undefined);
  };
  return (
    <div
      className="contents"
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a[href^="/auth/sign-in"]');
        if (!(link instanceof HTMLAnchorElement)) return;
        event.preventDefault();
        const query = new URL(link.href).searchParams;
        if (query.size === 1) setPending(query.get('return_to') ?? undefined);
      }}
    >
      <PageStory
        path={returned?.path ?? hostedBookAddressHref(address, 'en')}
        visitor={returned ? 'Signed In' : 'Signed Out'}
        {...(returned ? { accountId: stressCheckpointReader, credentialMode: 'session' as const } : {})}
        {...(returned?.withdrawn ? { prepareFixture: prepareWithdrawnRelease } : {})}
      />
      <Dialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) setPending(undefined);
        }}
      >
        <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto p-5">
          <DialogTitle>Simulated browser sign-in</DialogTitle>
          <DialogDescription>This preview uses a local account. Cancel to keep reading signed out.</DialogDescription>
          <div className="grid gap-2">
            <Button className="h-auto min-h-11 whitespace-normal" onClick={() => complete(false)}>
              Sign in and return
            </Button>
            <Button className="h-auto min-h-11 whitespace-normal" variant="outline" onClick={() => complete(true)}>
              Sign in after edition removal
            </Button>
            <Button className="h-auto min-h-11 whitespace-normal" variant="ghost" onClick={() => setPending(undefined)}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const MobileSignIn: Story = {
  render: () => (
    <Suspense fallback={null}>
      <MobileReturn />
    </Suspense>
  ),
};

export const EarlierPublishedVersion: Story = {
  render: () => (
    <Suspense fallback={null}>
      <ExactRelease edition="earlier" />
    </Suspense>
  ),
  play: async ({ canvas }) => {
    const heading = await canvas.findByRole('heading', { level: 1, name: releaseStoryChapterTitle });
    await expect(await canvas.findByText(m.book_reader_earlier_published_version())).toBeVisible();
    await expect(heading).toHaveAccessibleDescription(m.book_reader_earlier_published_version());
  },
};

function SavedPlace({ mode }: { mode: ChapterChangeStory }) {
  const { address } = use(comparisonStoryChapter(mode, mode === 'withdrawn' ? 'current' : 'earlier'));
  return (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={hostedBookAddressHref(address, 'en', null, harborBook.id)}
      prepareFixture={() => prepareLibrary('populated', prepareChangedChapter(mode))}
    />
  );
}

const placeStory = (mode: ChapterChangeStory): Story => ({
  decorators: [scrollMode],
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => (
    <Suspense fallback={null}>
      <SavedPlace mode={mode} />
    </Suspense>
  ),
});

export const SavedChapterChanges: Story = placeStory('revised');
export const UnmatchedSavedPlace: Story = placeStory('uncertain');
export const WithdrawnSavedPlace: Story = placeStory('withdrawn');

export const OriginalContents: Story = {
  render: () => <PageStory visitor="Signed Out" path={hostedBookHref(afterwordCatalogue, getLocale())} />,
  play: async ({ canvas }) => {
    const length = ['ja', 'zh-Hans', 'zh-Hant', 'ko'].includes(getLocale())
      ? m.book_reader_characters_other({ count: '62' })
      : m.book_reader_words_other({ count: '11' });
    const summary = `${m.studio_release_chapters_one({ count: '1' })} · ${length}`;
    await expect(await canvas.findByText(summary, {}, { timeout: 15_000 })).toBeVisible();
  },
};

export const CompareOriginalCounts: Story = {
  name: 'Compare a serial with a work or edition',
  parameters: {
    docs: {
      description: {
        story:
          'The same afterword is linked to a work and its expanded edition. Choose the work’s 47 characters or the edition’s explicit zero and compare it with the 62 characters in the current serial. Word and chapter counts start empty. Changes stay in this synthetic visit.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={catalogueContributor}
      credentialMode="session"
      prepareSessionOnEntry
      path={hostedBookHref(afterwordCatalogue, getLocale(), { view: 'opening' })}
      prepareFixture={prepareArchiveComparison}
    />
  ),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getAllByText(m.book_count_compare(), { exact: false })).toHaveLength(2), {
      timeout: 15_000,
    });
  },
};

export const WithdrawnDuringCountReview: Story = {
  ...CompareOriginalCounts,
  name: 'Serial withdrawn during edition review',
  parameters: {
    docs: {
      description: {
        story:
          'Review the expanded edition’s change from zero to 62 characters. The original is withdrawn during review. Saving asks for a fresh comparison and leaves the catalogue entry alone.',
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitFor(() => expect(canvas.getAllByText(m.book_count_compare(), { exact: false })).toHaveLength(2), {
      timeout: 15_000,
    });
    const entry = canvasElement.querySelector(`a[href*="/subjects/${archiveEdition}/"]`)!.closest('li')!;
    await userEvent.click(entry.querySelector('summary')!);
    await userEvent.click(await within(entry).findByRole('button', { name: `${m.search_book_characters()} · 62` }));
    const review = await canvas.findByRole('button', { name: m.facts_review() }, { timeout: 15_000 });
    const confirm = canvas.getByRole('button', { name: m.book_count_save() });
    await expect(confirm).toBeDisabled();
    await userEvent.click(review);
    const comparison = canvas.getByRole('region', { name: m.facts_review_title() });
    await expect(within(comparison).getByRole('link', { name: 'The Lantern Ships · Archive notes' })).toBeVisible();
    await expect(confirm).toBeEnabled();
    const attempts = withdrawArchiveOpening();
    await userEvent.click(confirm);
    await expect(await canvas.findByText(m.book_count_refresh())).toBeVisible();
    await expect(confirm).toBeDisabled();
    await expect(canvas.queryByText(m.facts_review_stale())).toBeNull();
    await expect(attempts()).toBe(0);
  },
};

export const CurrentPublishedVersion: Story = {
  render: () => (
    <Suspense fallback={null}>
      <ExactRelease edition="current" />
    </Suspense>
  ),
};

export const WithdrawnEarlierVersion: Story = {
  render: () => (
    <Suspense fallback={null}>
      <ExactRelease edition="earlier" withdrawn />
    </Suspense>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText(m.book_reader_denied())).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: releaseStoryChapterTitle })).toBeNull();
    await expect(canvasElement.querySelector('article.book-reading-display')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="reading-position"]')).toBeNull();
    await expect(canvasElement.querySelector('a[href*="/play?"], a[download]')).toBeNull();
  },
};

function prepareLibrary(state: 'first-use' | 'populated', dispose: () => void) {
  setLibraryMemberStoryState(state);
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  return () => {
    dispose();
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({});
  };
}

const volume = catalogueStressVolumeSubject(novelCatalogueStress, 1);
function prepareFirstSave() {
  return prepareLibrary('first-use', prepareFirstChapterSave(volume.id));
}

export const FirstSave: Story = {
  name: 'First saved passage in an empty Library',
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      ratingsFixture="subject-ratings-empty"
      path={subjectHref(volume, getLocale()).href}
      prepareFixture={prepareFirstSave}
    />
  ),
};

export const FirstSaveReturn: Story = {
  ...FirstSave,
  decorators: [scrollMode],
  name: 'Interaction · return from a first saved passage',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const action = '[data-slot="subject-primary-actions"] a[href$="#book-contents-chapters"]';
    await waitFor(() => expect(canvasElement.querySelector(action)).toBeVisible());
    await userEvent.click(canvasElement.querySelector<HTMLAnchorElement>(action)!);
    await expand(canvas, catalogueStressPartLabel(1));
    await userEvent.click(await canvas.findByRole('link', { name: chapterTitle(2) }));
    const passage = /^A narrow line for the winter tide/;
    const paragraph = await canvas.findByText(passage);
    const bar = () => canvasElement.querySelector('[data-slot="reading-position"]')!.getBoundingClientRect();
    window.scrollBy({ top: paragraph.getBoundingClientRect().top - bar().bottom - 8, behavior: 'instant' });
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const save = await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() });
    await userEvent.click(save);
    await canvas.findByText(m.book_reader_checkpoint_saved());
    await expect(paragraph.getBoundingClientRect().top).toBeGreaterThanOrEqual(bar().bottom);
    const name = m.book_reader_checkpoint_details();
    await userEvent.click(canvas.getByRole('button', { name }));
    const details = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    await userEvent.click(details.getByRole('link', { name: m.library_history_open_library() }));
    const shelf = within(await canvas.findByRole('region', { name: m.library_hosted_title() }));
    await userEvent.click(await shelf.findByRole('link', { name: /A name in the margin/ }));
    const restored = await canvas.findByText(passage);
    await waitFor(() => {
      const gap = restored.getBoundingClientRect().top - bar().bottom;
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(32);
    });
    const { drawer, selected } = await chapterDrawer(canvasElement, 2);
    selected.focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(drawer).not.toBeInTheDocument());
    await expect(restored).toBeInTheDocument();
    await openReaderPanel(canvasElement, 'chapter-tools');
    await userEvent.click(canvas.getByRole('link', { name: m.publication_back() }));
    await expect(await canvas.findByRole('heading', { level: 1, name: volume.label })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() })).toBeVisible();
  },
};

function prepareCompletedProgressChapter() {
  return prepareLibrary('populated', prepareHostedBookProgressReturn());
}

export const CompletedProgressChapterReturn: Story = {
  name: 'Return from a completed record’s earlier chapter',
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/library"
      prepareFixture={prepareCompletedProgressChapter}
    />
  ),
};
