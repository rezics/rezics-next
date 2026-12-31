import { useCallback, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { visualNovelGenre } from '../../../kernel/fixtures/game-genres';
import { game } from '../../../kernel/fixtures/game-showcase';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { prepareSubjectCollections } from '../../../kernel/fake/collection-subject-choice';
import { likeVisit } from '../../support/like-visit';
import { openReadingStatus } from '../../support/book-showcase-story';
import { m } from '../../../paraglide/messages.js';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { SubjectPage, subjectPageTitle, type SubjectPageData } from '../../../features/pages/subject';
import { fromMarkdown } from '@rezics/document';
import { subjectRead } from '../../../features/pages/subject-read';
import { RatingsView } from '../../../features/pages/subject-ratings-view';
import { subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import subjectPageRecording from '../../../kernel/recorded/subject-page.json';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { libraryStateOptions } from '../../../library/profiles';
import type { Release } from '../../../subject/definitions';
import { getLocale } from '../../../paraglide/runtime';
import { subjectTabs } from '../../../features/pages/views';
import { PageStory, PatternStory, exposureStory, pagePaths, pageReady } from '../../page';
import { ratingsFixtures } from '../../../kernel/fake/ratings';
import { prepareSubjectEntryUndo } from '../../../kernel/fake/library-entry-undo';
import { IMPORTED_VN_SUBJECT_ID } from '../../../kernel/fake/ratings';
import { storySubjects } from '../../../kernel/story-subjects';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { continuationSubject } from '../../../kernel/fake/view-continuation';
import { AppShell } from '../../../shell/shell';
import { collectionItemCount } from '../../../shell/collection-item-count';
import { Cover, type CoverSubject, type CoverSummary } from '@rezics/ui/cover';
import { CoverViewer } from '@rezics/ui/cover-viewer';

function countUnavailablePage(): SubjectPageData {
  const page = structuredClone(subjectPageRecording) as unknown as SubjectPageData;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject,
    account: page.account ?? null,
  });
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind !== 'links' || read.property !== 'schema:exampleOfWork') continue;
    const result = page.reads[key];
    if (
      result?.status === 200 &&
      typeof result.body === 'object' &&
      result.body !== null &&
      !Array.isArray(result.body)
    ) {
      delete (result.body as Record<string, unknown>).count;
    }
  }
  return page;
}

function CountUnavailablePageStory() {
  const page = countUnavailablePage();
  return (
    <PatternStory visitor="Signed In" path={pagePaths.subject}>
      <AppShell>
        <SubjectPage
          page={page}
          locale={getLocale()}
          messages={subjectPageMessages()}
          tabs={subjectTabs(page)}
          tabLabels={viewTabLabels()}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Subject Page/Overview',
  tags: ['api-owner'],
  id: 'pages-subjects-subject',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const recordedRelease = definitions.release as unknown as Release;

function bookStateLabel(index: number): string {
  return libraryStateOptions(recordedRelease, 'schema:Book', getLocale())[index]?.label.text ?? m.library_other();
}
async function subjectReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  await canvas.findByRole('heading', {
    level: 1,
    name: subjectPageTitle(subjectPageRecording as unknown as SubjectPageData, getLocale()),
  });
  const covers = context.canvasElement.querySelectorAll('[data-slot="subject-header"] [data-slot="cover"]');
  if (covers.length === 0) throw new Error('The recorded subject header cover did not render.');
  for (const cover of covers) await expect(cover).toHaveAttribute('data-state', 'placeholder');
}

const member = likeVisit(false);
export const SignedIn: Story = {
  name: 'Member',
  parameters: {
    docs: {
      codePanel: true,
      source: { code: '<PageStory visitor="Signed In" {...likeVisit(false)} path={pagePaths.subject} />' },
    },
  },
  play: subjectReady,
  render: () => <PageStory visitor="Signed In" {...member} path={pagePaths.subject} />,
};
export const SignedOut: Story = {
  name: 'Signed out',
  play: subjectReady,
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} />,
};

