import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { revealSubjectView } from '../open-view';
import { useCallback } from 'react';
import {
  fieldnotes,
  fieldnotesCurrent,
  fieldnotesExternalLinks,
  fieldnotesWebsite,
  fieldnotesLastParagraph,
  fieldnotesScreenshots,
  paperClock,
  prepareSoftwareShowcase,
} from '../../../kernel/fake/software-showcase';
import { SoftwareDemoContext } from '../../../features/catalogue/software-overview/demo-presentation';
import { fieldnotesPresentation } from './software-presentation-fixture';
import { anonymousReadMode } from '../../../kernel/credential';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { PageStory, pageReady } from '../../page';

function SoftwareShowcase({
  rich = true,
  member = rich,
  artworkRetry = false,
  current = 'available',
  view = 'overview',
  release = false,
  longAbout = false,
  presentation = rich && member,
}: {
  rich?: boolean;
  member?: boolean;
  artworkRetry?: boolean;
  current?: 'available' | 'withheld' | 'unavailable';
  view?: 'overview' | 'gallery' | 'credits';
  release?: boolean;
  longAbout?: boolean;
  presentation?: boolean;
}) {
  const locale = getLocale();
  const item = release ? fieldnotesCurrent : rich ? fieldnotes : paperClock;
  const label = item === fieldnotes && locale === 'ja' ? '野帳ノート' : item.label;
  const prepare = useCallback(
    () => prepareSoftwareShowcase({ artworkRetry, longAbout, current, ...(member ? { suitability: 'show' } : {}) }),
    [artworkRetry, longAbout, current, member],
  );
  const target = { id: item.id, label };
  return (
    <SoftwareDemoContext.Provider value={presentation && locale === 'en' ? fieldnotesPresentation : null}>
      <PageStory
        previewNewTabs
        path={view === 'overview' ? subjectHref(target, locale).href : subjectViewHref(target, locale, view)}
        visitor={member ? 'Signed In' : 'Signed Out'}
        accountId={member ? accounts.accounts[0]!.id : undefined}
        credentialMode={member ? 'session' : anonymousReadMode}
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
const subjectTabs = async (context: { canvasElement: HTMLElement }) =>
  within(await scope(context).findByRole('navigation', { name: m.subject_views() }));

const secondaryLink = (context: { canvasElement: HTMLElement }, view: 'gallery' | 'releases' | 'details') =>
  slot(context, 'view-tabs').querySelector<HTMLAnchorElement>(`a[data-view="${view}"]`)!;

export const Rich: Story = {
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { level: 1, name: fieldnotes.label });
    // Reader admission can replace the pending gallery. Resolve the image inside the live region.
    const gallery = () => canvas.getByRole('region', { name: m.subject_gallery() });
    const first = fieldnotesScreenshots[0]!;
    const image = await waitFor(() => within(gallery()).getByRole('img', { name: new RegExp(first.caption) }));
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', `/media/${first.id}/webp-960`);
    const media = gallery();
    const about = canvas.getByRole('region', { name: fieldnotesPresentation.subtitle });
    const releases = canvas.getByRole('region', { name: fieldnotesPresentation.release.title });
    const linkRegion = canvas.getByRole('region', { name: m.agent_links() });
    for (const [before, after] of [
      [media, about],
      [about, releases],
      [releases, linkRegion],
    ] as const) {
      await expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    await expect(
      within(media).getByRole('group', { name: m.subject_gallery_choose() }).querySelectorAll('button'),
    ).toHaveLength(3);
    await expect(canvas.getByRole('link', { name: 'Install' })).toHaveAttribute(
      'href',
      fieldnotesPresentation.installation.href,
    );
    await expect(canvas.getByRole('button', { name: 'Manual install' })).toBeVisible();
    await expect(within(slot(context, 'software-metrics')).getAllByRole('button')).toHaveLength(6);
    await expect(within(releases).getByText(fieldnotesPresentation.release.notes[0])).toBeVisible();
    for (const { label, href } of fieldnotesPresentation.links)
      await expect(within(linkRegion).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
    await expect(within(linkRegion).getAllByRole('link')).toHaveLength(5);
    await expect(within(about).getByText(fieldnotesLastParagraph, { exact: false })).toBeVisible();
    await expect(about.querySelector('details')).toBeNull();
    const tabs = await subjectTabs(context);
    await expect(tabs.getByRole('link', { name: m.subject_overview() })).toHaveAttribute('aria-current', 'page');
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
  },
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
    await expect(canvas.queryByRole('combobox', { name: m.rw_collections_page_order() })).toBeNull();
  },
};

export const GalleryAndAbout: Story = {
  args: { longAbout: true },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const media = within(await canvas.findByRole('region', { name: m.subject_gallery() }));
    await expect(await media.findByRole('img')).toBeVisible();
    await userEvent.click(media.getByRole('button', { name: m.subject_gallery_next() }));
    const second = fieldnotesScreenshots[1]!;
    const selector = media.getByRole('button', { name: second.caption });
    await expect(selector).toHaveAttribute('aria-pressed', 'true');
    const inspect = await media.findByRole('button', { name: m.document_image_inspect() });
    const sources = within(await canvas.findByRole('region', { name: m.subject_sources() }));
    await expect(await sources.findByRole('link', { name: second.caption })).toBeVisible();
    await expect(sources.queryByRole('link', { name: fieldnotesScreenshots[0]!.caption })).toBeNull();
    await expect(media.queryByRole('link', { name: second.caption })).toBeNull();
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await within(context.canvasElement.ownerDocument.body).findByRole('dialog');
    await expect(dialog.querySelector('img')).toHaveAttribute('src', `/media/${second.id}/webp-960`);
    await expect(within(dialog).getByRole('link', { name: second.caption })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inspect).toHaveFocus());
    await userEvent.click(media.getByRole('button', { name: fieldnotesScreenshots[2]!.caption }));
    const archive = await media.findByRole('img', { name: /Notebook archive/ });
    await expect(archive).toBeVisible();
    await userEvent.click(archive);
    await expect(await within(context.canvasElement.ownerDocument.body).findByRole('dialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(archive.closest('button')).toHaveFocus());

    const about = canvas.getByRole('region', { name: fieldnotesPresentation.subtitle });
    const expand = within(about).getByText(m.subject_summary_expand()).closest('summary')!;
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
    await expect(canvas.queryByRole('link', { name: m.editor_open_link() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: m.subject_gallery() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: m.agent_links() })).not.toBeInTheDocument();
    await expect(slot(context, 'view-tabs').querySelector('[data-view="credits"]')).toBeNull();
    await userEvent.click(await revealSubjectView(secondaryLink(context, 'gallery')));
    await expect(await canvas.findByText(m.subject_gallery_empty())).toBeVisible();
  },
};

export const SignedOutShortDescription: Story = {
  args: { member: false },
  globals: { locale: 'ja' },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { level: 1, name: '野帳ノート' });
    const lead = within(slot(context, 'subject-header'));
    await expect(
      canvas.getByText('野外での観察記録をまとめるデスクトップ用ノートです。日付、場所、写真を記録できます。'),
    ).toBeVisible();
    await expect(lead.getByRole('link', { name: m.editor_open_link() })).toHaveAttribute('href', fieldnotesWebsite);
    await expect(lead.queryByRole('link', { name: m.footprint_usage() })).not.toBeInTheDocument();
    await expect(slot(context, 'software-install-actions')).not.toBeInTheDocument();
    const media = within(canvas.getByRole('region', { name: m.subject_gallery() }));
    await expect(media.getByText(m.subject_artwork_withheld())).toBeVisible();
    await expect(media.queryByRole('img')).not.toBeInTheDocument();
  },
};

