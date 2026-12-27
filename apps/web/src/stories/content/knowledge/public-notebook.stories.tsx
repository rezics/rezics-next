import type { Meta, StoryObj } from '@storybook/react-vite';
import { conflictingSourcesFixture, researchReports } from '../../../kernel/fake/knowledge-public-document';
import { seriesHref, startSeriesHref } from '../../../knowledge/series/address';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { knowledgeDocumentId, knowledgePublicationId, knowledgeRevisionId } from './knowledge-document-fixtures';

const meta = {
  title: 'Content/Knowledge/Public notebook',
  id: 'pages-knowledge-public-notebook',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function shared() {
  const locale = getLocale();
  return seriesHref(
    locale,
    researchReports.map(({ documentId, revisionId, publicationId, sha256 }) => ({
      documentId,
      revisionId,
      locale,
      citation: { publicationId, sha256 },
    })),
  )!;
}

const reader = conflictingSourcesFixture('steady');
const withdrawn = conflictingSourcesFixture('withdrawn');
const interrupted = conflictingSourcesFixture('interrupt');
const changes = conflictingSourcesFixture();

export const StartWithPublication: Story = {
  render: () => {
    return (
      <PageStory
        visitor="Signed Out"
        path={startSeriesHref(getLocale(), knowledgeDocumentId, knowledgeRevisionId, knowledgePublicationId)}
        prepareFixture={reader.prepare}
      />
    );
  },
};

export const SameTitles: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared()} prepareFixture={reader.prepare} />,
};

export const AfterWithdrawal: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared()} prepareFixture={withdrawn.prepare} />,
};

export const WithdrawDuringReview: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared()} prepareFixture={changes.prepare} />,
};

export const RetryReview: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared()} prepareFixture={interrupted.prepare} />,
};