/** Illustrative passage fixtures on the recorded composition, not new native evidence. */
function ReadingPassageStory({ rich = false, spoiler = false }: { rich?: boolean; spoiler?: boolean }) {
  const [page] = useState(() => {
    const page = structuredClone(subjectPageRecording) as unknown as SubjectPageData;
    const read = subjectRead(page);
    if (!read) throw new Error('The recorded subject read is missing.');
    const passage = [
      'An engine failure leaves a pilot alone in the Sahara with water for barely a week. While he works on the plane, a child appears and asks him to draw a sheep. The visitor offers no explanation of how he crossed the desert. Little by little his stories reveal the small planet he left behind and the rose he cared for there.',
      'On his way to Earth the prince has met a solitary king, a lamplighter and a geographer. Each has a different idea of what makes a life worthwhile. A friendship with a fox helps him understand why one particular rose matters to him.',
      'As the pilot works to get home, the prince begins to plan a journey of his own.',
    ].join('\n\n');
    if (rich) {
      read.subject.descriptions = {
        en: 'An aviator stranded in the desert meets a visitor from a tiny planet.',
        'zh-Hant': '一名受困沙漠的飛行員，遇見了來自小行星的旅人。',
        ja: '砂漠に不時着した飛行士が、小さな星から来た旅人と出会う。',
      };
      const statement = read.subject.statements['schema:abstract']?.[0];
      if (!statement || statement.value.type !== 'value') throw new Error('The recorded summary is missing.');
      const document = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
      const digest = 'a'.repeat(64);
      statement.value.content = { language: 'en', document, digest };
      read.body.documents = {
        [statement.id]: {
          id: document,
          subjectId: read.subject.id,
          candidateId: statement.id,
          language: 'en',
          digest,
          availability: 'available',
          body: fromMarkdown(
            `${passage}\n\n[Reading notes](https://example.test/notes) and >!the hidden ending!<.`,
            'text',
          ),
        },
      };
      statement.qualifiers = spoiler
        ? [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+1', unit: '1' } },
            },
          ]
        : [];
      read.subject.statements['schema:abstract'] = [statement];
    } else {
      delete read.subject.statements['schema:abstract'];
      read.subject.descriptions = { en: passage };
    }
    return page;
  });
  return (
    <PatternStory visitor="Signed Out" path={pagePaths.subject}>
      <AppShell>
        <SubjectPage
          page={page}
          locale={getLocale()}
          messages={subjectPageMessages()}
          tabs={subjectTabs(page)}
          tabLabels={viewTabLabels()}
          reader={{ spoilerLevel: 0, suitability: 'blur' }}
        />
      </AppShell>
    </PatternStory>
  );
}

export const LongFallbackDescription: Story = {
  name: 'Long fallback description',
  render: () => <ReadingPassageStory />,
};

export const SummaryWithSynopsis: Story = {
  name: 'One-sentence summary and full synopsis',
  render: () => <ReadingPassageStory rich />,
};

export const SpoilerLongSummary: Story = {
  name: 'Spoiler with long summary',
  render: () => <ReadingPassageStory rich spoiler />,
};

