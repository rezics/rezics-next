import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  ContentEditionExample,
  editionFixture,
  type EditionExampleState,
  editionImage,
  editionImageAlt,
  editionText,
  editionViewports,
  revisionId,
  subjectId,
} from './content-edition-fixtures';

const meta = {
  title: 'Content/Editions/Edition Reader',
  id: 'pages-commerce-contenteditionreader',
  component: ContentEditionExample,
  parameters: { layout: 'fullscreen', viewport: { options: editionViewports } },
  args: { state: 'published', shell: true },
  argTypes: { shell: { control: false } },
} satisfies Meta<typeof ContentEditionExample>;
export default meta;
type Story = StoryObj<typeof meta>;

async function inspectDetails(canvasElement: HTMLElement, state: EditionExampleState = 'published') {
  const canvas = within(canvasElement);
  const details = canvas.getByText(m.content_edition_details()).closest('details')!;
  const { metadata } = await editionFixture(state);
  await expect(details).not.toHaveAttribute('open');
  await expect(canvas.getByText(metadata.revisionId)).not.toBeVisible();
  await userEvent.click(canvas.getByText(m.content_edition_details()));
  await expect(details).toHaveAttribute('open');
  for (const value of [metadata.revisionId, metadata.editionId, metadata.editionRevision, metadata.sha256])
    await expect(within(details).getByText(value, { exact: true })).toBeVisible();
  await userEvent.click(canvas.getByText(m.content_edition_details()));
  await expect(details).not.toHaveAttribute('open');
}

export const Published: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(editionText);
    const heading = canvas.getByRole('heading', { level: 1, name: 'Reading the quiet ending' });
    await expect(heading).toBeVisible();
    await expect(canvas.getByText('CC-BY-SA-4.0')).toBeVisible();
    await inspectDetails(canvasElement);
    const reader = within(heading.closest('article')!);
    const returns = reader.getAllByRole('link', { name: m.content_edition_purchases() });
    await expect(returns).toHaveLength(2);
    for (const back of returns) await expect(back).toHaveAttribute('href', `/${getLocale()}/orders`);
    const link = reader.getByRole('link', { name: m.content_edition_subject() });
    await expect(link).toHaveAttribute('href', expect.stringContaining(`/${getLocale()}/subjects/${subjectId}/`));
    returns[0]!.focus();
    await userEvent.tab();
    await expect(link).toHaveFocus();
  },
};
export const Publishedimages: Story = {
  tags: ['interaction'],
  args: { state: 'published-images' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(editionText);
    const image = await canvas.findByRole('img', { name: editionImageAlt });
    await expect(image).toHaveAttribute('alt', editionImageAlt);
    await expect(image).toHaveAttribute('src', expect.stringMatching(`/media/${editionImage.id}/webp-(320|640)$`));
    const inspect = canvas.getByRole('button', { name: (label) => label.startsWith(m.document_image_inspect()) });
    await userEvent.click(inspect);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await expect(dialog).toHaveTextContent(editionImage.credit!.rightsHolder);
    await expect(within(dialog).getByRole('link', { name: editionImage.credit!.via.name })).toHaveAttribute(
      'href',
      editionImage.credit!.via.url,
    );
    await userEvent.keyboard('{Escape}');
    await inspectDetails(canvasElement, 'published-images');
  },
};
export const Missingimage: Story = {
  tags: ['interaction'],
  args: { state: 'missing-image' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(editionText);
    await expect(await canvas.findByRole('img', { name: (label) => label.includes(editionImageAlt) })).toBeVisible();
    await expect(canvas.queryByText(editionImage.credit!.via.name)).toBeNull();
    await expect(canvasElement.querySelector('img')).toBeNull();
    await inspectDetails(canvasElement, 'missing-image');
  },
};
export const Longtext: Story = {
  tags: ['interaction'],
  args: { state: 'longtext' },
  play: async ({ canvasElement }) => {
    const last = await within(canvasElement).findByText(`32. ${editionText}`);
    last.scrollIntoView({ block: 'center' });
    await expect(last).toBeVisible();
    const reader = within(last.closest('article')!);
    const returns = reader.getAllByRole('link', { name: m.content_edition_purchases() });
    expect(returns).toHaveLength(2);
    expect(returns[0]!.getAttribute('href')).toBe(returns[1]!.getAttribute('href'));
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
export const Loading: Story = {
  tags: ['interaction'],
  args: { state: 'loading' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(m.content_edition_loading());
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    await expect(within(canvasElement).queryByRole('button', { name: m.content_edition_retry() })).toBeNull();
    await expect(within(canvasElement).queryByRole('link', { name: m.content_edition_purchases() })).toBeNull();
  },
};
export const Unavailable: Story = {
  tags: ['interaction'],
  args: { state: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.content_edition_unavailable());
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    const retry = canvas.getByRole('button', { name: m.content_edition_retry() });
    for (let step = 0; step < 45 && document.activeElement !== retry; step += 1) await userEvent.tab();
    await expect(retry).toHaveFocus();
    await expect(canvas.getByRole('link', { name: m.content_edition_purchases() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/orders$/),
    );
  },
};
export const Retryrecovers: Story = {
  tags: ['interaction'],
  name: 'Retry recovers unavailable edition',
  args: { state: 'unavailable', recoverOnRetry: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.content_edition_unavailable());
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    const retry = canvas.getByRole('button', { name: m.content_edition_retry() });
    for (let step = 0; step < 45 && document.activeElement !== retry; step += 1) await userEvent.tab();
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(editionText);
    await expect(canvas.queryByText(m.content_edition_unavailable())).toBeNull();
    await inspectDetails(canvasElement);
  },
};
export const Refused: Story = {
  tags: ['interaction'],
  args: { state: 'refused' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.content_edition_refused());
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.content_edition_subject() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.content_edition_retry() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.content_edition_purchases() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/orders$/),
    );
  },
};
export const Withdrawn: Story = {
  tags: ['interaction'],
  args: { state: 'withdrawn' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.content_edition_withdrawn());
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.content_edition_retry() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.content_edition_subject() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.content_edition_purchases() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/orders$/),
    );
  },
};
export const Versionmismatch: Story = {
  tags: ['interaction'],
  name: 'Version mismatch restarts current purchases when no same-tab origin is admitted',
  args: { state: 'version-mismatch' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.content_edition_version_mismatch());
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    await expect(canvas.queryByText(revisionId)).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.content_edition_subject() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.content_edition_purchases() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/orders$/),
    );
    await expect(canvas.getByRole('button', { name: m.content_edition_retry() })).toBeVisible();
  },
};
