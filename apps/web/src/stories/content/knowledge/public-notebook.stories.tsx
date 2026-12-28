import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  argumentBlock,
  conflictingSourcesFixture,
  correctedPaper,
  knowledgePublicDocumentFixture,
  paper,
  researchReports,
} from '../../../kernel/fake/knowledge-public-document';
import { readingHash, seriesHref, startSeriesHref } from '../../../knowledge/series/address';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import {
  knowledgeDocumentId,
  knowledgePublicationId,
  knowledgeRevisionId,
  knowledgeSourceSha256,
} from './knowledge-document-fixtures';

const meta = {
  title: 'Content/Knowledge/Public notebook',
  id: 'pages-knowledge-public-notebook',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function shared(entries = researchReports) {
  const locale = getLocale();
  return seriesHref(
    locale,
    entries.map(({ documentId, revisionId, publicationId, sha256 }) => ({
      documentId,
      revisionId,
      locale,
      citation: { publicationId, sha256 },
    })),
  )!;
}

const analysis = {
  documentId: knowledgeDocumentId,
  revisionId: knowledgeRevisionId,
  publicationId: knowledgePublicationId,
  sha256: knowledgeSourceSha256,
};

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

export const EmptySelection: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={'/' + getLocale() + '/knowledge/series'} prepareFixture={reader.prepare} />
  ),
};

export const ReadingSecond: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared() + '#note-2'} prepareFixture={reader.prepare} />,
};

export const WithdrawWhileReading: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared() + '#note-2'} prepareFixture={changes.prepare} />,
};

export const LongReading: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={shared([paper, ...researchReports]) + '#note-1'}
      prepareFixture={reader.prepare}
    />
  ),
};

export const SourcesAndCorrection: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={shared([analysis, ...researchReports]) + '#note-1'}
      prepareFixture={reader.prepare}
    />
  ),
};

// Open the last report, go back twice and recheck the missing reference from the analysis.
export const WithdrawnSource: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={shared([analysis, ...researchReports])} prepareFixture={changes.prepare} />
  ),
};

export const ReplacedPublication: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={
        shared([
          researchReports[0]!,
          { ...analysis, publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000087' },
          researchReports[1]!,
        ]) + '#note-1'
      }
      prepareFixture={reader.prepare}
    />
  ),
};

const midReview = conflictingSourcesFixture('withdrawCorrection');
const original = [researchReports[0]!, paper, researchReports[1]!, analysis];
const corrected = [researchReports[0]!, correctedPaper, researchReports[1]!, analysis];

// Check the second note. Its abstract is unchanged, but the conclusion differs after 42 stations.
export const CheckCorrection: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared(original)} prepareFixture={reader.prepare} />,
};

export const CorrectedGuest: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared(corrected)} prepareFixture={reader.prepare} />,
};

export const WithdrawCorrection: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared(original)} prepareFixture={midReview.prepare} />,
};

// The old address is closed even though the same revision is public again.
export const RepublishedRevision: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={shared([
        analysis,
        { ...researchReports[1]!, publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000087' },
        researchReports[0]!,
      ])}
      prepareFixture={reader.prepare}
    />
  ),
};

const stations = conflictingSourcesFixture('stations');

function stationVisit(block?: string, corrected = false) {
  const position = readingHash(
    1,
    {
      locale: getLocale(),
      documentId: paper.documentId,
      revisionId: paper.revisionId,
      citation: { publicationId: paper.publicationId, sha256: paper.sha256 },
    },
    block,
  );
  const path = shared(
    corrected
      ? [researchReports[0]!, correctedPaper, researchReports[1]!]
      : [researchReports[0]!, paper, researchReports[1]!],
  );
  return <PageStory visitor="Signed Out" path={path + '#' + position} prepareFixture={stations.prepare} />;
}

// Find both identical observations below the station list. Only the second follows the lower gauge.
export const RepeatedPassages: Story = { render: () => stationVisit() };
export const LowerGauge: Story = { render: () => stationVisit('record-lower') };
export const MissingPassage: Story = { render: () => stationVisit('record-east') };
// A fragment carried over from the original publication must not target the corrected paper.
export const ChangedSelection: Story = { render: () => stationVisit('record-lower', true) };

// The selected analysis is still readable. The next publication is missing or fails on the second check.
function assignedReading(prepare: typeof reader.prepare) {
  const locale = getLocale();
  const position = readingHash(
    0,
    {
      locale,
      documentId: analysis.documentId,
      revisionId: analysis.revisionId,
      citation: { publicationId: analysis.publicationId, sha256: analysis.sha256 },
    },
    argumentBlock,
  );
  return (
    <PageStory
      visitor="Signed Out"
      path={shared([analysis, researchReports[1]!, researchReports[0]!]) + '#' + position}
      prepareFixture={prepare}
    />
  );
}

export const MissingNextNote: Story = { render: () => assignedReading(withdrawn.prepare) };
export const InterruptedOrder: Story = { render: () => assignedReading(interrupted.prepare) };

// Search for "Ana Bell", then "recorder", then go to the last page for "station".
export const FindInOrder: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared(original)} prepareFixture={stations.prepare} />,
};

// The September report is withdrawn between the initial contents, search and activation.
const visits: string[] = [];
const afterSearch = knowledgePublicDocumentFixture(false, {
  reads: visits,
  restored: false,
  withheld: false,
  get research() {
    return visits.filter((id) => id === researchReports[1]!.documentId).length >= 3
      ? ('withdrawn' as const)
      : ('steady' as const);
  },
});

export const WithdrawAfterSearch: Story = {
  render: () => <PageStory visitor="Signed Out" path={shared()} prepareFixture={afterSearch.prepare} />,
};