const currentLike = likeVisit(true);
function prepareCollectionVisit(publishOnAdd = false, response?: Parameters<typeof prepareSubjectCollections>[1]) {
  const releaseLike = currentLike.prepareFixture();
  const releaseCollections = prepareSubjectCollections(publishOnAdd, response);
  return () => {
    releaseCollections();
    releaseLike();
  };
}
export const LikeWithoutCollections: Story = {
  parameters: { admitted: [] },
  render: () => <PageStory visitor="Signed In" {...member} path={pagePaths.subject} />,
  play: async (context) => {
    await subjectReady(context);
    const trigger = await within(context.canvasElement).findByRole('button', {
      name: m.library_subject_add_collection(),
    });
    await userEvent.click(trigger);
    const panel = await within(document.body).findByRole('dialog', { name: m.library_subject_add_collection() });
    const view = within(panel);
    const like = await view.findByRole('button', { name: m.like_add_to_liked() });
    const audience = await view.findByRole('button', {
      name: m.library_manage_likes() + ' · ' + m.library_visibility_public(),
    });
    await waitFor(() => expect(like).toHaveAttribute('aria-disabled', 'false'));
    await expect(panel.querySelector('[data-collection-rows]')).toBeNull();
    await userEvent.click(audience);
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    const editor = within(await within(document.body).findByRole('dialog', { name: m.library_manage_likes() }));
    await userEvent.click(editor.getAllByRole('radio')[0]!);
    await userEvent.click(editor.getByRole('button', { name: m.reaction_like() }));
    await waitFor(() => expect(like).toHaveAttribute('aria-pressed', 'true'));
    await expect(audience).toHaveTextContent(m.library_visibility_private());
    await expect(like).toHaveAccessibleName(m.library_dynamic_liked());
    await userEvent.click(audience);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(audience).toHaveFocus());
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(like);
    await waitFor(() => expect(like).toHaveAttribute('aria-pressed', 'false'));
    await expect(audience).toHaveTextContent(m.library_visibility_public());
    await userEvent.click(like);
    await waitFor(() => expect(like).toHaveAttribute('aria-pressed', 'true'));
    await expect(audience).toHaveTextContent(m.library_visibility_public());
  },
};
export const ChangedCollectionVisibility: Story = {
  name: 'Private destination published during review',
  render: () => (
    <PageStory visitor="Signed In" {...currentLike} prepareFixture={preparePublishingVisit} path={pagePaths.subject} />
  ),
  play: async (context) => {
    await subjectReady(context);
    const trigger = await within(context.canvasElement).findByRole('button', {
      name: m.library_subject_add_collection(),
    });
    await waitFor(() => expect(trigger).toHaveAttribute('data-add-to-collection'));
    trigger.focus();
    await userEvent.keyboard('{Shift>}{F10}{/Shift}');
    const sheet = await within(document.body).findByRole('dialog', { name: m.library_subject_add_collection() });
    const view = within(sheet);
    const target = await view.findByRole('button', { name: /To read this winter/, pressed: false });
    await expect(target).toHaveTextContent(m.library_visibility_private());
    await userEvent.click(target);
    const add = await view.findByRole('button', { name: m.library_subject_add_private() });
    await userEvent.click(add);
    await expect(await view.findByRole('alert')).toHaveTextContent(m.library_subject_add_destination_changed());
    await expect(add).toBeDisabled();
    await expect(view.queryByText(m.library_subject_collection_added())).toBeNull();
    await waitFor(() =>
      expect(view.getByRole('button', { name: /To read this winter/, pressed: false })).toHaveTextContent(
        m.library_visibility_public(),
      ),
    );
  },
};

function preparePublishingVisit() {
  return prepareCollectionVisit(true);
}

async function openCollectionMenu(context: { canvasElement: HTMLElement }, ready = subjectReady) {
  await ready(context);
  const trigger = await within(context.canvasElement).findByRole('button', {
    name: m.library_subject_add_collection(),
  });
  await waitFor(() => expect(trigger).toHaveAttribute('data-add-to-collection'));
  await userEvent.click(trigger);
  const sheet = await within(document.body).findByRole('dialog', { name: m.library_subject_add_collection() });
  await waitFor(() => expect(sheet).toBeVisible());
  return sheet;
}

const countsVisit = () => prepareCollectionVisit(false, 'counts');
const deniedVisit = () => prepareCollectionVisit(false, 'denied');
const libraryVisit = () => prepareCollectionVisit(false, 'library');

export const FindCollection: Story = {
  name: 'Choose among book, game and mixed collections',
  render: () => (
    <PageStory visitor="Signed In" {...currentLike} prepareFixture={libraryVisit} path={pagePaths.subject} />
  ),
  play: async (context) => {
    const sheet = await openCollectionMenu(context);
    await within(sheet).findByRole('searchbox', { name: m.library_collections_search() });
    await waitFor(() => {
      const rows = within(sheet.querySelector<HTMLElement>('[data-collection-rows]')!);
      expect(rows.getByText(m.library_subject_multiplicity({ count: 2 }), { exact: false })).toHaveTextContent(
        'Adaptations',
      );
      expect(rows.getByText('Read in chapter order.').closest('li')?.querySelector('a')).toBeNull();
      expect(rows.getByText('Compare the translations.').closest('li')?.querySelector('a')).toBeTruthy();
    });
  },
};

const interruptedAdd = () => prepareCollectionVisit(false, 'lost-reply');

