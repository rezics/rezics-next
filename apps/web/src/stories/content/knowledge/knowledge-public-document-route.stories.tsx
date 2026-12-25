import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { knowledgePublicDocumentFixture } from '../../../kernel/fake/knowledge-public-document';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import {
  knowledgeDocumentId,
  knowledgePublicationId,
  knowledgePublicationText,
  knowledgeRevisionId,
  knowledgeSharedSubjectId,
  knowledgeSourceSha256,
  knowledgeTitle,
} from './knowledge-document-fixtures';

const meta = {
  title: 'Content/Knowledge/Installed Public Document',
  id: 'pages-knowledge-public-document-route',
  tags: ['interaction'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const livePath = `/knowledge/documents/${knowledgeDocumentId}`;
const exactSearch = new URLSearchParams({
  revisionId: knowledgeRevisionId,
  sha256: knowledgeSourceSha256,
  publicationId: knowledgePublicationId,
});
const exactPath = `${livePath}?${exactSearch}`;
const live = knowledgePublicDocumentFixture();
const withdrawn = knowledgePublicDocumentFixture(true);

export const SignInToExactPublication: Story = {
  render: () => <PageStory visitor="Signed Out" path={livePath} prepareFixture={live.prepare} />,
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByRole('heading', { level: 1, name: knowledgeTitle })).toBeVisible();
    await expect(main.getByText(m.knowledge_live_kind())).toBeVisible();
    await expect(main.getByText(knowledgePublicationText)).toBeVisible();
    const reuse = within(await main.findByRole('region', { name: m.knowledge_transfer_heading() }));
    const signIn = await reuse.findByRole<HTMLAnchorElement>('link', { name: m.knowledge_transfer_copy() });

    // Observe the real link activation at the Website boundary inside the Storybook iframe.
    const attempts: string[] = [];
    const capture = (event: MouseEvent) => {
      event.preventDefault();
      attempts.push(signIn.href);
    };
    signIn.addEventListener('click', capture);
    try {
      await userEvent.click(signIn);
    } finally {
      signIn.removeEventListener('click', capture);
    }
    await expect(attempts).toHaveLength(1);
    const target = new URL(attempts[0]!);
    await expect(target.origin).toBe(window.location.origin);
    await expect(target.pathname).toBe('/auth/sign-in');
    await expect(target.searchParams.getAll('return_to')).toEqual([`/${getLocale()}${exactPath}`]);
    await expect(live.reads).toContainEqual({ revisionId: null, authorized: false, status: 200 });
  },
};

const sharedVisit = () => `/${getLocale()}/subjects/${knowledgeSharedSubjectId}/the-last-ferry`;
const associated = knowledgePublicDocumentFixture();

export const FromAnotherSubject: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${exactPath}&returnTo=${encodeURIComponent(sharedVisit())}`}
      prepareFixture={associated.prepare}
    />
  ),
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByRole('link', { name: m.knowledge_discovery_return() })).toHaveAttribute(
      'href',
      sharedVisit(),
    );
    const note = await main.findByRole<HTMLAnchorElement>('link', { name: m.knowledge_reference_note() });
    const target = new URL(new URL(note.href).searchParams.get('return_to')!, window.location.origin);
    await expect(target.pathname).toBe(`/${getLocale()}/knowledge/new`);
    await expect(target.searchParams.get('subjectId')).toBe(knowledgeSharedSubjectId);
    await expect(target.searchParams.get('citation')).toBe(`/${getLocale()}${exactPath}`);
    await expect(associated.reads).toContainEqual({ revisionId: knowledgeRevisionId, authorized: false, status: 200 });
  },
};

export const WithdrawnPublication: Story = {
  parameters: {
    admitted: [
      'knowledge_document.copy',
      'knowledge_document.private_read',
      'knowledge_notebook.outline',
      'knowledge_notebook.owned_list',
    ],
  },
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={exactPath} prepareFixture={withdrawn.prepare} />
  ),
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByText(m.knowledge_not_found())).toBeVisible();
    await expect(main.getByText(m.knowledge_exact_kind())).toBeVisible();
    await expect(main.queryByText(knowledgePublicationText)).toBeNull();
    await expect(main.queryByRole('link', { name: m.knowledge_current_open() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.knowledge_transfer_copy() })).toBeNull();
    await expect(main.queryByRole('region', { name: m.knowledge_transfer_heading() })).toBeNull();
    await expect(main.queryByRole('button', { name: m.knowledge_transfer_copy() })).toBeNull();
    await expect(main.queryByRole('button', { name: m.knowledge_citation_copy() })).toBeNull();
    await expect(withdrawn.reads).toContainEqual({ revisionId: knowledgeRevisionId, authorized: false, status: 404 });
  },
};

const passage = knowledgePublicDocumentFixture();
export const FollowGuestPassage: Story = {
  render: () => <PageStory visitor="Signed Out" path={livePath} prepareFixture={passage.prepare} />,
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await userEvent.click(await main.findByText(m.knowledge_block_citation_heading()));
    const select = await main.findByRole('combobox', { name: m.knowledge_block_citation_choose() });
    const option = within(select).getByRole('option', { name: new RegExp(knowledgePublicationText) });
    await userEvent.selectOptions(select, option);
    const link = main.getByRole<HTMLAnchorElement>('link', { name: m.knowledge_block_citation_link() });
    const url = new URL(link.href);
    const id = url.searchParams.get('blockId');
    await expect(id).toBeTruthy();
    await userEvent.click(link);
    await expect(await main.findByText(m.knowledge_exact_kind())).toBeVisible();
    await expect(await main.findByText(knowledgePublicationText)).toHaveAttribute('data-block-id', id!);
    await expect(main.getByText(knowledgePublicationText)).toHaveFocus();
    const reuse = within(await main.findByRole('region', { name: m.knowledge_transfer_heading() }));
    const signIn = await reuse.findByRole<HTMLAnchorElement>('link', { name: m.knowledge_transfer_copy() });
    await expect(new URL(signIn.href).searchParams.get('return_to')).toBe(url.pathname + url.search);
    await expect(passage.reads).toContainEqual({ revisionId: knowledgeRevisionId, authorized: false, status: 200 });
  },
};
