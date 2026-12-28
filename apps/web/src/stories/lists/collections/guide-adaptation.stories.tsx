import { planPath, prepareSavedPlan } from '../../../kernel/fake/a-chapter-plans';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  guidePath,
  previousPath,
  preparationPath,
  prepareAdaptation,
  student,
  returnsToPlan,
} from '../../../kernel/fake/a-guide-adaptation';
import { PageStory } from '../../page';

const meta = {
  title: 'Lists/Collections/Adapt a guide',
  id: 'pages-lists-adaptation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function guide(
  scenario: Parameters<typeof prepareAdaptation>[0],
  path = returnsToPlan(scenario) ? previousPath : guidePath,
): Story {
  const prepareFixture = () => {
    const release = prepareStoryServerRequests();
    const clear = prepareAdaptation(scenario)();
    return () => {
      clear();
      release();
    };
  };
  return {
    render: () => (
      <PageStory
        path={path}
        visitor="Signed In"
        credentialMode="session"
        accountId={student}
        prepareFixture={prepareFixture}
      />
    ),
  };
}

export const EarlierSeminar = guide('previous');
export const PrivateCopy = guide('ready');
export const ReorderedDuringReview = guide('changed');
export const WithdrawnReading = guide('withdrawn');
export const InterruptedCreation = guide('interrupted');

// Save a question before opting in. Review one device copy in Lists, then revisit the reordered plan.
export const ReadingShelf = guide('preparation', '/collections');
export const PrepareSecondReading = guide('preparation', preparationPath);
export const PreparedReadingMoved = guide('prepared');
export const GuideHiddenWhileAdding = guide('hidden');
export const OneMonthLater = guide('month');
export const GuideNowPrivate = guide('private');
export const ComparisonUnavailable = guide('access');
export const NoCurrentReadings = guide('empty');
export const LaterReading = guide('later');
export const RevisionDuringConfirmation = guide('revised');
export const InterruptedReturn = guide('lost');

function preparePlanFixture(scenario?: Parameters<typeof prepareSavedPlan>[0]) {
  const release = prepareStoryServerRequests();
  const clear = prepareSavedPlan(scenario);
  return () => {
    clear();
    release();
  };
}

function savedPlan(scenario?: Parameters<typeof prepareSavedPlan>[0]): Story {
  const prepareFixture = () => preparePlanFixture(scenario);
  return {
    render: () => (
      <PageStory
        path={planPath}
        visitor="Signed In"
        credentialMode="session"
        accountId={student}
        prepareFixture={prepareFixture}
      />
    ),
  };
}
export const MyChapterPlan = savedPlan();
export const RepeatedChapter = savedPlan('repeat');
export const RemovedDuringFinish = savedPlan('removed');
export const InterruptedFinish = savedPlan('interrupted');

const prepareOpenPlan = () => preparePlanFixture();
export const OpenChapterPlan: Story = {
  render: () => (
    <PageStory
      path="/collections?view=plan"
      visitor="Signed In"
      credentialMode="session"
      accountId={student}
      prepareFixture={prepareOpenPlan}
    />
  ),
};
