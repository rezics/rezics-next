import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { guidePath, previousPath, prepareAdaptation, student } from '../../../kernel/fake/a-guide-adaptation';
import { PageStory } from '../../page';

const meta = {
  title: 'Lists/Collections/Adapt a guide',
  id: 'pages-lists-adaptation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function guide(scenario: Parameters<typeof prepareAdaptation>[0]): Story {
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
        path={scenario === 'previous' ? previousPath : guidePath}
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
