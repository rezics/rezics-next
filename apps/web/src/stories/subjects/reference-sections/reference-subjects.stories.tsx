import type { Meta, StoryObj } from '@storybook/react-vite';
import { referenceSubjects } from '../../../kernel/fake/reference-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

function ReferenceSubject({ entry, member = false }: { entry: keyof typeof referenceSubjects; member?: boolean }) {
  const item = referenceSubjects[entry];
  const path = subjectHref({ id: item.id, label: item.labels.en! }, getLocale());
  return (
    <PageStory
      path={path.href}
      visitor={member ? 'Signed In' : 'Signed Out'}
      credentialMode={member ? 'session' : 'anonymous'}
      previewNewTabs
    />
  );
}

const meta = {
  title: 'Subjects/Reference Sections/Subject Details',
  id: 'pages-subjects-reference-details',
  component: ReferenceSubject,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ReferenceSubject>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Place: Story = { args: { entry: 'place' } };
export const Event: Story = { args: { entry: 'event' } };
export const Platform: Story = { args: { entry: 'platform', member: true } };
export const Concept: Story = { args: { entry: 'concept' } };
export const Recipe: Story = { args: { entry: 'recipe' } };
export const Sparse: Story = { args: { entry: 'sparse' } };
export const Product: Story = { args: { entry: 'generic' } };
