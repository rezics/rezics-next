import { visitedPageName } from '../../support/visited-page-name';
import { useStoryMember } from '../../support/visitor';
import { coverSrc } from '../../../media/cover-src';
import { chooseSelectOptionByName, chooseSelectValue, expectSelectValue } from '../../support/select-option';
import { pickText } from '@rezics/composition';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useCallback } from 'react';
import {
  fieldnotes,
  fieldnotesCurrent,
  fieldnotesPreview,
  previewLinux,
  fieldnotesCursor,
  fieldnotesFile,
  fieldnotesPlatform,
  fieldnotesNotes,
  fileActivity,
  fieldnotesExternalLinks,
  fieldnotesWebsite,
  fieldnotesLastParagraph,
  fieldnotesScreenshots,
  paperClock,
  prepareSoftwareShowcase,
  withdrawFieldnotesCurrent,
} from '../../../kernel/fake/software-showcase';
import { interruptNextPage } from '../../../kernel/fake/software-alternatives';
import { SoftwareDemoContext } from '../../../features/catalogue/software-overview/demo-presentation';
import { currentSoftwareRelease } from '../../../features/catalogue/software-releases/model';
import { fieldnotesPresentation } from './software-presentation-fixture';
import { anonymousReadMode } from '../../../reader/lifetime/contract';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { PageStory, pageReady, type PageStoryContext } from '../../page';

function SoftwareShowcase({
  rich = true,
  member: fixedMember,
  artworkRetry = false,
  current = 'available',
  view = 'overview',
  release = false,
  fileChoices = false,
  revisitBirch,
  pagedFiles = false,
  uncountedDestinations = false,
  paperClockTerms,
  onReady,
  pagedHistory = false,
  winterHistory = false,
  pairMode = false,
  longAbout = false,
  presentation = false,
}: {
  rich?: boolean;
  member?: boolean;
  artworkRetry?: boolean;
  current?: 'available' | 'withheld' | 'unavailable';
  view?: 'overview' | 'gallery' | 'credits' | 'releases';
  release?: boolean | 'preview';
  fileChoices?: boolean;
  revisitBirch?: 'digest' | 'withdrawn';
  pagedFiles?: boolean;
  uncountedDestinations?: boolean;
  paperClockTerms?: 'allowed' | 'denied';
  onReady?: (visit: PageStoryContext) => void;
  pagedHistory?: boolean;
  winterHistory?: boolean;
  pairMode?: boolean;
  longAbout?: boolean;
  presentation?: boolean;
}) {
  const locale = getLocale();
  const selected = useStoryMember();
  const member = fixedMember ?? (rich && selected);
  const item = release === 'preview' ? fieldnotesPreview : release ? fieldnotesCurrent : rich ? fieldnotes : paperClock;
  const label = item === fieldnotes && locale === 'ja' ? '野帳ノート' : item.label;
  const prepare = useCallback(
    () =>
      prepareSoftwareShowcase({
        artworkRetry,
        fileChoices,
        revisitBirch,
        pagedFiles,
        uncountedDestinations,
        paperClockTerms,
        longAbout,
        pagedHistory,
        winterHistory,
        pairMode,
        revisit: release === 'preview',
        current,
        ...(member ? { suitability: 'show' } : {}),
      }),
    [
      artworkRetry,
      fileChoices,
      revisitBirch,
      pagedFiles,
      uncountedDestinations,
      paperClockTerms,
      longAbout,
      pagedHistory,
      winterHistory,
      pairMode,
      release,
      current,
      member,
    ],
  );
  const target = { id: item.id, label };
  return (
    <SoftwareDemoContext.Provider value={presentation && locale === 'en' ? fieldnotesPresentation : null}>
      <PageStory
        previewNewTabs
        {...(onReady && { onReady })}
        path={view === 'overview' ? subjectHref(target, locale).href : subjectViewHref(target, locale, view)}
        visitor={member ? 'Signed In' : 'Signed Out'}
        accountId={member ? accounts.accounts[0]!.id : undefined}
        credentialMode={member ? 'session' : anonymousReadMode}
        audienceFixture={rich && current === 'available' && !artworkRetry ? 'software' : undefined}
        prepareFixture={prepare}
      />
    </SoftwareDemoContext.Provider>
  );
}

