import { chooseSelectOptionByName } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  argumentBlock,
  conflictingSourcesFixture,
  knowledgePublicDocumentFixture,
} from '../../../kernel/fake/knowledge-public-document';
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
    await chooseSelectOptionByName(select, '1. ' + knowledgePublicationText);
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

const conflicting = conflictingSourcesFixture();
export const ConflictingSources: Story = {
  tags: ['!interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'Inspect the second source twice to see it withdrawn. Read again checks the same analysis after the source returns.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={livePath} prepareFixture={conflicting.prepare} />,
};

const recovery = conflictingSourcesFixture();
export const RecoverCitedSource: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${exactPath}&blockId=${argumentBlock}&returnTo=${encodeURIComponent(sharedVisit())}`}
      prepareFixture={recovery.prepare}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const markerName = `${m.knowledge_reference_title()} 2`;
    const marker = await main.findByRole('button', { name: markerName });
    marker.focus();
    await userEvent.keyboard('{Enter}');
    const row = main.getAllByRole('listitem').find((item) => item.contains(marker.ownerDocument.activeElement))!;
    const inspect = within(row).getByRole('button', { name: m.knowledge_reference_inspect() });
    const cited = `[2] ${m.knowledge_reference_role_cites()} · ${m.knowledge_reference_exact()} · ${m.knowledge_public_compare_passage()}`;
    await expect(inspect).toHaveAccessibleDescription(cited);
    await expect(recovery.reports).toHaveLength(0);
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const inspection = within(await main.findByRole('region', { name: m.knowledge_reference_inspect() }));
    await userEvent.click(await inspection.findByRole('button', { name: m.knowledge_reference_jump() }));
    await expect(inspection.getByText(/Ana Bell translated/)).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(inspect).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const retry = await main.findByRole('button', { name: m.knowledge_retry() });
    const unavailable = retry.closest('li');
    if (!unavailable) throw new Error('Read again must stay on the unavailable citation.');
    await expect(unavailable).toHaveFocus();
    await expect(within(unavailable).queryByRole('link')).toBeNull();
    await expect(within(unavailable).queryByText(m.knowledge_reference_details())).toBeNull();
    await expect(main.getAllByRole('link', { name: /Translation notes/ })).toHaveLength(1);
    await userEvent.click(retry);
    const restored = (await main.findByRole('link', { name: /Translation notes/, description: cited })).closest('li')!;
    await expect(restored).toHaveFocus();
    await expect(recovery.reports).toHaveLength(2);
    await expect(recovery.reads).toEqual(
      Array.from({ length: 3 }, () => ({ revisionId: knowledgeRevisionId, authorized: false, status: 200 })),
    );
    await expect(main.getByRole('link', { name: m.knowledge_discovery_return() })).toHaveAttribute(
      'href',
      sharedVisit(),
    );
    await userEvent.click(within(restored).getByRole('button', { name: m.knowledge_reference_return_passage() }));
    await expect(main.getByRole('button', { name: markerName })).toHaveFocus();
  },
};
