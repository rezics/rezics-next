import type { Meta, StoryObj } from '@storybook/react-vite';
import { sourceHash } from '../../../studio/narrata-source-address';
import { PageStory } from '../../page';
import { author, bookPath, placedChapterPath, prepareManuscript } from './studio-manuscript-fixture';

const meta = {
  title: 'Content/Studio/Play a draft',
  id: 'connected-studio-narrata-trial',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const prepareTrial = prepareManuscript('trial');
const review = prepareManuscript('trial-review');

export const Draft: StoryObj<typeof meta> = {
  name: 'The signal desk, quay and rail junction',
  render: () => (
    <PageStory
      path={placedChapterPath}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={prepareTrial}
    />
  ),
};

export const TranslationJump: StoryObj<typeof meta> = {
  name: 'Open the French stairs rule from a source link',
  render: () => (
    <PageStory
      path={
        placedChapterPath +
        sourceHash({
          occurrenceId: new URLSearchParams(placedChapterPath.split('?')[1]).get('chapter')!,
          choicePointId: 'choice-point:' + '2'.padStart(32, '0'),
          optionId: 'option:' + '4'.padStart(32, '0'),
          language: 'fr',
          field: 'rules',
          ruleGroup: 'enabledIf',
          ruleRow: '1',
          rulePart: 'value',
        })
      }
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={review}
    />
  ),
};

export const PublicationIssues: StoryObj<typeof meta> = {
  name: 'An omitted destination and an inconsistent translation',
  render: () => (
    <PageStory
      path={bookPath}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={review}
    />
  ),
};

const problems = prepareManuscript('trial-problems');
export const Warnings: StoryObj<typeof meta> = {
  name: 'An interrupted read, blocked return, missing chapter and loop',
  render: () => (
    <PageStory
      path={placedChapterPath}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={problems}
    />
  ),
};