const meta = {
  title: 'Subjects/Software/Software Application',
  id: 'pages-catalogue-software',
  component: SoftwareShowcase,
  parameters: {
    layout: 'fullscreen',
    admitted: [],
    docs: {
      description: {
        component:
          'Ordinary Subject routes with the released Gallery and Software Release views. Fieldnotes and its data and images are fictional Storybook fixtures.',
      },
    },
  },
} satisfies Meta<typeof SoftwareShowcase>;
export default meta;

type Story = StoryObj<typeof meta>;
const english = { locale: 'en' };
const scope = ({ canvasElement }: { canvasElement: HTMLElement }) => within(canvasElement);
const slot = ({ canvasElement }: { canvasElement: HTMLElement }, name: string) =>
  canvasElement.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;
const softwareGallery = (context: { canvasElement: HTMLElement }) =>
  waitFor(() => {
    const stage = slot(context, 'software-gallery');
    expect(stage).toBeInTheDocument();
    return stage;
  });
const subjectViews = async (context: { canvasElement: HTMLElement }) =>
  within(await scope(context).findByRole('navigation', { name: m.subject_views() }));

const directoryLink = (context: { canvasElement: HTMLElement }, view: 'releases' | 'details') =>
  slot(context, 'view-tabs').querySelector<HTMLAnchorElement>(`a[data-view="${view}"]`)!;

export const Rich: Story = {
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { level: 1, name: getLocale() === 'ja' ? '野帳ノート' : fieldnotes.label });
    const gallery = () => slot(context, 'software-gallery');
    const first = fieldnotesScreenshots[0]!;
    const image = await waitFor(() => within(gallery()).getByRole('img', { name: new RegExp(first.caption) }));
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', coverSrc(first.id, 'webp', 960));
    await expect(
      within(gallery()).getByRole('group', { name: m.subject_gallery_choose() }).querySelectorAll('button'),
    ).toHaveLength(4);
    await expect(canvas.getByRole('link', { name: m.software_project_website() })).toHaveAttribute(
      'href',
      fieldnotesWebsite,
    );
    await expect(slot(context, 'software-install-actions')).not.toBeInTheDocument();
    const facts = within(slot(context, 'software-application-facts'));
    const release = facts.getByRole('link', { name: fieldnotesCurrent.label });
    await expect(release).not.toHaveAttribute('target');
    const destination = new URL(release.getAttribute('href')!, 'https://rezics.invalid');
    await expect(destination.pathname).toBe(subjectHref(fieldnotesCurrent, getLocale()).href);
    const origin = subjectHref(
      { ...fieldnotes, label: getLocale() === 'ja' ? '野帳ノート' : fieldnotes.label },
      getLocale(),
    ).href;
    await expect(destination.searchParams.get('via')).toBe(origin + '#subject-heading');
    const links = within(slot(context, 'software-fact-group'));
    for (const href of fieldnotesExternalLinks.slice(1)) {
      await expect(links.getByRole('link', { name: href })).toHaveAttribute('href', href);
    }
    await expect(links.getAllByRole('link')).toHaveLength(4);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
  },
};

export const CompareReleaseFiles: Story = {
  args: { view: 'releases', pairMode: true, member: false, fileChoices: true },
};

export const BuildChoices: Story = {
  args: { release: true, member: false, fileChoices: true },
};

export const FileDescriptions: Story = {
  args: { release: true, member: true, fileChoices: true, pagedFiles: true },
};

