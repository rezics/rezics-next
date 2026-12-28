import { fromPlainText } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  knowledgeCreateSubject,
  prepareKnowledgeCreateFixture,
  prepareSavedMemoPage,
  savedMemoPath,
} from '../../../kernel/fake/knowledge-create-entry';
import { writeReference } from '../../../knowledge/reference-model';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Append from Connect',
  id: 'pages-knowledge-append-clip',
  parameters: {
    layout: 'fullscreen',
    admitted: [...knowledgeCreateAdmission, 'knowledge_document.revise', 'knowledge_notebook.metadata'],
    docs: {
      description: {
        component: 'Paste a Reading note, choose the second occurrence and review its URL and annotation. No memo access.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function article() {
  const body = structuredClone(fromPlainText('North pier\nWait for the green flag.', 'blocks'));
  const heading = body.doc.content![0]!;
  heading.type = 'heading';
  heading.attrs = { ...heading.attrs, level: 2 };
  return {
    title: 'Crossing the channel',
    ...writeReference(
      { body, references: [] },
      { id: 'tides', role: 'cites', target: { kind: 'subject', subjectId: knowledgeCreateSubject.id } },
      'Harbour tide table',
    ),
  };
}

function page(mode: 'write' | 'grant' | 'shared' | 'draft' | 'firstGrant'): Story {
  const fresh = mode === 'draft' || mode === 'firstGrant';
  const prepare = () => {
    const requests = prepareStoryServerRequests();
    const writing = fresh
      ? prepareKnowledgeCreateFixture(true, knowledgeCreateSubject.id, false, mode === 'firstGrant', 'write')
      : prepareSavedMemoPage(mode, article());
    return () => {
      writing();
      requests();
    };
  };
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={knowledgeCreateAccount}
        credentialMode="session"
        path={fresh ? `/knowledge/new?subjectId=${knowledgeCreateSubject.id}` : savedMemoPath}
        prepareFixture={prepare}
      />
    ),
  };
}
export const Saved = page('write');
export const Typed = page('draft');
export const AlreadyShared = page('shared');
export const SharedDuringSave = page('grant');
export const SharedBeforeCreation = page('firstGrant');
