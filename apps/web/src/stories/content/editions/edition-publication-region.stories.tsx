import type { Meta, StoryObj } from '@storybook/react-vite';
import { EditionPublicationExample } from './edition-publication-fixtures';
import * as page from './edition-publication.stories';

const meta = {
  title: 'Content/Editions/Edition Publication Workflow',
  id: 'patterns-content-editionpublication',
  tags: ['!dev', '!test'],
  component: EditionPublicationExample,
  parameters: { layout: 'fullscreen' },
  args: { state: 'selection', shell: false },
} satisfies Meta<typeof EditionPublicationExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Selection: Story = { ...page.Selection };
export const Draft: Story = { ...page.Draft };
export const Published: Story = { ...page.Published };
export const Refused: Story = { ...page.Refused };
export const Conflict: Story = { ...page.Conflict };
export const Uncertain: Story = { ...page.Uncertain };
export const ResumedDraft: Story = { ...page.ResumedDraft };
export const ReloadedPublished: Story = { ...page.ReloadedPublished };
export const ResumedConflict: Story = { ...page.ResumedConflict };
export const UncertainPublish: Story = { ...page.UncertainPublish };
export const ImagePreviewUnavailable: Story = { ...page.ImagePreviewUnavailable };