export const UnconfirmedCollectionAdd: Story = {
  name: 'Retry the same add to one of three collections with the same name',
  globals: { viewport: { value: 'phone390' } },
  render: () => (
    <PageStory visitor="Signed In" {...currentLike} prepareFixture={interruptedAdd} path={pagePaths.subject} />
  ),
  play: async (context) => {
    const sheet = await openCollectionMenu(context);
    const choices = within(sheet);
    const clue = await choices.findByText('Compare the translations.');
    await userEvent.click(clue.closest('li')!.querySelector('button[aria-pressed]')!);
    await userEvent.click(await choices.findByRole('button', { name: m.library_subject_chooser_repeat() }));
    const retry = await choices.findByRole('button', { name: m.library_subject_retry_add() });
    await expect(retry).toHaveAccessibleDescription(/Compare the translations/);
    await userEvent.keyboard('{Escape}');
    const outside = await within(context.canvasElement).findByRole('button', { name: m.library_subject_retry_add() });
    await expect(outside).toHaveAccessibleDescription(/Compare the translations/);
  },
};

function firstCollectionVisit() {
  const releaseLike = member.prepareFixture();
  const releaseCollections = prepareSubjectCollections(false, 'first');
  return () => {
    releaseCollections();
    releaseLike();
  };
}
export const FirstCollection: Story = {
  name: 'Create a first collection without losing the subject',
  render: () => (
    <PageStory visitor="Signed In" {...member} prepareFixture={firstCollectionVisit} path={pagePaths.subject} />
  ),
  play: async (context) => {
    const sheet = await openCollectionMenu(context);
    const choices = within(sheet);
    await choices.findByText(m.library_subject_no_curated_collections());
    await expect(choices.getByRole('link', { name: m.library_collection_new() })).toBeVisible();
  },
};

function gameCollectionVisit() {
  const releaseGame = prepareGameShowcase('rich', 'show');
  const releaseCollections = prepareCollectionVisit(false, 'game');
  return () => {
    releaseCollections();
    releaseGame();
  };
}

export const FindGameCollection: Story = {
  name: 'Choose from the same collections for a game',
  render: () => (
    <PageStory
      visitor="Signed In"
      {...currentLike}
      prepareFixture={gameCollectionVisit}
      path={subjectHref(game, getLocale()).href}
    />
  ),
  play: async (context) => {
    const sheet = await openCollectionMenu(context, pageReady);
    const choices = within(sheet);
    await choices.findByRole('searchbox', { name: m.library_collections_search() });
    await waitFor(() => expect(sheet.querySelector('[data-collection-rows] li')).toHaveTextContent('Harbour club'));
    await expect(choices.getByText('For a rainy day')).toBeVisible();
  },
};

export const CollectionCounts: Story = {
  render: () => (
    <PageStory visitor="Signed In" {...currentLike} prepareFixture={countsVisit} path={pagePaths.subject} />
  ),
  play: async (context) => {
    const sheet = await openCollectionMenu(context);
    const choices = within(sheet);
    const empty = await choices.findByRole('button', { name: /To read this winter/, pressed: false });
    await expect(empty).toBeEnabled();
    await expect(choices.queryByText('Missing classification')).toBeNull();
    await expect(choices.getByRole('button', { name: /Books I come back to/, pressed: false })).toHaveTextContent(
      m.discovery_count_unavailable(),
    );
  },
};

