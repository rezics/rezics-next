import { ReadingLayoutContext } from '../../../books/reader/reading-layout';
import { openReaderPanel } from '../../support/reader-panel';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { narrataPlayLabel } from '../../../narrata/book';
import { savesCopy } from '../../../narrata/save-copy';
import { getLocale } from '../../../paraglide/runtime.js';
import { bookSeries, bookSummary, orchardEditions, seriesVolumes } from '../../../kernel/fixtures/book-showcase';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import {
  chapterReaderId,
  prepareEditionChapters,
  prepareReadingShelf,
} from '../../../kernel/fake/library-checkpoint-story';
import { releaseStoryChapter } from '../../../kernel/fake/hosted-book-release-story';
import { prepareIndependentSession } from '../../../kernel/fake/library-continue';
import { PageStory, pageReady } from '../../page';
import {
  catalogueStressChapterTitle,
  catalogueStressVolumeSubject,
  novelCatalogueStress,
} from '../../../kernel/fixtures/book-catalogue-stress';

const meta = {
  title: 'Library/Continue/Continue Page',
  id: 'pages-library-continue',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function readingPage(work?: { id: string; label: string }, hash = '', firstCheckpoint?: 'updated' | 'slow') {
  return (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={'/library/continue' + hash}
      prepareFixture={() => {
        const closeChapter = prepareReadingShelf(false, 'short', firstCheckpoint);
        const closeSession = prepareIndependentSession('measures', work);
        return () => {
          closeChapter();
          closeSession();
        };
      }}
    />
  );
}

const parameters = { admitted: ['personal_library', 'reading_progress', 'collections'] };

export const Reading: Story = {
  name: 'Saved chapter and independent progress',
  parameters,
  render: () => readingPage(),
  play: async ({ canvas }) => {
    await canvas.findByRole('link', { name: /The Meridian Register, Volume 01.*Chapter 2/ });
    await canvas.findByRole('link', { name: m.home_continue_label({ title: 'The Glass Observatory' }) });
  },
};

export const InteractiveReadingLink: Story = {
  ...Reading,
  name: 'Direct visit to interactive reading with no story saves',
  render: () => readingPage(undefined, '#interactive-reading'),
  play: async ({ canvas }) => {
    const section = await canvas.findByRole('region', { name: narrataPlayLabel(getLocale()) });
    await waitFor(() => expect(section).toHaveTextContent(savesCopy(getLocale()).empty));
    await waitFor(() => expect(section).toHaveFocus());
  },
};

export const Reread: Story = {
  ...Reading,
  name: 'Reread a chapter while tracking another edition',
  render: () => readingPage(catalogueStressVolumeSubject(novelCatalogueStress, 1)),
  play: async ({ canvas }) => {
    await canvas.findByRole('link', { name: /The Meridian Register, Volume 01.*Chapter 2/ });
  },
};

export const ChapterOnlyOnAnotherDevice: Story = {
  name: 'Another device saves a passage after the chapter list loads',
  parameters,
  render: () => readingPage(undefined, '', 'updated'),
};

export const TurnBeforeRestore: Story = {
  name: 'Turn a page while the saved passage loads',
  parameters,
  render: () => (
    <ReadingLayoutContext value={{ mode: 'paged' }}>{readingPage(undefined, '', 'slow')}</ReadingLayoutContext>
  ),
};

export const KeepSavedPassage: Story = {
  ...Reread,
  tags: ['!dev', 'interaction'],
  name: 'Interaction · cancel a reread replacement and recover the saved passage',
  play: async ({ canvas, canvasElement }) => {
    const restart = await canvas.findByRole('link', {
      name: m.library_hosted_chapter_start() + ' The Meridian Register, Volume 01',
    });
    restart.focus();
    await userEvent.keyboard('{Enter}');
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const save = await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() });
    await waitFor(() => expect(save).toBeEnabled());
    save.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(canvasElement.ownerDocument.body);
    const review = await dialog.findByRole('dialog', { name: m.book_reader_checkpoint_replace_title() });
    await expect(within(review).getByText(/^A narrow line for the winter tide/)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(save).toHaveFocus());
    const resume = canvas.getByRole('link', { name: m.book_reader_checkpoint_resume() });
    resume.focus();
    await userEvent.keyboard('{Enter}');
    const passage = await canvas.findByText(/^A narrow line for the winter tide/, { selector: '[data-block-id]' });
    await waitFor(() => expect(passage).toHaveFocus());
  },
};