let fileVisit: PageStoryContext;
export const ReleasePairReturn: Story = {
  args: { ...CompareReleaseFiles.args, pagedFiles: true },
  tags: ['interaction'],
  render: (args) => (
    <SoftwareShowcase
      {...args}
      onReady={(visit) => {
        fileVisit = visit;
      }}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const ready = () =>
      waitFor(() => {
        expect(fileVisit.router.state.status).toBe('idle');
        expect(fileVisit.queryClient.isFetching()).toBe(0);
      });
    await ready();
    await userEvent.click(await canvas.findByRole('button', { name: m.software_pair_start() }));
    for (const version of [/2\.4\.1/, /2\.5\.0-preview/]) {
      await userEvent.click(canvas.getByRole('checkbox', { name: version }));
    }
    expect(fileActivity.lists).toBe(0);
    const compare = canvas.getByRole('button', { name: (name) => name.includes(m.software_files_compare()) });
    compare.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: /Linux x64 .*2\.34/ }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(await canvas.findByRole('button', { name: /Linux x64 .*2\.36/ }));
    expect(fileActivity.lists).toBe(3);
    expect(fileActivity.reads).toEqual([]);
    const files = () => within(slot(context, 'software-release-pair')).getAllByRole('link', { name: /setup.zip/ });
    const inspect = async (withdraw: boolean) => {
      const preview = files()[1]!;
      expect(preview.getAttribute('href')).toContain(previewLinux.id);
      preview.focus();
      await userEvent.keyboard('{Enter}');
      await canvas.findByRole('link', { name: m.recording_reader_return() });
      await ready();
      if (withdraw) fileActivity.withdrawn = true;
      fileVisit.router.history.back();
    };
    await inspect(false);
    await waitFor(() => expect(files()[1]).toHaveFocus());
    expect(fileActivity.lists).toBe(5);
    await inspect(true);
    await canvas.findByText(m.software_file_missing());
    await waitFor(() => expect(files()).toHaveLength(1));
    expect(fileActivity.lists).toBe(7);
    expect(canvas.queryByText(/Linux x64 .*2\.36/)).toBeNull();
    expect(canvas.getByText(/Linux x64 .*2\.34/, { selector: 'bdi' })).toBeVisible();
    expect(canvas.getByText(m.software_file_missing())).toHaveFocus();
    expect(canvas.getByRole('button', { name: /Apple silicon .*14/ })).toBeVisible();
    expect(canvas.getByRole('status', { name: m.library_window_number({ page: 2 }) })).toBeVisible();
    expect(canvas.getByRole('button', { name: visitedPageName('previous') })).toBeVisible();
  },
};

const FileEditVisit: Story = {
  ...FileDescriptions,
  render: (args) => (
    <SoftwareShowcase
      {...args}
      onReady={(visit) => {
        fileVisit = visit;
      }}
    />
  ),
};

async function openFileDescriptions(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const files = within(
    await waitFor(() => {
      expect(fileVisit.router.state.status).toBe('idle');
      expect(fileVisit.queryClient.isFetching()).toBe(0);
      const section = slot(context, 'software-release-files');
      expect(section).toBeInTheDocument();
      return section;
    }),
  );
  const compare = await files.findByRole('button', { name: m.software_files_compare() });
  compare.focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(await files.findByRole('button', { name: visitedPageName('next') }));

  return files;
}

export const FileDescriptionLanguage: Story = {
  ...FileEditVisit,
  tags: ['interaction'],
  play: async (context) => {
    const files = await openFileDescriptions(context);
    const canvas = scope(context);
    const label = m.book_reader_language_unknown() + ' (und)';
    const edit = await files.findByRole('link', { name: /Linux x64/ });
    expect(edit).toHaveTextContent(label);
    await userEvent.click(edit);
    const language = await canvas.findByRole('combobox', { name: m.catalogue_create_language() });
    await expectSelectValue(language, 'und');
    expect(language).toHaveTextContent(label);
    expect(language).toHaveAccessibleDescription(m.software_file_description_und({ language: label }));
    expect(fileVisit.router.state.location.pathname).toContain(fieldnotesFile.id);
    const change = () => canvas.getAllByRole('combobox', { name: m.catalogue_terms_action() })[0]!;
    const summary = () => canvas.getByRole('textbox', { name: m.catalogue_create_description() });
    await chooseSelectValue(change(), 'set');
    expect(summary()).toHaveAttribute('lang', 'und');
    expect(summary()).toHaveValue('Linux x64 · glibc 2.34+');
    await userEvent.clear(summary());
    await userEvent.type(summary(), 'Linux x64 · glibc 2.35+');
    await chooseSelectValue(language, 'en');
    await expectSelectValue(language, 'en');
    await chooseSelectValue(change(), 'set');
    expect(summary()).toHaveAttribute('lang', 'en');
    expect(summary()).toHaveValue('');
    await userEvent.type(summary(), '64-bit Linux · glibc 2.35 or newer');
    const original = canvas.getByRole('button', {
      name: (name) => name.includes(label) && name.includes(m.catalogue_create_description()),
    });
    original.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(summary()).toHaveFocus());
    await expectSelectValue(language, 'und');
    expect(summary()).toHaveValue('Linux x64 · glibc 2.35+');
  },
};