export const ConfirmCollectionByKeyboard: Story = {
  tags: ['interaction', '!dev'],
  render: CollectionCounts.render!,
  play: async (context) => {
    const choices = within(await openCollectionMenu(context));
    const destination = { name: /To read this winter/, pressed: false };
    const empty = await choices.findByRole('button', destination);
    empty.focus();
    await userEvent.keyboard('{Enter}');
    const confirm = await choices.findByRole('button', { name: m.library_subject_add_private() });
    await userEvent.tab();
    await userEvent.tab();
    await expect(confirm).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const result = within(await choices.findByRole('navigation', { name: m.library_subject_heading() }));
    // The refreshed list replaces the original controls after the receipt appears.
    await waitFor(() => expect(choices.getByRole('button', destination)).toHaveTextContent(collectionItemCount(1)));
    await expect(result.getByRole('status')).toHaveFocus();
    await userEvent.tab();
    const link = result.getByRole('link', {
      name: m.library_subject_collection_open({ title: 'To read this winter' }),
    });
    await expect(link).toHaveFocus();
    await expect(link).toHaveAttribute('href', expect.stringMatching(/#find-member-[0-9a-f-]{36}$/));
  },
};

export const CollectionAccessDenied: Story = {
  render: () => (
    <PageStory visitor="Signed In" {...currentLike} prepareFixture={deniedVisit} path={pagePaths.subject} />
  ),
  play: async (context) => {
    const sheet = await openCollectionMenu(context);
    await expect(await within(sheet).findByRole('alert')).toHaveTextContent(m.library_subject_unavailable());
    await expect(sheet.querySelector('[data-collection-rows]')).toBeNull();
  },
};

export const CollectionMenuOpen: Story = {
  play: async (context) => {
    const sheet = await openCollectionMenu(context);
    await within(sheet).findByRole('button', {
      name: m.library_manage_likes() + ' · ' + m.library_visibility_private(),
    });
    await within(sheet).findByRole('heading', { name: m.library_subject_chooser_heading() });
    await waitFor(() =>
      expect(sheet.querySelector('[data-collection-rows]')).toHaveTextContent(
        m.library_subject_multiplicity({ count: 1 }),
      ),
    );
  },
  render: () => (
    <PageStory visitor="Signed In" {...currentLike} prepareFixture={prepareCollectionVisit} path={pagePaths.subject} />
  ),
};

/** The signed-out subject page with its cover viewer open, for review of the original image and credit. */
export const CoverViewerOpen: Story = {
  name: 'Cover Viewer Open',
  render: () => <PageStory visitor="Signed Out" path={`${pagePaths.subject}?sourceRecords=all`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const heading = await canvas.findByRole('heading', { level: 1 });
    const title = heading.textContent?.trim() ?? '';
    const sources = await canvas.findByRole('region', { name: m.subject_sources() });
    const source = within(sources).getByRole('link', { name: 'Generated fixture' });
    await expect(source).toBeVisible();
    const trigger = canvas.getByRole('button', { name: m.subject_cover_open({ title }) });
    await userEvent.click(trigger);
    const dialog = await within(document.body).findByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await expect(within(dialog).getByRole('link', { name: source.textContent! })).toHaveAttribute(
      'href',
      source.getAttribute('href'),
    );
  },
};

const viewerSubject: CoverSubject = { id: 'story-cover', title: 'The Little Prince', types: ['schema:Book'] };
const viewerCover: CoverSummary = {
  media: 'story-cover',
  width: 1200,
  height: 1800,
  placeholder: { thumbhash: '', color: '#526879' },
  variants: [
    { format: 'webp', width: 320 },
    { format: 'webp', width: 640 },
  ],
  focalPoint: null,
  credit: {
    rightsHolder: 'Story cover artist',
    via: { name: 'Story archive', url: 'https://archive.example.test/covers' },
    license: 'CC-BY-4.0',
  },
};
const viewerImage = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="640" height="960" fill="#526879"/><circle cx="430" cy="270" r="120" fill="#f4d58d"/><path d="M0 740 Q320 620 640 760 V960 H0Z" fill="#223843"/></svg>')}`;
const viewerSource = () => viewerImage;
const failedViewerSource = () => 'data:image/png;base64,AAAA';

function CoverViewerInteractionStory() {
  const [open, setOpen] = useState(false);
  const withheld = { ...viewerCover, media: 'withheld-story-cover', withheld: 'suitability' as const };
  return (
    <div className="flex flex-wrap items-start gap-6 p-6">
      <div data-testid="missing-cover">
        <Cover
          subject={{ ...viewerSubject, id: 'missing-cover', title: 'Missing cover' }}
          cover={null}
          size="lg"
          src={viewerSource}
          action={{ label: 'Open missing', onActivate: () => setOpen(true) }}
        />
      </div>
      <div data-testid="cjk-missing-cover">
        <Cover
          subject={{ ...viewerSubject, id: 'cjk-missing-cover', title: '星を追う図書館：迷子の夜' }}
          cover={null}
          size="lg"
          src={viewerSource}
          action={{ label: 'Open missing CJK cover', onActivate: () => setOpen(true) }}
        />
      </div>
      <div data-testid="failed-cover">
        <Cover
          subject={{ ...viewerSubject, id: 'failed-cover', title: 'Failed cover' }}
          cover={{ ...viewerCover, media: 'failed-story-cover' }}
          size="lg"
          src={failedViewerSource}
          action={{ label: 'Open failed', onActivate: () => setOpen(true) }}
        />
      </div>
      <div data-testid="withheld-cover">
        <Cover
          subject={viewerSubject}
          cover={withheld}
          size="lg"
          src={viewerSource}
          action={{ label: 'Open withheld', onActivate: () => setOpen(true) }}
        />
      </div>
      <CoverViewer
        subject={viewerSubject}
        cover={withheld}
        src={viewerSource}
        labels={{ title: viewerSubject.title, via: 'via', close: 'Close cover', unavailable: 'Image unavailable' }}
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}

export const CoverViewerInteraction: Story = {
  name: 'Cover Viewer Interaction',
  render: () => <CoverViewerInteractionStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const missing = canvas.getByTestId('missing-cover');
    const cjkMissing = canvas.getByTestId('cjk-missing-cover');
    const failed = canvas.getByTestId('failed-cover');
    const withheld = canvas.getByTestId('withheld-cover');
    await waitFor(() =>
      expect(failed.querySelector('[data-slot="cover"]')).toHaveAttribute('data-state', 'placeholder'),
    );
    await expect(within(missing).queryByRole('button', { name: 'Open missing' })).toBeNull();
    await expect(within(cjkMissing).queryByRole('button', { name: 'Open missing CJK cover' })).toBeNull();
    await expect(within(failed).queryByRole('button', { name: 'Open failed' })).toBeNull();
    await expect(within(withheld).queryByRole('button', { name: 'Open withheld' })).toBeNull();
    await expect(within(withheld).getByRole('button', { name: 'Show cover' })).toBeVisible();
    await expect(within(document.body).queryByRole('dialog')).toBeNull();
  },
};

async function heroReady(context: { canvasElement: HTMLElement }, reveal: boolean) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await view.findByRole('heading', { level: 1, name: /The Little Prince/ });
  const spoiler = await view.findByRole('button', { name: m.subject_spoiler_show() });
  await expect(spoiler).toBeVisible();
  const fact = spoiler.closest('[data-slot="spoiler-blur"]')!;
  await expect(fact.querySelector('[inert][aria-hidden="true"]')).toHaveTextContent(
    'the prince returns to his asteroid',
  );
  if (reveal) {
    await userEvent.click(spoiler);
    await expect(fact.querySelector('[inert]')).toBeNull();
    await expect(await view.findByText('the prince returns to his asteroid')).toBeVisible();
  }
}

export const HeroSignedInSpoilersHidden: Story = {
  name: 'Hero / Signed In / Spoilers Hidden',
  play: (context) => heroReady(context, false),
  render: () => <PageStory visitor="Signed In" path={pagePaths.subject} />,
};
export const HeroSignedInSpoilersShown: Story = {
  tags: ['!dev'],
  name: 'Hero / Signed In / Spoilers Shown',
  play: (context) => heroReady(context, true),
  render: () => <PageStory visitor="Signed In" path={pagePaths.subject} />,
};
export const HeroSignedOutSpoilersHidden: Story = {
  name: 'Hero / Signed Out / Spoilers Hidden',
  play: (context) => heroReady(context, false),
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} />,
};
export const HeroSignedOutSpoilersShown: Story = {
  tags: ['!dev'],
  name: 'Hero / Signed Out / Spoilers Shown',
  play: (context) => heroReady(context, true),
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} />,
};

