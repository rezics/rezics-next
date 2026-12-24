import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Suspense, use, useState } from 'react';
import { hostedBookAddressHref, hostedBookSubjectHref } from '../../../books/reader/address';
import {
  prepareStressCheckpoint,
  stressCheckpointChapter,
  stressCheckpointReader,
} from '../../../kernel/fake/book-catalogue-stress';
import { prepareHostedBookProgressReturn } from '../../../kernel/fake/hosted-book-progress-return';
import {
  prepareWithdrawnRelease,
  releaseStoryChapter,
  releaseStoryChapterTitle,
  type ReleaseStoryEdition,
} from '../../../kernel/fake/hosted-book-release-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryEntriesStoryMode, setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import {
  catalogueStressChapterTitle,
  catalogueStressPartLabel,
  catalogueStressVolume,
  novelCatalogueStress,
} from '../../../kernel/fixtures/book-catalogue-stress';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { expand } from '../../support/book-catalogue-story';

const meta = {
  title: 'Book/Reader/Installed Reader',
  id: 'pages-book-installed-reader',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Choose a publication as a guest or resume a saved passage in The Meridian Register.',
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

export const GuestTraversal: Story = {
  ...PublicationSelection,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(
      await canvas.findByRole('heading', { level: 1, name: m.book_reader_catalogues_heading() }),
    ).toBeVisible();
    await userEvent.click(await canvas.findByRole('link', { name: novelCatalogueStress.label }));
    await expand(canvas, contentsButton(catalogueStressVolume(1)));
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
      const outline = canvas.getByText(m.book_reader_outline(), { selector: 'summary span' }).closest('summary')!;
      await userEvent.click(outline);
      const trail = canvas.getByRole('navigation', { name: m.book_reader_context() });
      const links = [...trail.querySelectorAll('a')];
      await expect(links.map((link) => link.textContent)).toEqual([
        m.book_reader_root(),
        catalogueStressVolume(1),
        catalogueStressPartLabel(1),
      ]);
      await userEvent.click(outline);
      await expect(await canvas.findByRole('article')).toBeVisible();
    };
    await chapterReady(1);

    const next = await canvas.findAllByRole('link', { name: `${m.book_reader_next()} ${chapterTitle(2)}` });
    await userEvent.click(next[0]!);
    await chapterReady(2);
    await expect(canvas.queryByRole('button', { name: m.book_reader_checkpoint_save() })).toBeNull();
    await expect(canvas.queryByText(m.book_reader_bookmarks())).toBeNull();
    await userEvent.click(canvas.getByText(m.book_reader_tools(), { selector: 'summary span' }).closest('summary')!);
    const contents = canvas.getByRole('link', { name: m.book_reader_contents() });
    const origin = new URL(contents.getAttribute('href')!, window.location.origin);
    await expect(origin.searchParams.get('view')).toBe('contents');
    await expect(origin.searchParams.get('catalogueReturn')).toBe('1');
    await expect(origin.searchParams.get('bodySha256')).toMatch(/^[0-9a-f]{64}$/);
    contents.focus();
    await userEvent.keyboard('{Enter}');
    const selected = await canvas.findByRole('link', {
      name: `${m.book_reader_open_chapter()} · ${chapterTitle(2)}`,
      current: 'location',
    });
    await waitFor(() => expect(selected).toHaveFocus());
    await expect(canvasElement.querySelector('[data-shell-header]')).toBeVisible();
    await expect(new URL(selected.getAttribute('href')!, window.location.origin).searchParams.get('occurrence')).toBe(
      origin.searchParams.get('occurrence'),
    );
    await userEvent.click(selected);
    await chapterReady(2);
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
    await userEvent.click(await canvas.findByRole('link', { name: novelCatalogueStress.label }));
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

function prepareCompletedProgressChapter() {
  setLibraryMemberStoryState('populated');
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  const dispose = prepareHostedBookProgressReturn();
  return () => {
    dispose();
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({});
  };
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