export const FileRefresh: Story = {
  ...FileEditVisit,
  play: async (context) => {
    const files = await openFileDescriptions(context);
    const mac = await files.findByRole('link', { name: /Apple silicon/ });
    const linux = files.getByRole('link', { name: /Linux x64/ });
    const linuxHref = linux.getAttribute('href');
    expect(linuxHref).toContain(fieldnotesFile.id);
    expect(linuxHref).toMatch(/#language-und$/);
    expect(mac).toHaveAttribute('target', '_blank');
    expect(mac.getAttribute('href')).not.toContain(fieldnotesFile.id);
    expect(mac.getAttribute('href')).toMatch(/#language-en$/);
    expect(
      files.getByRole('link', { name: new RegExp(m.software_file_description_add()) }).getAttribute('href'),
    ).not.toContain('#');

    // Keep the comparison tab open in the preview, as the browser does for a new-tab link.
    mac.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await userEvent.click(mac);
    await files.findByText(m.software_file_description_return());
    expect(fileActivity.lists).toBe(2);
    fileActivity.failNext = true;
    await userEvent.click(files.getByRole('button', { name: m.software_files_refresh() }));
    await files.findByText(m.subject_relation_unavailable());
    expect(files.queryByRole('link', { name: /Apple silicon/ })).toBeNull();
    await userEvent.click(files.getByRole('button', { name: m.release_fidelity_reload() }));
    const opened = await files.findByText(m.software_file_opened());
    expect(opened.closest('li')).toContainElement(files.getByRole('link', { name: /Apple silicon/ }));
    expect(files.getByRole('status', { name: m.library_window_number({ page: 2 }) })).toBeVisible();

    fileActivity.withdrawn = true;
    await userEvent.click(files.getByRole('button', { name: m.software_files_refresh() }));
    await files.findByText(m.software_file_missing());
    expect(files.queryByText(m.software_file_opened())).toBeNull();
    expect(files.queryByRole('link', { name: /Apple silicon/ })).toBeNull();
    expect(files.getByRole('link', { name: /Linux x64/ })).toHaveAttribute('href', linuxHref!);
    expect(fileActivity.reads).toEqual([]);
  },
};

export const WithdrawnBuild: Story = {
  ...BuildChoices,
  play: async (context) => {
    await pageReady(context);
    const files = within(
      await waitFor(() => {
        const section = slot(context, 'software-release-files');
        expect(section).toBeInTheDocument();
        return section;
      }),
    );
    const compare = files.getByRole('button', { name: m.software_files_compare() });
    expect(fileActivity.lists).toBe(0);
    compare.focus();
    await userEvent.keyboard('{Enter}');
    const linux = await files.findByText('Linux x64 · glibc 2.34+');
    expect(linux).toHaveAttribute('lang', 'und');
    expect(fileActivity.lists).toBe(1);
    expect(fileActivity.reads).toEqual([]);
    fileActivity.withdrawn = true;
    const buttons = files.getAllByRole('button', { name: new RegExp(m.catalogue_file_technical()) });
    await userEvent.click(buttons[1]!);
    await files.findByText(m.software_file_unavailable());
    expect(files.queryByText(/Apple silicon/)).toBeNull();
    expect(files.getAllByRole('link', { name: /Fieldnotes-2.4.0-desktop/ })).toHaveLength(1);
    await userEvent.click(buttons[0]!);
    await files.findByText('application/zip');
    expect(fileActivity.reads).toHaveLength(2);
    expect(fileActivity.reads[1]).toBe(fieldnotesFile.id);
  },
};

export const KeepAnotherRelease: Story = {
  args: { release: 'preview', member: false, fileChoices: true, pairMode: true },
  parameters: {
    docs: {
      description: {
        story:
          'In Build Choices, keep Winter Notes 2.4.0 and choose its desktop file. Open this preview in the same tab. Keep the preview with the same name, open the shortlist and retry the unavailable stable release. Review its new title and revision before confirming the file again.',
      },
    },
  },
};

export const AlternativeSearchRetry: Story = {
  args: { release: true, member: false, fileChoices: true },
  beforeEach: () => {
    interruptNextPage(true);
    return () => interruptNextPage(false);
  },
  parameters: {
    docs: {
      description: {
        story:
          'Find alternatives for offline notes on Linux with an MIT license. Retry the interrupted second page, compare Birch and inspect its license. Keep Sky Ledger, Birch and Tern. Edit the shortlist requirements to include arm64. Inspect both Birch files on the second page, choose the arm64 ZIP and change CPU to x64. Review the previous file after reopening the shortlist. Confirm it explicitly or replace it with the same-name x64 ZIP. Check that an unsourced license cannot be confirmed.',
      },
    },
  },
};

export const RevisedFileEvidence: Story = {
  args: { ...BuildChoices.args, revisitBirch: 'digest' },
  parameters: {
    docs: {
      description: {
        story:
          'Find alternatives for offline notes. Keep Birch on page two. On its second file page choose the arm64 ZIP, then use Change file to review x64. Compare the two citations for size. The arm64 record no longer discloses a digest on its next reading.',
      },
    },
  },
};

export const WithdrawnChoice: Story = {
  args: { ...BuildChoices.args, revisitBirch: 'withdrawn' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose the Birch arm64 ZIP, then inspect x64. The previous file is unavailable on return. Keep the shortlist position until the reader clears it.',
      },
    },
  },
};

