import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { plans, trailFixture } from '../../../kernel/fake/knowledge-reference-trail';
import { researchHref } from '../../../knowledge/research/evidence';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { knowledgeSubjectId } from './knowledge-document-fixtures';

const meta = {
  title: 'Content/Knowledge/Reference trail',
  id: 'pages-knowledge-reference-trail',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function selection() {
  const locale = getLocale();
  return researchHref(
    locale,
    plans.map(({ documentId, revisionId, ...citation }) => ({ locale, documentId, revisionId, citation })),
  )!;
}
function prepare() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseNotebook = prepareKnowledgeCreateFixture(true, knowledgeSubjectId);
  const release = trailFixture('open')();
  return () => {
    release();
    releaseNotebook();
    releaseRequests();
  };
}

export const SharedReview: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path={selection()}
      prepareFixture={prepare}
    />
  ),
};
const interrupted = trailFixture('interrupted');
const withdrawn = trailFixture('withdrawn');
export const InterruptedPaper: Story = {
  render: () => <PageStory visitor="Signed Out" path={selection()} prepareFixture={interrupted} />,
};
export const WithdrawnPaper: Story = {
  render: () => <PageStory visitor="Signed Out" path={selection()} prepareFixture={withdrawn} />,
};

const lost = trailFixture('lost-link');
export const LostCitation: Story = {
  render: () => <PageStory visitor="Signed Out" path={selection()} prepareFixture={lost} />,
};
