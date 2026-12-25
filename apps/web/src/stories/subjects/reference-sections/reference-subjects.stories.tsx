import type { Meta, StoryObj } from '@storybook/react-vite';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { resetLoansStoryMode, setLoansStoryMode } from '../../../kernel/fake/loans';
import { referenceSubjects } from '../../../kernel/fake/reference-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

function preparePlatform() {
  setCopiesStoryMode('platforms');
  setLoansStoryMode('copy');
  return () => {
    setCopiesStoryMode('many');
    resetLoansStoryMode();
  };
}

function ReferenceSubject({
  entry,
  member = false,
  fragment = '',
}: {
  entry: keyof typeof referenceSubjects;
  member?: boolean;
  fragment?: string;
}) {
  const item = referenceSubjects[entry];
  const path = subjectHref({ id: item.id, label: item.labels.en! }, getLocale());
  return (
    <PageStory
      path={path.href + fragment}
      visitor={member ? 'Signed In' : 'Signed Out'}
      credentialMode={member ? 'session' : 'anonymous'}
      prepareFixture={entry === 'platform' ? preparePlatform : undefined}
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
export const RecipeMissingStep: Story = { args: { entry: 'recipe', fragment: '#step:en:removed' } };
export const RecipeStep: Story = { args: { entry: 'recipe', fragment: '#step:en:simmer', member: true } };
export const Sparse: Story = { args: { entry: 'sparse' } };
export const Product: Story = { args: { entry: 'generic' } };