export const CurrentRelease: Story = {
  args: { release: true },
  play: async (context) => {
    await pageReady(context);
    await scope(context).findByRole('heading', { level: 1, name: fieldnotesCurrent.label });
    const facts = within(slot(context, 'software-release-facts'));
    const app = facts.getByRole('link', { name: fieldnotes.label });
    await expect(app).not.toHaveAttribute('target');
    const destination = new URL(app.getAttribute('href')!, 'https://rezics.invalid');
    await expect(destination.pathname).toBe(subjectHref(fieldnotes, getLocale()).href);
    await expect(destination.searchParams.get('via')).toBe(
      subjectHref(fieldnotesCurrent, getLocale()).href + '#subject-heading',
    );
    await expect(facts.getByText(fieldnotesCurrent.version)).toBeVisible();
  },
};

export const UncountedDestinations: Story = {
  args: { release: true, member: false, fileChoices: true, uncountedDestinations: true },
  play: async (context) => {
    await pageReady(context);
    await scope(context).findByRole('heading', { level: 1, name: fieldnotesCurrent.label });
    const facts = within(slot(context, 'software-release-facts'));
    for (const [property, target] of [
      ['rezics:releaseNotes', fieldnotesNotes],
      ['rezics:distributedOn', fieldnotesPlatform],
    ] as const) {
      await expect(facts.queryByText(target.label)).toBeNull();
      const label = pickText(bundledRelease.properties[property]!.labels, getLocale()).text;
      const expand = await facts.findByRole('button', { name: m.subject_relation_see_all({ label }) });
      await userEvent.click(expand);
      const list = within(context.canvasElement.ownerDocument.getElementById(expand.getAttribute('aria-controls')!)!);
      await expect(await list.findByText(m.subject_relation_empty_page())).toBeVisible();
      await userEvent.click(list.getByRole('button', { name: visitedPageName('next') }));
      await expect((await list.findAllByRole('link', { name: target.label }))[0]).toBeVisible();
    }
    await expect(facts.getByText('FN-240-preview')).toBeVisible();
    await expect(facts.getByRole('button', { name: m.software_files_compare() })).toBeVisible();
  },
};

const pagedHistory = { view: 'releases', pagedHistory: true, member: false } as const;

export const ExtendedHistory: Story = { args: pagedHistory };

export const WinterNotesHistory: Story = {
  args: { view: 'releases', member: false, winterHistory: true },
  tags: ['interaction'],
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const history = within(await canvas.findByRole('region', { name: m.subject_releases() }));
    const rows = await history.findAllByRole('link', { name: (name) => name.includes(fieldnotesCurrent.label) });
    await expect(rows).toHaveLength(2);
    const current = pickText(bundledRelease.properties[currentSoftwareRelease]!.labels, getLocale());
    await expect(history.queryByText(current.text)).toBeNull();
    for (const [index, release] of [fieldnotesCurrent, fieldnotesPreview].entries()) {
      const row = rows[index]!;
      await expect(within(row).getByText(release.version)).toBeVisible();
      await expect(row.querySelector(`time[datetime="${release.date}"]`)).toBeVisible();
      const destination = new URL(row.getAttribute('href')!, document.baseURI);
      await expect(destination.pathname).toBe(subjectHref(release, getLocale()).href);
    }
    const preview = () => canvas.getByRole('link', { name: (name) => name.includes(fieldnotesPreview.version) });
    preview().focus();
    await userEvent.keyboard('{Enter}');
    const back = await canvas.findByRole('link', { name: m.software_history_return() });
    await expect(within(slot(context, 'software-release-facts')).getByText(fieldnotesPreview.version)).toBeVisible();
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(preview()).toHaveFocus());
  },
};