export const ArtworkRetry: Story = {
  args: { member: false, artworkRetry: true },
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const media = within(await canvas.findByRole('region', { name: m.subject_gallery() }));
    await userEvent.click(media.getByRole('button', { name: m.subject_artwork_reveal() }));
    const retry = await media.findByRole('button', { name: m.document_image_retry() });
    await expect(media.getByText(m.content_edition_image_unavailable())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.editor_open_link() })).toBeVisible();
    await userEvent.click(retry);
    await expect(await media.findByRole('button', { name: m.document_image_inspect() })).toBeVisible();
  },
};

export const ReleaseHistory: Story = {
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await subjectTabs(context);
    const links = within(slot(context, 'overview-fact-links'));
    const history = links.getByRole('link', { name: m.subject_releases() });
    await expect(history).toHaveAttribute('href', subjectViewHref(fieldnotes, getLocale(), 'releases'));
    await userEvent.click(history);
    await waitFor(() => expect(secondaryLink(context, 'releases')).toHaveAttribute('aria-current', 'page'));
    const current = await canvas.findByRole('link', { name: fieldnotesCurrent.label });
    await expect(current).toHaveAttribute('href', subjectHref(fieldnotesCurrent, getLocale()).href);
    await expect(canvas.getByRole('link', { name: 'Fieldnotes Ridge Walk' })).toBeVisible();
    await userEvent.click(current);
    await expect(await canvas.findByRole('heading', { name: fieldnotesCurrent.label, level: 1 })).toBeVisible();
    const facts = within(slot(context, 'software-release-facts'));
    await expect(facts.getByText(fieldnotesCurrent.version)).toBeVisible();
    await expect(slot(context, 'software-release-facts').querySelector('time')).toHaveAttribute(
      'datetime',
      fieldnotesCurrent.date,
    );
    await userEvent.click(facts.getByRole('link', { name: fieldnotes.label }));
    await expect(await canvas.findByRole('heading', { name: fieldnotes.label, level: 1 })).toBeVisible();
  },
};

