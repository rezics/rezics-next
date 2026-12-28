import { fromMarkdown } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { manuscriptNative } from '../../../studio/manuscript-actions';
import type { ManuscriptItem } from '../../../studio/manuscript-contract';
import { PageStory } from '../../page';
import { bookPath, manuscriptPreview, prepareManuscript } from './studio-manuscript-fixture';

const meta = {
  title: 'Studio/Books/Recent references',
  id: 'pages-studio-reference-recent',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Leave Night 19 unfinished. Open Reference and look for the second “bank” in The crossing. Another author corrects that save. On the next page open a different chapter with the same name. Use Recent to return to the second bank and Versions to compare the new date.',
      },
    },
  },
} satisfies Meta;
export default meta;

const path = bookPath + '&manuscript=0192f3a0-6c1e-7b2a-9d4e-000000000319';
const book = prepareManuscript('returning-author');

function twoCrossings() {
  const release = book();
  const { listDocuments, readDocument } = manuscriptNative;
  let other: ManuscriptItem | undefined;
  let pending = true;
  // The fixture saves all these chapters in the same second. Put the bus chapter
  // on the far side of the page boundary, leaving the ferry on the first page.
  const list: typeof listDocuments = async (data, signal) => {
    const result = await listDocuments(data, signal);
    if (!result.ok) return result;
    const { items, nextCursor } = result.value;
    if (!data.cursor) other = items.find((item) => item.documentId.endsWith('0330'));
    return {
      ok: true,
      value: { items: data.cursor && other ? [other, ...items] : items.filter((item) => item !== other), nextCursor },
    };
  };
  const read: typeof readDocument = async (data, signal) => {
    const result = await readDocument(data, signal);
    if (pending && result.ok && data.revisionId && data.documentId.endsWith('0331')) {
      pending = false;
      const { title, revisionId, licence, subjectIds, documentId, catalogueId } = result.value;
      const saved = await manuscriptNative.reviseDocument(
        {
          catalogueId,
          documentId,
          expectedViewer: data.expectedViewer,
          locale: data.locale,
          expectedRevisionId: revisionId,
          idempotencyKey: crypto.randomUUID(),
          body: {
            title,
            licence,
            subjectIds,
            body: fromMarkdown(
              'From the **far bank** Mara checked the return ticket again. It was dated Friday, not tomorrow.',
            ),
          },
        },
        signal,
        'fixture',
      );
      if (!saved.ok && !signal.aborted) throw new Error('Could not prepare the later ferry revision');
    }
    return result;
  };
  manuscriptNative.listDocuments = list;
  manuscriptNative.readDocument = read;
  return () => {
    if (manuscriptNative.listDocuments === list) manuscriptNative.listDocuments = listDocuments;
    if (manuscriptNative.readDocument === read) manuscriptNative.readDocument = readDocument;
    release();
  };
}

export const ChangedDate: StoryObj<typeof meta> = {
  render: () => <PageStory {...manuscriptPreview} path={path} prepareFixture={twoCrossings} />,
};