async function openSecondPageRelease(context: { canvasElement: HTMLElement }) {
  const canvas = scope(context);
  await userEvent.click(await canvas.findByRole('link', { name: /Page 2/ }));
  const current = await canvas.findByRole('link', { name: /Stable release with/ });
  const destination = new URL(current.getAttribute('href')!, document.baseURI);
  await expect(destination.pathname).toBe(subjectHref(fieldnotesCurrent, getLocale()).href);
  const origin = new URL(destination.searchParams.get('via')!, document.baseURI);
  await expect(origin.searchParams.get('cursor')).toBe(fieldnotesCursor);
  current.focus();
  await userEvent.keyboard('{Enter}');
  await canvas.findByRole('link', { name: m.software_history_return() });
  return canvas;
}

export const WithdrawnHistoryRow: Story = {
  args: pagedHistory,
  tags: ['interaction'],
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = await openSecondPageRelease(context);
    withdrawFieldnotesCurrent();
    canvas.getByRole('link', { name: m.software_history_return() }).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(m.software_history_changed());
    await waitFor(() => expect(slot(context, 'software-release-history')).toHaveFocus());
    await expect(canvas.getByRole('link', { name: /2.5.0-preview.1/ })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: /Stable release with/ })).toBeNull();
  },
};

export const ReleaseFileReturn: Story = {
  args: pagedHistory,
  tags: ['interaction'],
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = await openSecondPageRelease(context);
    await userEvent.click(canvas.getByRole('link', { name: fieldnotesFile.label }));
    await canvas.findByRole('heading', { level: 1, name: fieldnotesFile.label });
    await expect(await canvas.findByText('application/zip')).toBeVisible();
    canvas.getByRole('link', { name: m.recording_reader_return() }).focus();
    await userEvent.keyboard('{Enter}');
    const heading = await canvas.findByRole('heading', { level: 1, name: fieldnotesCurrent.label });
    await waitFor(() => expect(heading).toHaveFocus());
    await expect(within(slot(context, 'software-release-facts')).getByText(fieldnotesCurrent.version)).toBeVisible();
    canvas.getByRole('link', { name: m.software_history_return() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('link', { name: /Stable release with/ })).toHaveFocus());
  },
};

export const UnavailableCurrentRelease: Story = {
  args: { current: 'unavailable', member: false },
};

export const Credits: Story = {
  args: { view: 'credits' },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await expect(await canvas.findByRole('link', { name: 'Rin Park' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Alex Liu' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Documentation' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Lin Wu' })).toBeNull();
  },
};
export const ReleaseCredits: Story = {
  args: { view: 'credits', release: true },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await expect(await canvas.findByRole('link', { name: 'Lin Wu' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Rin Park' })).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: (name) => name.startsWith(m.rw_collections_page_order()) }),
    ).toBeNull();
  },
};

export const GalleryAndAbout: Story = {
  args: { longAbout: true },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const media = within(await softwareGallery(context));
    await expect(await media.findByRole('img')).toBeVisible();
    await userEvent.click(media.getByRole('button', { name: m.subject_gallery_next() }));
    const second = fieldnotesScreenshots[1]!;
    const selector = media.getByRole('button', { name: '2. ' + second.caption });
    await expect(selector).toHaveAttribute('aria-pressed', 'true');
    const inspect = await media.findByRole('button', { name: m.document_image_inspect() });
    const sources = within(await scope(context).findByRole('region', { name: m.subject_sources() }));
    await expect(await sources.findByRole('link', { name: second.caption })).toBeVisible();
    await expect(sources.queryByRole('link', { name: fieldnotesScreenshots[0]!.caption })).toBeNull();
    await expect(media.queryByRole('link', { name: second.caption })).toBeNull();
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const page = within(context.canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: second.caption });
    await expect(dialog.querySelector('img')).toHaveAttribute('src', coverSrc(second.id, 'webp', 960));
    await expect(within(dialog).getByRole('link', { name: second.caption })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inspect).toHaveFocus());
    await userEvent.click(media.getByRole('button', { name: '3. ' + fieldnotesScreenshots[2]!.caption }));
    const archive = await media.findByRole('img', { name: /Notebook archive/ });
    await expect(archive).toBeVisible();
    await userEvent.click(archive);
    await expect(await page.findByRole('dialog', { name: fieldnotesScreenshots[2]!.caption })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(archive.closest('button')).toHaveFocus());

    const about = slot(context, 'summary-disclosure');
    const expand = about.querySelector('summary')!;
    expand.focus();
    expand.click();
    await expect(expand).toHaveFocus();
    await waitFor(() => expect(within(about).getByText(fieldnotesLastParagraph, { exact: false })).toBeVisible());
    expand.click();
    await waitFor(() => expect(about.querySelector('details')).not.toHaveAttribute('open'));
  },
};