export const GlobalScore: Story = {
  name: 'Global score',
  play: pageReady,
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.subject}
      ratings={ratingsFixtures['subject-ratings-global'].preview}
      ratingsFixture="subject-ratings-global"
    />
  ),
};

export const RealmsAndOwnVote: Story = {
  name: 'Realms and own vote',
  play: pageReady,
  render: () => <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-realms" />,
};

export const BelowThreshold: Story = {
  tags: ['!dev'],
  name: 'Below threshold',
  play: pageReady,
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.subject}
      ratings={ratingsFixtures['subject-ratings-below-threshold'].preview}
      ratingsFixture="subject-ratings-below-threshold"
    />
  ),
};

export const ImportedScores: Story = {
  tags: ['!dev'],
  name: 'Imported scores',
  play: pageReady,
  render: () => {
    const subject = storySubjects.find(({ id }) => id === IMPORTED_VN_SUBJECT_ID);
    if (!subject || !('genres' in subject) || !subject.genres.includes(visualNovelGenre.id))
      throw new Error('The imported game is missing its visual novel genre.');
    const locale = getLocale();
    const label = (subject.labels as Record<string, string>)[locale] ?? subject.labels.en;
    return (
      <main className="mx-auto w-full max-w-5xl space-y-8 p-6">
        <header className="space-y-2">
          <h1 className="font-sans text-3xl font-semibold tracking-tight">{label}</h1>
          <p className="text-muted-foreground">{visualNovelGenre.labels[locale] ?? visualNovelGenre.labels.en}</p>
        </header>
        <RatingsView
          control={{
            subjectId: IMPORTED_VN_SUBJECT_ID,
            locale,
            returnTo: subjectHref({ id: IMPORTED_VN_SUBJECT_ID, label }, locale).href,
            session: 'signed-out',
            own: { reader: null, kind: 'ready', units: null },
          }}
          data={ratingsFixtures['subject-ratings-imported'].preview}
          id="clannad-ratings"
          locale={locale}
          subject={IMPORTED_VN_SUBJECT_ID}
        />
      </main>
    );
  },
};

