import { fromMarkdown } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { manuscriptNative } from '../../../studio/manuscript-actions';
import { PageStory } from '../../page';
import { bookPath, manuscriptPreview, prepareManuscript } from './studio-manuscript-fixture';

const meta = {
  title: 'Studio/Books/Reference search',
  id: 'pages-studio-reference-search',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Leave a sentence unfinished in Night 19. Open Reference and Find in drafts. Search for Mara to compare both crossings, brass lantern for a formatted phrase or bell for a second group. In Changed Passage, another writer saves a correction after the search reads Night 1. Search again for lantern.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const path = bookPath + '&manuscript=0192f3a0-6c1e-7b2a-9d4e-000000000319';
const book = prepareManuscript('returning-author');

function interveningSave() {
  const release = book();
  const read = manuscriptNative.readDocument;
  let pending = true;
  const observe: typeof read = async (data, signal) => {
    const result = await read(data, signal);
    if (pending && result.ok && !data.revisionId && data.documentId.endsWith('0301')) {
      pending = false;
      const { title, revisionId, licence, subjectIds } = result.value;
      const body = fromMarkdown('Mara borrowed the **tin** lantern. She left the brass one on the quay.');
      const saved = await manuscriptNative.reviseDocument(
        {
          ...data,
          expectedRevisionId: revisionId,
          idempotencyKey: crypto.randomUUID(),
          body: { title, licence, subjectIds, body },
        },
        signal,
        'fixture',
      );
      if (!saved.ok && !signal.aborted) throw new Error('Could not prepare the changed passage');
    }
    return result;
  };
  manuscriptNative.readDocument = observe;
  return () => {
    if (manuscriptNative.readDocument === observe) manuscriptNative.readDocument = read;
    release();
  };
}

export const RepeatedPassages: Story = {
  render: () => <PageStory {...manuscriptPreview} path={path} prepareFixture={book} />,
};

export const ChangedPassage: Story = {
  render: () => <PageStory {...manuscriptPreview} path={path} prepareFixture={interveningSave} />,
};