export const Sparse: Story = {
  args: { rich: false, member: false },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { level: 1, name: paperClock.label });
    await expect(canvas.queryByRole('link', { name: m.software_project_website() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: m.subject_gallery() })).not.toBeInTheDocument();
    await expect(slot(context, 'software-fact-group')).not.toBeInTheDocument();
    await expect(slot(context, 'view-tabs').querySelector('[data-view="credits"]')).toBeNull();
    const gallery = (await subjectViews(context)).getByRole('link', { name: m.subject_gallery() });
    await expect(gallery).toHaveAttribute('href', subjectViewHref(paperClock, getLocale(), 'gallery'));
  },
};

export const FirstSummary: Story = {
  args: { rich: false, member: true, paperClockTerms: 'allowed' },
  parameters: {
    docs: {
      description: {
        story:
          'Add the first summary to Paper Clock and return to the same entry. Choose denied for paperClockTerms to inspect a read-only visit.',
      },
    },
  },
};

export const EmptyGalleryReturn: Story = {
  name: 'Empty gallery and return',
  tags: ['interaction'],
  args: { rich: false, member: false },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const gallery = (await subjectViews(context)).getByRole('link', { name: m.subject_gallery() });
    await userEvent.click(gallery);
    await expect(await canvas.findByText(m.subject_gallery_empty())).toBeVisible();
    await userEvent.click(within(slot(context, 'subject-header')).getByRole('link', { name: paperClock.label }));
    await canvas.findByRole('heading', { level: 1, name: paperClock.label });
  },
};

export const SignedOutShortDescription: Story = {
  globals: { locale: 'ja', visitor: 'guest' },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { level: 1, name: '野帳ノート' });
    const lead = within(slot(context, 'subject-header'));
    await expect(
      canvas.getByText('野外での観察記録をまとめるデスクトップ用ノートです。日付、場所、写真を記録できます。'),
    ).toBeVisible();
    await expect(lead.getByRole('link', { name: m.software_project_website() })).toHaveAttribute(
      'href',
      fieldnotesWebsite,
    );
    await expect(lead.queryByRole('link', { name: m.footprint_usage() })).not.toBeInTheDocument();
    await expect(slot(context, 'software-install-actions')).not.toBeInTheDocument();
    const media = within(slot(context, 'software-gallery'));
    await expect(media.getByText(m.subject_artwork_withheld())).toBeVisible();
    await expect(media.queryByRole('img')).not.toBeInTheDocument();
  },
};

export const ArtworkRetry: Story = {
  args: { member: false, artworkRetry: true },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const media = within(await softwareGallery(context));
    await userEvent.click(media.getByRole('button', { name: m.subject_artwork_reveal() }));
    const retry = await media.findByRole('button', { name: m.document_image_retry() });
    await expect(media.getByText(m.content_edition_image_unavailable())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.software_project_website() })).toBeVisible();
    await userEvent.click(retry);
    await expect(await media.findByRole('button', { name: m.document_image_inspect() })).toBeVisible();
  },
};

export const ReleaseHistory: Story = {
  name: 'Release history and return',
  tags: ['interaction'],
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const history = (await subjectViews(context)).getByRole('link', { name: m.subject_releases() });
    await expect(history).toHaveAttribute('href', subjectViewHref(fieldnotes, getLocale(), 'releases'));
    await userEvent.click(history);
    await waitFor(() => expect(directoryLink(context, 'releases')).toHaveAttribute('aria-current', 'page'));
    const current = await canvas.findByRole('link', { name: /Fieldnotes Winter Notes/ });
    const destination = new URL(current.getAttribute('href')!, document.baseURI);
    await expect(destination.pathname).toBe(subjectHref(fieldnotesCurrent, getLocale()).href);
    await expect(destination.searchParams.get('via')).toBe(
      `${subjectViewHref(fieldnotes, getLocale(), 'releases')}?node=software-releases#software-releases`,
    );
    await expect(canvas.getByRole('link', { name: /Fieldnotes Ridge Walk/ })).toBeVisible();
    await userEvent.click(current);
    await expect(await canvas.findByRole('heading', { name: fieldnotesCurrent.label, level: 1 })).toBeVisible();
    const facts = within(slot(context, 'software-release-facts'));
    await expect(facts.getByText(fieldnotesCurrent.version)).toBeVisible();
    await expect(slot(context, 'software-release-facts').querySelector('time')).toHaveAttribute(
      'datetime',
      fieldnotesCurrent.date,
    );
    const credits = (await subjectViews(context)).getByRole('link', { name: m.subject_credits() });
    const creditUrl = new URL(credits.getAttribute('href')!, document.baseURI);
    await expect(creditUrl.pathname).toBe(subjectViewHref(fieldnotesCurrent, getLocale(), 'credits'));
    await expect(creditUrl.searchParams.get('via')).toBe(destination.searchParams.get('via'));
    await userEvent.click(facts.getByRole('link', { name: fieldnotes.label }));
    await expect(await canvas.findByRole('heading', { name: fieldnotes.label, level: 1 })).toBeVisible();
  },
};

