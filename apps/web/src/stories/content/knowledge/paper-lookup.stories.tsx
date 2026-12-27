import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { preparePaperLookup } from '../../../kernel/fake/knowledge-paper-lookup';
import { conflictingSourcesFixture, paper } from '../../../kernel/fake/knowledge-public-document';
import { researchHref } from '../../../knowledge/research/evidence';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { knowledgeSubjectId } from './knowledge-document-fixtures';

const meta = {
  title: 'Content/Knowledge/Paper lookup',
  id: 'pages-knowledge-paper-lookup',
  parameters: { layout: 'fullscreen', admitted: [...knowledgeCreateAdmission, 'search'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// Inspect the first and 21st publications for knowledgeSubjectId. Only the latter
// belongs to the original study. The claim and first assessment survive both visits.
function visit(interrupt: boolean): Story {
  const reports = conflictingSourcesFixture('paper');
  const prepare = () => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseNotebook = prepareKnowledgeCreateFixture(true, knowledgeSubjectId);
    const releaseReports = reports.prepare();
    const releaseLookup = preparePaperLookup(interrupt);
    return () => {
      releaseLookup();
      releaseReports();
      releaseNotebook();
      releaseRequests();
    };
  };
  return {
    render: () => {
      const { documentId, revisionId, ...citation } = paper;
      const locale = getLocale();
      return (
        <PageStory
          visitor="Signed In"
          accountId={knowledgeCreateAccount}
          prepareSessionOnEntry
          credentialMode="session"
          path={researchHref(locale, [
            { locale, documentId, revisionId, citation: { ...citation, blockId: 'result' } },
          ])!}
          prepareFixture={prepare}
        />
      );
    },
  };
}

export const SameTitle = visit(false);
export const Interrupted = visit(true);
