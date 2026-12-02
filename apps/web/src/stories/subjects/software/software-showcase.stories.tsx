import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  fieldnotes,
  fieldnotesIllustration,
  fieldnotesLastParagraph,
  fieldnotesIdentity,
  fieldnotesWebsite,
  paperClock,
  prepareSoftwareArtworkRetry,
} from '../../../kernel/fake/software-showcase';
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
}: {
  rich?: boolean;
  member?: boolean;
  artworkRetry?: boolean;
}) {
  const locale = getLocale();
  const item = rich ? fieldnotes : paperClock;
  const label = rich && locale === 'ja' ? '野帳ノート' : item.label;
  return (
    <PageStory
      path={subjectHref({ id: item.id, label }, locale).href}
      visitor={member ? 'Signed In' : 'Signed Out'}
      accountId={member ? accounts.accounts[0]!.id : undefined}
      credentialMode={member ? 'session' : anonymousReadMode}
      {...(artworkRetry ? { prepareFixture: prepareSoftwareArtworkRetry } : {})}
    />
  );
}

const meta = {
  title: 'Subjects/Software/Software Application',
  id: 'pages-catalogue-software',
  component: SoftwareShowcase,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Ordinary Subject routes with the released generic template. The two applications and their media are synthetic Storybook examples.',
      },
    },
  },
} satisfies Meta<typeof SoftwareShowcase>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Rich: Story = {
  globals: { locale: 'en' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { level: 1, name: fieldnotes.label });
    const overview = context.canvasElement.querySelector('[data-slot="software-overview"]')!;
    const reading = within(overview as HTMLElement);
    const media = reading.getByRole('region', { name: m.thread_inspection_images_unit() });
    const about = reading.getByRole('region', { name: m.subject_about() });
    await expect(media.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.getByRole('link', { name: m.editor_open_link() })).toHaveAttribute('href', fieldnotesWebsite);
    await expect(canvas.getByRole('link', { name: m.footprint_usage() })).toHaveAttribute(
      'href',
      expect.stringContaining(`softwareId=${fieldnotes.id}`),
    );
    const links = within(reading.getByRole('region', { name: m.agent_links() }));
    await expect(links.getByRole('link', { name: fieldnotesIdentity })).toHaveAttribute('href', fieldnotesIdentity);
    const expand = within(about).getByText(m.subject_summary_expand()).closest('summary')!;
    await expect(expand).toHaveAttribute('data-slot', 'native-disclosure-summary');
    expand.focus();
    expand.click();
    await expect(expand).toHaveFocus();
    await waitFor(() => expect(within(about).getByText(fieldnotesLastParagraph, { exact: false })).toBeVisible());

    const image = within(media);
    const action =
      image.queryByRole('button', { name: m.subject_artwork_reveal() }) ??
      image.getByRole('button', { name: m.subject_artwork_view() });
    await userEvent.click(action);
    const inspect = await image.findByRole('button', { name: m.document_image_inspect() });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(context.canvasElement.ownerDocument.body).getByRole('dialog');
    await expect(dialog.querySelector('img')).toHaveAttribute('src', `/media/${fieldnotesIllustration}/webp-960`);
    await userEvent.keyboard('{Escape}');
    await expect(inspect).toHaveFocus();
  },
};

export const Sparse: Story = {
  args: { rich: false },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { level: 1, name: paperClock.label });
    await expect(canvas.queryByRole('link', { name: m.editor_open_link() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: m.footprint_usage() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: m.agent_links() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: m.subject_artwork_view() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: m.subject_artwork_reveal() })).not.toBeInTheDocument();
  },
};

export const SignedOutShortDescription: Story = {
  args: { member: false },
  globals: { locale: 'ja' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { level: 1, name: '野帳ノート' });
    const lead = within(context.canvasElement.querySelector('[data-slot="subject-header"]') as HTMLElement);
    await expect(
      lead.getByText('野外での観察記録をまとめるデスクトップ用ノートです。日付、場所、写真を記録できます。'),
    ).toBeVisible();
    await expect(lead.getByRole('link', { name: m.editor_open_link() })).toHaveAttribute('href', fieldnotesWebsite);
    await expect(lead.queryByRole('link', { name: m.footprint_usage() })).not.toBeInTheDocument();
    const media = within(canvas.getByRole('region', { name: m.thread_inspection_images_unit() }));
    await expect(media.getByText(m.subject_artwork_withheld())).toBeVisible();
    await expect(media.queryByRole('img')).not.toBeInTheDocument();
  },
};

export const ArtworkRetry: Story = {
  args: { member: false, artworkRetry: true },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const media = within(await canvas.findByRole('region', { name: m.thread_inspection_images_unit() }));
    await userEvent.click(media.getByRole('button', { name: m.subject_artwork_reveal() }));
    const retry = await media.findByRole('button', { name: m.document_image_retry() });
    await expect(media.getByText(m.content_edition_image_unavailable())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.editor_open_link() })).toBeVisible();
    await userEvent.click(retry);
    await expect(await media.findByRole('button', { name: m.document_image_inspect() })).toBeVisible();
  },
};

export const CanonicalDetailsTab: Story = {
  args: { member: false },
  globals: { locale: 'en' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const tabs = () => within(canvas.getByRole('navigation', { name: m.subject_views() }));
    const overview = await tabs().findByRole('link', { name: m.subject_overview() });
    await expect(overview).toHaveAttribute('aria-current', 'page');
    const details = tabs().getByRole('link', { name: m.subject_details() });
    await expect(details).toHaveAttribute('href', subjectViewHref(fieldnotes, getLocale(), 'details'));
    details.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(tabs().getByRole('link', { name: m.subject_details() })).toHaveAttribute('aria-current', 'page'),
    );
    await expect(await canvas.findByRole('link', { name: fieldnotesIdentity })).toHaveAttribute(
      'href',
      fieldnotesIdentity,
    );
    await userEvent.click(tabs().getByRole('link', { name: m.subject_overview() }));
    await waitFor(() =>
      expect(tabs().getByRole('link', { name: m.subject_overview() })).toHaveAttribute('aria-current', 'page'),
    );
  },
};
