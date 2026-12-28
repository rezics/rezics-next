import { fromPlainText, type DocumentNode } from '@rezics/document';
import { writeReference } from '../../../knowledge/reference-model';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  prepareKnowledgeCreateFixture,
  prepareSavedMemoPage,
} from '../../../kernel/fake/knowledge-create-entry';
import {
  basinReview,
  conflictingSourcesFixture,
  correctedPaper,
  paper,
  researchReports,
} from '../../../kernel/fake/knowledge-public-document';
import { researchHref } from '../../../knowledge/research/evidence';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';
import { knowledgeSubjectId } from './knowledge-document-fixtures';

const meta = {
  title: 'Content/Knowledge/Research',
  id: 'pages-knowledge-research',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function selection(includeImprint = false) {
  const locale = getLocale();
  return researchHref(
    locale,
    [...researchReports, ...(includeImprint ? [{ ...researchReports[1]!, blockId: 'imprint' }] : [])].map(
      ({ documentId, revisionId, ...citation }) => ({ locale, documentId, revisionId, citation }),
    ),
  )!;
}

function prepareComparison(mode: Parameters<typeof conflictingSourcesFixture>[0]) {
  const reports = conflictingSourcesFixture(mode);
  return () => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseNotebook = prepareKnowledgeCreateFixture(true, knowledgeSubjectId);
    const releaseReports = reports.prepare();
    return () => {
      releaseReports();
      releaseNotebook();
      releaseRequests();
    };
  };
}

const prepareReview = prepareComparison('steady');
const interrupted = prepareComparison('interrupt');
const missing = conflictingSourcesFixture('withdrawn');
const guest = conflictingSourcesFixture('steady');

export const Start: Story = {
  render: () => <PageStory visitor="Signed Out" path="/knowledge/research" prepareFixture={guest.prepare} />,
};
export const CompareEvidence: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path={selection()}
      prepareFixture={prepareReview}
    />
  ),
};
// The second source has two passages. Keep both in the note while sending only the dispute.
export const SelectCitations: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path={selection(true)}
      prepareFixture={prepareReview}
    />
  ),
};

function paperSelection(blockId: string, versions = [paper]) {
  const locale = getLocale();
  return researchHref(
    locale,
    versions.map(({ documentId, revisionId, ...citation }) => ({
      locale,
      documentId,
      revisionId,
      citation: { ...citation, blockId },
    })),
  )!;
}

const preparePaper = prepareComparison('paper');
const paperGuest = conflictingSourcesFixture('paper');
const uncertain = conflictingSourcesFixture('offline');

export const CorrectedPaper: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path={paperSelection('result')}
      prepareFixture={preparePaper}
    />
  ),
};

function reviewBasin(mode: 'basin' | 'lostOriginal' | 'changedCorrection') {
  const prepare = prepareComparison(mode);
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path={paperSelection('result', basinReview)}
      prepareFixture={prepare}
    />
  );
}

export const FullReview: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: reviewBasin('basin'),
};
export const WithdrawnOriginal: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: reviewBasin('lostOriginal'),
};
export const ChangedCorrection: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: reviewBasin('changedCorrection'),
};