export const WithheldCurrentRelease: Story = {
  args: { current: 'withheld', member: false },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    await canvas.findByRole('heading', { name: fieldnotes.label, level: 1 });
    await expect(canvas.queryByRole('link', { name: fieldnotesCurrent.label })).not.toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: m.editor_open_link() })).toBeVisible();
    await userEvent.click(await revealSubjectView(secondaryLink(context, 'releases')));
    await expect(await canvas.findByRole('link', { name: 'Fieldnotes Ridge Walk' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: fieldnotesCurrent.label })).not.toBeInTheDocument();
  },
};

export const GalleryVideoConsent: Story = {
  args: { view: 'gallery', member: false },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const region = await scope(context).findByRole('region', { name: m.subject_gallery() });
    const gallery = within(region);
    await userEvent.selectOptions(
      gallery.getByLabelText(m.subject_gallery_choose()),
      gallery.getByRole('option', { name: 'Fieldnotes desktop walkthrough' }),
    );
    await expect(gallery.getByRole('button', { name: m.subject_gallery_load() })).toBeVisible();
    await expect(region.querySelector('iframe')).toBeNull();
  },
};

export const CanonicalDetailsTab: Story = {
  args: { member: false },
  globals: english,
  play: async (context) => {
    await pageReady(context);
    const canvas = scope(context);
    const tabs = await subjectTabs(context);
    const overview = tabs.getByRole('link', { name: m.subject_overview() });
    await expect(overview).toHaveAttribute('aria-current', 'page');
    const overviewHref = overview.getAttribute('href')!;
    const details = await revealSubjectView(secondaryLink(context, 'details'));
    await expect(details).toHaveAttribute('href', subjectViewHref(fieldnotes, getLocale(), 'details'));
    details.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(secondaryLink(context, 'details')).toHaveAttribute('aria-current', 'page'));
    await expect(await canvas.findByRole('link', { name: fieldnotesExternalLinks[1]! })).toBeVisible();
    const back = slot(context, 'subject-header').querySelector<HTMLAnchorElement>('#subject-heading a')!;
    await expect(back).toHaveAttribute('href', overviewHref);
    await userEvent.click(back);
    const returned = await subjectTabs(context);
    await expect(returned.getByRole('link', { name: m.subject_overview() })).toHaveAttribute('aria-current', 'page');
  },
};

export const DemoInstallation: Story = {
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