export const ResumeAfterTurn: Story = {
  ...Reading,
  name: 'Return to a saved passage after trying the next chapter',
  play: async ({ canvas, canvasElement }) => {
    const selected = { name: /The Meridian Register, Volume 01.*Chapter 2/ };
    const book = await canvas.findByRole('link', selected);
    book.focus();
    await userEvent.keyboard('{Enter}');
    const nextChapter = catalogueStressChapterTitle(novelCatalogueStress, 3);
    await openReaderPanel(canvasElement, 'chapter-tools');
    const steps = await canvas.findAllByRole('link', { name: `${m.book_reader_next()} ${nextChapter}` });
    steps[0]!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: nextChapter })).toBeVisible();
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const resume = await canvas.findByRole('link', { name: m.book_reader_checkpoint_go() });
    await expect(within(resume).getByText('Chapter 2')).toBeVisible();
    await expect(resume).toHaveAttribute('aria-description', expect.stringContaining('Chapter 2'));
    resume.focus();
    await userEvent.keyboard('{Enter}');
    const passage = await canvas.findByText(/^A narrow line for the winter tide/, { selector: '[data-block-id]' });
    await waitFor(() => expect(passage).toHaveFocus());
    (await canvas.findByRole('link', { name: m.library_hosted_return() })).focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('link', selected);
    await waitFor(() => expect(returned).toHaveFocus());
  },
};

export const SavedUpdates: Story = {
  ...Reading,
  name: 'Check the next chapter and open a revision without replacing a save',
  play: async ({ canvas }) => {
    const original = await canvas.findByRole('link', { name: /The Harbor Lanterns.*Les lanternes du port/ });
    const saved = original.getAttribute('href');
    const volume = await canvas.findByRole('button', {
      name: m.library_hosted_updates() + ' The Meridian Register, Volume 01',
    });
    volume.focus();
    await userEvent.keyboard('{Enter}');
    const nextTitle = catalogueStressChapterTitle(novelCatalogueStress, 3);
    const portal = within(volume.ownerDocument.body);
    const next = await portal.findByRole('link', { name: m.book_reader_next() + ' · ' + nextTitle });
    await expect(next).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(volume).toHaveFocus());
    const harbor = canvas.getByRole('button', { name: m.library_hosted_updates() + ' The Harbor Lanterns' });
    harbor.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await portal.findByText(m.library_hosted_revised(), { exact: false })).toBeVisible();
    const link = portal.getByRole('link', { name: m.gapedition_open() });
    await expect(link).not.toHaveAttribute('href', saved!);
    link.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText((await releaseStoryChapter('current')).text)).toBeVisible();
    const back = await canvas.findByRole('link', { name: m.library_hosted_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('link', { name: /The Harbor Lanterns.*Les lanternes du port/ });
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(returned).toHaveAttribute('href', saved!);
    await expect(canvas.queryByRole('link', { name: m.gapedition_open() })).toBeNull();
  },
};

function prepareBranches() {
  const release = prepareBookShowcase('branching-sequels');
  const close = prepareEditionChapters();
  const progress = prepareIndependentSession('measures');
  return () => {
    progress();
    close();
    release();
  };
}

export const BranchingSequels: Story = {
  parameters,
  name: 'Two sequels at the end of the digital edition',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library/continue"
      prepareFixture={prepareBranches}
    />
  ),
};