export const WithheldCurrentRelease: Story = {
  name: 'Release history with a withheld release',
  tags: ['interaction'],
  args: { current: 'withheld', member: false },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { name: fieldnotes.label, level: 1 });
    await expect(canvas.queryByRole('link', { name: /Fieldnotes Winter Notes/ })).not.toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: m.software_project_website() })).toBeVisible();
    await userEvent.click((await subjectViews(context)).getByRole('link', { name: m.subject_releases() }));
    await expect(await canvas.findByRole('link', { name: /Fieldnotes Ridge Walk/ })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: /Fieldnotes Winter Notes/ })).not.toBeInTheDocument();
  },
};

export const OverviewVideo: Story = {
  tags: ['!dev', 'interaction'],
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const stage = await softwareGallery(context);
    const media = within(stage);
    await userEvent.click(media.getByRole('button', { name: 'Fieldnotes desktop walkthrough' }));
    await userEvent.click(await media.findByRole('button', { name: m.video_player_check({ host: 'YouTube' }) }));
    await expect(await media.findByRole('link', { name: m.subject_gallery_watch_youtube() })).toBeVisible();
    await expect(stage.querySelector('iframe')).toBeNull();
  },
};

export const GalleryVideoSelection: Story = {
  args: { view: 'gallery', member: false },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const region = await scope(context).findByRole('region', { name: m.subject_gallery() });
    const gallery = within(region);
    await chooseSelectOptionByName(
      gallery.getByLabelText(m.subject_gallery_choose()),
      'Fieldnotes desktop walkthrough',
    );
    await expect(gallery.getByText('Fieldnotes story fixture')).toBeVisible();
    await userEvent.click(await gallery.findByRole('button', { name: m.video_player_show() }));
    await userEvent.click(await gallery.findByRole('button', { name: m.video_player_check({ host: 'YouTube' }) }));
    await expect(await gallery.findByRole('link', { name: m.subject_gallery_watch_youtube() })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=FNPreview24',
    );
  },
};

export const CanonicalDetailsTab: Story = {
  name: 'Details and return',
  tags: ['interaction'],
  args: { member: false },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const views = await subjectViews(context);
    const overviewHref = subjectHref(fieldnotes, getLocale()).href;
    const details = views.getByRole('link', { name: m.subject_details() });
    await expect(views.queryByRole('tablist')).toBeNull();
    await expect(views.getByRole('link', { name: m.subject_credits() })).toBeVisible();
    await expect(views.getByRole('link', { name: m.subject_gallery() })).toBeVisible();
    await expect(details).toHaveAttribute('href', subjectViewHref(fieldnotes, getLocale(), 'details'));
    details.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(directoryLink(context, 'details')).toHaveAttribute('aria-current', 'page'));
    await expect(await canvas.findByRole('heading', { name: m.subject_details(), level: 1 })).toBeVisible();
    await expect(canvas.getByText('MPL-2.0')).toBeVisible();
    const back = within(slot(context, 'subject-header')).getByRole('link', { name: fieldnotes.label });
    await expect(back).toHaveAttribute('href', overviewHref);
    await userEvent.click(back);
    await canvas.findByRole('heading', { level: 1, name: fieldnotes.label });
    await expect((await subjectViews(context)).getByRole('link', { name: m.subject_details() })).toBeVisible();
  },
};

export const DemoInstallation: Story = {
  args: { presentation: true },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const manual = await canvas.findByRole('button', { name: 'Manual install' });
    await userEvent.click(manual);
    const page = within(context.canvasElement.ownerDocument.body);
    await expect(await page.findByText(fieldnotesPresentation.installation.manual)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download the sample' })).toHaveAttribute(
      'download',
      fieldnotesPresentation.installation.filename,
    );
    await userEvent.keyboard('{Escape}');
    await expect(manual).toHaveFocus();
  },
};