function existingPaper(
  mode: Parameters<typeof prepareSavedMemoPage>[0],
  variant?: 'withdraw' | 'repeat' | 'full',
): Story {
  const withdraw = variant === 'withdraw';
  const reports = conflictingSourcesFixture(withdraw ? 'lostAtAppend' : 'basin');
  function prepare() {
    const blocks: DocumentNode[] = [
      {
        type: 'heading',
        attrs: { level: 2, id: 'question' },
        content: [{ type: 'text', text: 'What counts as a flood?' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'method' },
        content: [
          { type: 'text', text: 'Keep the original ' },
          {
            type: 'text',
            text: 'survey protocol',
            marks: [{ type: 'link', attrs: { href: 'https://example.invalid/protocol' } }],
          },
          { type: 'text', text: ' and compare peak flow separately from total runoff.' },
        ],
      },
    ];
    const earlier = writeReference(
      { body: { ...fromPlainText('', 'blocks'), doc: { type: 'doc', content: blocks } }, references: [] },
      {
        id: 'protocol',
        sourceBlockId: 'method',
        role: 'about',
        target: { kind: 'subject', subjectId: knowledgeSubjectId },
      },
      'Field protocol',
    );
    let initial = earlier;
    if (variant === 'repeat') {
      const { documentId, revisionId, sha256 } = paper;
      const question: DocumentNode = {
        type: 'heading',
        attrs: { level: 2, id: 'threshold' },
        content: [{ type: 'text', text: 'Did peak flow fall?' }],
      };
      const assessment = fromPlainText('Supports\n\nCheck the corrected series.', 'blocks').doc.content!;
      const content = [...earlier.body.doc.content!, question, ...assessment];
      initial = writeReference(
        { body: { ...earlier.body, doc: { type: 'doc', content } }, references: earlier.references },
        {
          id: 'original-study',
          sourceBlockId: String(assessment[0]!.attrs!.id),
          role: 'cites',
          target: { kind: 'revision', documentId, revisionId, sha256, blockId: 'result' },
        },
        'Passage',
      );
    }
    if (variant === 'full') {
      for (let i = 1; i <= 60; i++) {
        initial = writeReference(initial, { ...earlier.references[0]!, id: 'field-' + i }, 'Field log ' + i);
      }
    }
    const releaseRequests = prepareStoryServerRequests();
    const releaseNotebook = prepareSavedMemoPage(
      mode,
      { ...initial, title: 'Wetland restoration and flood risk' },
      true,
    );
    const releaseReports = reports.prepare();
    return () => {
      releaseReports();
      releaseNotebook();
      releaseRequests();
    };
  }
  return {
    parameters: {
      admitted: [
        ...knowledgeCreateAdmission,
        'knowledge_notebook.owned_list',
        'knowledge_notebook.outline',
        'knowledge_notebook.metadata',
        'knowledge_document.revise',
      ],
    },
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={knowledgeCreateAccount}
        prepareSessionOnEntry
        credentialMode="session"
        path={paperSelection('result', withdraw || variant === 'repeat' ? [paper] : basinReview)}
        prepareFixture={prepare}
      />
    ),
  };
}
export const ReviewSection = existingPaper('write');
export const RevisedDestination = existingPaper('revised');
export const SharedDestination = existingPaper('shared');
export const SharedDuringSave = existingPaper('grant');
export const WithdrawnDuringAppend = existingPaper('write', 'withdraw');
export const RepeatedSection = existingPaper('write', 'repeat');
export const ReferenceCapacity = existingPaper('write', 'full');

export const SharedPaperVersions: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={paperSelection('result', [paper, correctedPaper])}
      prepareFixture={paperGuest.prepare}
    />
  ),
};

export const RemovedPassage: Story = {
  render: () => <PageStory visitor="Signed Out" path={paperSelection('model')} prepareFixture={paperGuest.prepare} />,
};

export const CurrentVersionUnavailable: Story = {
  render: () => <PageStory visitor="Signed Out" path={paperSelection('result')} prepareFixture={uncertain.prepare} />,
};

export const InterruptedReview: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path={selection()}
      prepareFixture={interrupted}
    />
  ),
};
export const WithdrawnSource: Story = {
  render: () => <PageStory visitor="Signed Out" path={selection()} prepareFixture={missing.prepare} />,
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByText(m.research_missing())).toBeVisible();
    await expect(main.getAllByRole('link', { name: /Translation notes/ })).toHaveLength(1);
    await expect(main.queryByText(/Ana Bell/)).toBeNull();
    await expect(main.queryByRole('button', { name: m.research_copy() })).toBeNull();
  },
};
export const SharedSources: Story = {
  render: () => <PageStory visitor="Signed Out" path={selection()} prepareFixture={guest.prepare} />,
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const names = await main.findAllByRole('link', { name: /Translation notes/ });
    await expect(names).toHaveLength(2);
    await expect(names[1]!).toHaveAttribute('href', expect.stringContaining('blockId=errata'));
    const choice = main.getAllByRole('combobox', { name: m.knowledge_block_citation_choose() })[1]!;
    await chooseSelectOptionByName(choice, /Second printing, September/);
    await expect(names[1]!).toHaveAttribute('href', expect.stringContaining('blockId=imprint'));
    await userEvent.click(main.getByRole('button', { name: m.research_review() }));
    const link = await main.findByRole('link', { name: m.research_link() });
    const destination = new URL(link.getAttribute('href')!, window.location.origin);
    const citations = destination.searchParams.get('evidence')!;
    await expect(citations).toContain('blockId=imprint');
    await expect(citations).not.toContain('errata');
    await expect(citations).not.toContain('Translation notes');
  },
};
