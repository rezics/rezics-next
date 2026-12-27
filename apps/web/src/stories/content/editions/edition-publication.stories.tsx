import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import {
  EditionPublicationExample,
  editionId,
  fixedText,
  imageAlt,
  otherSubjectId,
  revisionId,
  subjectId,
} from './edition-publication-fixtures';
import { openResourceDetails } from '../../support/resource-details';
import { closeEditionDetails } from './close-edition-details';
import { chooseSelectOptionByName } from '../../support/select-option';

const meta = {
  title: 'Content/Editions/Edition Publication Page',
  id: 'pages-content-editionpublication',
  component: EditionPublicationExample,
  parameters: { layout: 'fullscreen' },
  args: { state: 'selection', shell: true },
  argTypes: { shell: { control: false } },
} satisfies Meta<typeof EditionPublicationExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SameTitle: Story = {
  name: 'Choose between two works with the same name',
  args: { state: 'namesakes' },
  tags: ['interaction'],
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('combobox', { name: m.edition_publication_subject() });
    await userEvent.click(field);
    const options = await within(canvasElement.ownerDocument.body).findAllByRole('option', { name: /夜の航路/ });
    await expect(options).toHaveLength(2);
    await expect(options[0]!.textContent).not.toBe(options[1]!.textContent);
    const selected = options[1]!.textContent!;
    await userEvent.click(options[1]!);
    await expect(field).toHaveTextContent(selected);
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_create() }));
    const confirmation = await canvas.findByRole('checkbox');
    await expect(confirmation).toHaveAccessibleName(expect.stringContaining(selected));
    const draft = canvas.getByRole('region', { name: m.edition_publication_draft_heading() });
    const details = await openResourceDetails(draft, m.edition_identity_details());
    await expect(details.getByText(otherSubjectId)).toBeVisible();
    await closeEditionDetails(canvasElement, m.edition_identity_details());
  },
};

export const Selection: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(fixedText);
    await expect(canvas.getByRole('link', { name: m.creator_editions_heading() })).toHaveAttribute(
      'href',
      localizeHref('/editions'),
    );
    await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.edition_publication_subject() }), '夜の航路');
    const change = canvas.getByText(m.rw_editions_change_revision());
    await userEvent.click(change);
    const link = canvas.getByRole('textbox', { name: m.edition_publication_source_link() });
    await userEvent.type(link, 'https://outside.example/revision');
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_load() }));
    await expect(link).toHaveAttribute('aria-invalid', 'true');
    await expect(canvas.getByRole('button', { name: m.edition_publication_create() })).toBeDisabled();
    await expect(canvas.getByText(fixedText)).toBeVisible();
    await userEvent.clear(link);
    await expect(link).toBeVisible();
    await userEvent.click(change);
    await expect(canvas.getByRole('button', { name: m.edition_publication_create() })).toBeDisabled();
    await userEvent.click(
      canvas.getByRole('button', {
        name: m.edition_publication_keep_preview({ revision: shortenIdentifier(revisionId) }),
      }),
    );
    const jump = canvas.queryByRole('button', { name: m.rw_editions_go_to_actions() });
    if (jump) {
      await userEvent.click(jump);
      await expect(canvas.getByRole('group', { name: m.edition_publication_heading() })).toHaveFocus();
    }
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_create() }));
    const draft = await canvas.findByRole('region', { name: m.edition_publication_draft_heading() });
    await expect(within(draft).getByText(revisionId)).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.edition_publication_open() })).toBeNull();
    await userEvent.click(canvas.getByRole('checkbox'));
    const publish = canvas.getByRole('button', { name: m.edition_publication_publish() });
    for (let step = 0; step < 8 && document.activeElement !== publish; step++) await userEvent.tab();
    await expect(publish).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: m.edition_publication_published_heading() });
    await expect(canvas.getByRole('link', { name: m.edition_publication_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/editions/${editionId}`),
    );
  },
};
export const Draft: Story = { args: { state: 'draft' } };
export const Published: Story = {
  tags: ['interaction'],
  args: { state: 'published' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.edition_publication_published_heading() });
    const createOffer = canvas.getByRole('link', { name: m.edition_publication_create_offer() });
    await expect(createOffer).toBeVisible();
    await expect(createOffer).toHaveAttribute(
      'href',
      localizeHref(`/creator/offers/new?editionId=${encodeURIComponent(editionId)}`),
    );
    await expect(canvas.getByRole('link', { name: m.edition_publication_open() })).toHaveAttribute(
      'href',
      localizeHref(`/editions/${encodeURIComponent(editionId)}`),
    );
  },
};
export const Refused: Story = { args: { state: 'refused' } };
export const Conflict: Story = { args: { state: 'conflict' } };
export const Uncertain: Story = {
  tags: ['interaction'],
  args: { state: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.edition_publication_uncertain());
    await expect(canvas.getByText(fixedText)).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: m.edition_publication_subject() })).toHaveTextContent('夜の航路');
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_retry() }));
    await canvas.findByRole('heading', { name: m.edition_publication_draft_heading() });
    await expect(canvas.queryByText(m.edition_publication_uncertain())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.edition_publication_open() })).toBeNull();
  },
};

export const ResumedDraft: Story = {
  tags: ['interaction'],
  args: { state: 'resumed-draft' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.edition_publication_resume_help());
    await canvas.findByRole('heading', { name: m.edition_publication_draft_heading() });
    await expect(canvas.queryByText(fixedText)).toBeNull();
    await expect(canvas.queryByRole('combobox', { name: m.edition_publication_subject() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.edition_publication_create() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.edition_publication_create_offer() })).toBeNull();
    await userEvent.click(canvas.getByRole('checkbox'));
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_publish() }));
    await canvas.findByRole('heading', { name: m.edition_publication_published_heading() });
    await expect(canvas.getByRole('link', { name: m.edition_publication_create_offer() })).toHaveAttribute(
      'href',
      localizeHref(`/creator/offers/new?editionId=${encodeURIComponent(editionId)}`),
    );
  },
};
export const ReloadedPublished: Story = {
  tags: ['interaction'],
  ...Published,
  args: { state: 'reloaded-published' },
};
export const ResumedConflict: Story = {
  tags: ['interaction'],
  args: { state: 'resumed-conflict' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.edition_publication_conflict());
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_refresh() }));
    await canvas.findByText(m.edition_publication_edition_version({ revision: '2' }), { exact: false });
    await expect(canvas.queryByRole('button', { name: m.edition_publication_publish() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_accept_review() }));
    await canvas.findByRole('heading', { name: m.edition_publication_draft_heading() });
    await expect(canvas.getByRole('checkbox')).not.toBeChecked();
  },
};
export const UncertainPublish: Story = {
  tags: ['interaction'],
  args: { state: 'uncertain-publish' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.edition_publication_uncertain());
    await expect(canvas.queryByRole('link', { name: m.edition_publication_create_offer() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.edition_publication_retry() }));
    await canvas.findByRole('heading', { name: m.edition_publication_published_heading() });
  },
};

export const ImagePreviewUnavailable: Story = {
  tags: ['interaction'],
  args: { state: 'image-preview-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(fixedText);
    await expect(await canvas.findByRole('img', { name: (label) => label.includes(imageAlt) })).toHaveTextContent(
      m.content_edition_image_unavailable(),
    );
    await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.edition_publication_subject() }), '夜の航路');
    // A missing independent media presentation neither grants nor refuses native edition creation.
    await expect(canvas.getByRole('button', { name: m.edition_publication_create() })).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.edition_publication_create_offer() })).toBeNull();
  },
};