export const OwnVoteForbidden: Story = {
  tags: ['!dev'],
  name: 'Own vote forbidden',
  play: pageReady,
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.subject}
      ratings={ratingsFixtures['subject-ratings-own-forbidden'].preview}
      ratingsFixture="subject-ratings-own-forbidden"
    />
  ),
};

export const CountUnavailable: Story = {
  tags: ['!dev'],
  name: 'Count Unavailable',
  play: pageReady,
  render: () => <CountUnavailablePageStory />,
};
export const ExposureOpen: Story = exposureStory(pagePaths.subject);
export const ExposureClosed: Story = exposureStory(pagePaths.subject, true);

const undoParameters = {
  admitted: ['personal_library', 'library_entry.delete', 'library_entry.restore', 'reading_progress', 'collections'],
};

function SubjectUndoStory({ outcome = 'ok' }: { outcome?: 'ok' | 'occupied' | 'stale' | 'expired' }) {
  const prepareFixture = useCallback(() => {
    const requests = prepareStoryServerRequests();
    const release = prepareSubjectEntryUndo(outcome);
    return () => {
      release();
      requests();
    };
  }, [outcome]);
  return (
    <PageStory visitor="Signed In" credentialMode="session" path={pagePaths.subject} prepareFixture={prepareFixture} />
  );
}

async function removeSubjectEntry(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  await openReadingStatus(context);
  const view = within(context.canvasElement);
  const remove = await view.findByRole('button', { name: m.library_entry_management_remove() });
  await waitFor(() => expect(remove).toBeEnabled());
  await userEvent.click(remove);
  const review = await view.findByRole('region', { name: m.library_entry_removal_heading() });
  await userEvent.click(within(review).getByRole('button', { name: m.library_entry_management_remove() }));
  const library = view.getByRole('region', { name: m.library_subject_heading() });
  const undo = await within(library).findByRole('button', { name: m.editor_undo() });
  await expect(undo).toBeVisible();
  return undo;
}

export const UndoAfterLibraryRemoval: Story = {
  parameters: undoParameters,
  tags: ['!dev'],
  name: 'Member, entry removed',
  play: async (context) => {
    await removeSubjectEntry(context);
  },
  render: () => <SubjectUndoStory />,
};

export const UndoRestored: Story = {
  parameters: undoParameters,
  tags: ['!dev'],
  name: 'Member, entry restored',
  play: async (context) => {
    await userEvent.click(await removeSubjectEntry(context));
    await waitFor(() =>
      expect(
        within(context.canvasElement).getByRole('combobox', { name: m.library_subject_entry() }),
      ).toHaveTextContent(bookStateLabel(0)),
    );
  },
  render: () => <SubjectUndoStory />,
};