export const ChooseSequelEdition: Story = {
  ...BranchingSequels,
  name: 'Interaction · decline one sequel and choose a translation of another',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement }) => {
    const digital = { name: /Japanese digital edition/ };
    const sequel = (volume: number) => {
      const title = bookSummary(seriesVolumes[volume]!.id, getLocale()).label.value;
      return { name: (name: string) => name.includes(m.library_hosted_sequel()) && name.includes(title) };
    };
    const open = async () => {
      const updates = await canvas.findByRole('button', digital);
      updates.focus();
      await userEvent.keyboard('{Enter}');
      return canvas.findByRole('link', sequel(1));
    };
    const saved = (await canvas.findByRole('link', digital)).getAttribute('href');
    const orchard = await open();
    await expect(orchard).toHaveAttribute('href', expect.stringContaining(seriesVolumes[1]!.id));
    const other = canvas.getByRole('link', sequel(3));
    await expect(other).toHaveAttribute('href', expect.stringContaining(seriesVolumes[3]!.id));
    const series = canvas.getByRole('link', { name: (name) => name.includes(m.work_franchise_kind_book_series()) });
    await expect(series).toHaveAttribute('href', expect.stringContaining(bookSeries.id));
    await expect(series).toHaveAttribute('href', expect.stringMatching(/\/contents$/));
    other.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('link', { name: /The Ferryman’s Almanac.*Hardcover/ }, { timeout: 15000 });
    canvasElement.ownerDocument.defaultView!.history.back();
    // The list can be replaced by a fresh admission on Back. Require the focused save to survive paint.
    await waitFor(async () => {
      const returned = canvas.getByRole('link', digital);
      await expect(returned).toHaveFocus();
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await expect(returned).toHaveFocus();
      await expect(returned).toHaveAttribute('href', saved!);
    });
    await expect(canvas.getByRole('button', digital)).toHaveAttribute('aria-expanded', 'false');
    (await open()).focus();
    await userEvent.keyboard('{Enter}');
    const french = await canvas.findByRole('link', { name: /Le verger des navires de retour/ }, { timeout: 15000 });
    await expect(french).toHaveAttribute('href', expect.stringContaining(orchardEditions[1]!.id));
    french.focus();
    await userEvent.keyboard('{Enter}');
    await expect(
      await canvas.findByRole('heading', { level: 1, name: /Le verger des navires de retour/ }),
    ).toBeVisible();
  },
};

export const Unavailable: Story = {
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => <PageStory visitor="Signed In" path="/library/continue" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_continue() })).toBeVisible();
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_continue_unavailable());
    await expect(canvas.queryByText(m.library_continue_empty())).toBeNull();
    const retry = { name: m.library_follow_retry() };
    canvas.getByRole('button', retry).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', retry)).toHaveFocus();
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_continue_unavailable());
  },
};

function prepareMixedReading() {
  const chapters = prepareReadingShelf();
  const progress = prepareIndependentSession();
  return () => {
    chapters();
    progress();
  };
}

export const MatchingChapters: Story = {
  parameters,
  name: 'Different books at chapter 2',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={chapterReaderId}
      path="/library/continue"
      prepareFixture={prepareMixedReading}
    />
  ),
};

export const MissingWorkTitles: Story = {
  parameters,
  name: 'Distinguish repeated chapter titles when work titles cannot be read',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={chapterReaderId}
      path="/library/continue"
      prepareFixture={() => prepareReadingShelf(true)}
    />
  ),
  play: async ({ canvas }) => {
    const list = within(await canvas.findByRole('region', { name: m.library_hosted_title() }));
    const chapters = await list.findAllByText('Chapter 2');
    await expect(chapters).toHaveLength(3);
    const updates = chapters.map((chapter) => within(chapter.closest('li')!).getByRole('button').textContent);
    await expect(new Set(updates).size).toBe(chapters.length);
  },
};

