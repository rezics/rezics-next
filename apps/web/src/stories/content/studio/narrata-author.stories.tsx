import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import { getLocale } from '../../../paraglide/runtime.js';
import { manuscriptCopy } from '../../../studio/manuscript-editor-copy';
import { PageStory } from '../../page';
import { author, bookPath, placedChapterPath, prepareManuscript } from './studio-manuscript-fixture';

const meta = {
  title: 'Content/Studio/Write a Gamebook',
  id: 'connected-studio-narrata-author',
  parameters: { layout: 'fullscreen' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole(
      'textbox',
      { name: manuscriptCopy[getLocale()].chapterText },
      { timeout: 10_000 },
    );
  },
} satisfies Meta;
export default meta;

const translation = prepareManuscript('translation');
const newChapter = prepareManuscript('saved');

export const Translation: StoryObj<typeof meta> = {
  name: 'Update the French desk from revised English rules',
  render: () => (
    <PageStory
      path={placedChapterPath}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={translation}
    />
  ),
};

export const NewChapter: StoryObj<typeof meta> = {
  name: 'Write the first choice in an empty outline',
  render: () => (
    <PageStory
      path={bookPath + '&chapter=new'}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={newChapter}
    />
  ),
};