function refusedSubjectRestore(reason: 'occupied' | 'stale' | 'expired') {
  return async (context: { canvasElement: HTMLElement }) => {
    await userEvent.click(await removeSubjectEntry(context));
    const view = within(context.canvasElement);
    await expect(await view.findByText(m[`library_restore_${reason}`]())).toBeVisible();
    if (reason === 'occupied')
      await waitFor(() =>
        expect(view.getByRole('combobox', { name: m.library_subject_entry() })).toHaveTextContent(bookStateLabel(2)),
      );
  };
}

export const RestoreOccupied: Story = {
  parameters: undoParameters,
  tags: ['!dev'],
  name: 'Restore blocked by existing entry',
  play: refusedSubjectRestore('occupied'),
  render: () => <SubjectUndoStory outcome="occupied" />,
};

export const RestoreStale: Story = {
  parameters: undoParameters,
  tags: ['!dev'],
  name: 'Restore blocked by changed entry',
  play: refusedSubjectRestore('stale'),
  render: () => <SubjectUndoStory outcome="stale" />,
};

export const RestoreExpired: Story = {
  parameters: undoParameters,
  tags: ['!dev'],
  name: 'Restore window expired',
  play: refusedSubjectRestore('expired'),
  render: () => <SubjectUndoStory outcome="expired" />,
};

export const PublicCommunity: Story = {
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: 'A small book with lasting questions' })).toBeVisible();
    const community = canvas.getByRole('navigation', { name: m.subject_community_join() });
    await expect(within(community).getByRole('link', { name: new RegExp(m.subject_discussion()) })).toBeVisible();
  },
};

const path = subjectViewHref(continuationSubject, 'en', 'editions').replace(/^\/en/, '');

const continuedPath = `${path}?node=editions&cursor=continuation-next`;

async function continuationReady(context: { canvasElement: HTMLElement }, later: boolean) {
  await pageReady(context);
  const stream = context.canvasElement.querySelector<HTMLElement>('[data-node="editions"]')!;
  const canvas = within(stream);
  await expect(await canvas.findByRole('link', { name: later ? 'Later edition 3' : 'First edition 12' })).toBeVisible();
  const next = stream.querySelector<HTMLAnchorElement>('a[rel="next"]');
  if (later) {
    await expect(next).toBeNull();
    await expect(canvas.queryByRole('link', { name: 'First edition 1' })).toBeNull();
  } else {
    const url = new URL(next!.href);
    await expect(url.searchParams.get('node')).toBe('editions');
    await expect(url.searchParams.get('cursor')).toBe('continuation-next');
  }
}

export const Editions: Story = {
  name: 'Editions, first page',
  tags: ['!dev'],
  play: (context) => continuationReady(context, false),
  render: () => <PageStory visitor="Signed Out" path={path} />,
};
export const EditionsSecondPage: Story = {
  name: 'Editions, next page',
  tags: ['!dev'],
  play: (context) => continuationReady(context, true),
  render: () => <PageStory visitor="Signed Out" path={continuedPath} />,
};

/** Connected route fixtures: assertions are authored, UNRUN in this source delivery. */
export const RatingSourceFailure: Story = {
  name: 'Ratings / Independent source failure',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(context.canvasElement.querySelector('[data-slot="public-rating-figure"]')).not.toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="rating-distribution"]')).not.toBeNull();
    await expect(await canvas.findByText(m.rating_population_choose())).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-source="statistics"][data-state="failed"]')).not.toBeNull();
  },
  render: () => (
    <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-statistics-failed" />
  ),
};
export const SparseRatingPopulations: Story = {
  name: 'Ratings / Sparse population page with next',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.rating_population_empty_page())).toBeVisible();
    const next = canvas.getByRole('button', { name: m.rating_population_next() });
    await userEvent.click(next);
    const first = await canvas.findByRole('checkbox', { name: 'The Quiet Novel Club' });
    await expect(canvas.getAllByRole('checkbox').length).toBeGreaterThan(3);
    await expect(first).toHaveFocus();
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-sparse" />,
};