export const SavedChapterReturn: Story = {
  ...MatchingChapters,
  name: 'Interaction · identify a work and return to a later saved page',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement }) => {
    const books = async () => within(await canvas.findByRole('region', { name: m.library_hosted_title() }));
    const initial = await books();
    const chapter = await initial.findByRole('link', { name: /The Meridian Register, Volume 01.*Chapter 2/ });
    const work = catalogueStressVolumeSubject(novelCatalogueStress, 1);
    await expect(chapter).toHaveAttribute('href', expect.stringContaining(`subject=${work.id}`));
    await expect(initial.getAllByText('Chapter 2')).toHaveLength(3);
    const hidden = initial.getByText(m.book_reader_checkpoint_withheld()).closest('li')!;
    await expect(hidden.querySelector('a,time,bdi')).toBeNull();
    await userEvent.click(initial.getByRole('button', { name: (name) => name.startsWith(m.search_window_next()) }));
    const options = { name: /^The Meridian Register, Volume 21/ };
    const last = await initial.findByRole('link', options);
    const href = last.getAttribute('href');
    last.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('article')).toBeVisible();
    canvasElement.ownerDocument.defaultView!.history.back();
    const restored = await (await books()).findByRole('link', options);
    await expect(restored).toHaveAttribute('href', href);
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(
      (await books()).getByRole('button', { name: (name) => name.startsWith(m.search_window_previous()) }),
    ).toBeEnabled();
    canvasElement.ownerDocument.defaultView!.history.forward();
    const nextChapter = catalogueStressChapterTitle(
      novelCatalogueStress,
      20 * novelCatalogueStress.chaptersPerVolume + 3,
    );
    await openReaderPanel(canvasElement, 'chapter-tools');
    const steps = await canvas.findAllByRole('link', { name: `${m.book_reader_next()} ${nextChapter}` });
    await userEvent.click(steps[0]!);
    await expect(await canvas.findByRole('heading', { level: 1, name: nextChapter })).toBeVisible();
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const save = await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await canvas.findByText(m.book_reader_checkpoint_saved());
    await userEvent.click(await canvas.findByRole('link', { name: m.library_hosted_return() }));
    const newest = await books();
    const returned = await newest.findByRole('link', options);
    await expect(returned).toHaveTextContent(nextChapter);
    await expect(returned).not.toHaveAttribute('href', href);
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(newest.getByRole('link', { name: /The Meridian Register, Volume 01.*Chapter 2/ })).toBeVisible();
  },
};

// The title, stable occurrence and language are deliberately identical across the two releases.
export const ReviewReplacement: Story = {
  ...Reading,
  name: 'Review a newer publication before replacing a saved place',
  play: async ({ canvas, canvasElement }) => {
    const earlier = await releaseStoryChapter('earlier');
    const current = await releaseStoryChapter('current');
    const work = await canvas.findByRole('link', { name: /The Harbor Lanterns/ });
    await expect(work).toHaveAttribute('href', expect.stringContaining(earlier.identity.revisionId));
    await userEvent.click(work);
    await expect(await canvas.findByRole('article')).toHaveTextContent(earlier.text);
    const choices = await canvas.findByText(m.book_reader_current_publication());
    await userEvent.click(choices);
    await userEvent.click(await canvas.findByRole('button', { name: m.gapedition_open() }));
    await waitFor(() => expect(canvas.getByRole('article')).toHaveTextContent(current.text));
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const save = await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() });
    await waitFor(() => expect(save).toBeEnabled());
    const review = async () => {
      await userEvent.click(save);
      const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
        name: m.book_reader_checkpoint_replace_title(),
      });
      await expect(dialog).toHaveTextContent(m.book_reader_earlier_published_version());
      await expect(dialog).toHaveTextContent(m.book_reader_current_publication());
    };
    await review();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(save).toHaveFocus());
    const resume = canvas.getByRole('link', { name: m.book_reader_checkpoint_go() });
    await expect(within(resume).getByText(m.book_reader_earlier_published_version())).toBeVisible();
    await expect(resume).toHaveAttribute('href', expect.stringContaining(earlier.identity.revisionId));
    await review();
  },
};
