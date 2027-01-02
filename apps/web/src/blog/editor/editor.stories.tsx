import {
  defaultBlogTheme,
  type ManagedArticle,
  type ManagedPage,
  type PageQuery,
  type PageReceipt,
  type PageResult,
  type PageResultFor,
} from '@rezics/blog';
import { BlogClientError, type BlogClient } from '@rezics/client/blog';
import { fromMarkdown } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { AppShell } from '../../shell/shell';
import { PatternStory } from '../../stories/page';
import { BlogEditor } from './index';

const meta = {
  title: 'Blog/Article editor',
  id: 'patterns-blog-editor',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const id = (n: number) => '0197ac30-26e1-72a7-9b6d-' + String(n).padStart(12, '0');
const page: ManagedPage = {
  id: id(1),
  ownerId: id(2),
  role: 'owner',
  grants: [],
  versionId: id(3),
  name: 'Common Ground',
  description: 'The people who keep the city growing.',
  language: 'en',
  visibility: 'public',
  commentsEnabled: true,
  blogEnabled: true,
  theme: defaultBlogTheme,
  classification: {
    revision: 1,
    fields: [
      {
        id: id(4),
        name: 'Section',
        required: true,
        maximum: 1,
        options: [
          { id: id(5), label: 'Field notes', managerOnly: false },
          { id: id(6), label: 'Interviews', managerOnly: false },
        ],
      },
    ],
  },
};
const articleId = id(7);
const saved = (index: number): Pick<PageResultFor<'draft'>, 'draft' | 'revision'> => {
  const createdAt = new Date(Date.UTC(2026, 11, 20 - index, 8, 15)).toISOString();
  const title = index > 9 ? 'The old seed library' : 'Who keeps the seed library growing?';
  return {
    revision: { title, editorId: id(2), createdAt, revisionId: id(index + 100) },
    draft: {
      title,
      summary: 'A Saturday morning at the smallest library in the city.',
      byline: 'Rae Zhang',
      licence: 'CC-BY-4.0',
      commentsEnabled: true,
      subjectIds: [],
      filing: { policyRevision: 1, choices: [id(5)] },
      body: fromMarkdown(
        index > 9
          ? 'The drawers were still empty when the first gardener arrived.'
          : 'At eight on Saturday morning, someone left a paper bag of marigold heads on the library steps. By noon, a dozen small envelopes were filed under **M**.\n\n## A catalogue of small things\n\nWhere a card once held the name of a book, it now holds a planting date, a patch of sunlight and the name of the gardener who saved the seed.\n\n“Take what you need,” the pencilled sign reads. “Bring back what grows.”',
      ),
    },
  };
};
type Visit = 'correction' | 'author' | 'interrupted' | 'conflict' | 'addressTaken';
function fixture(visit: Visit): BlogClient {
  const entries = Array.from({ length: 11 }, (_, i) => saved(i));
  const first = entries[0]!;
  let changed = visit === 'conflict';
  let replay: { key: string; receipt: PageReceipt } | null = null;
  let interrupted = visit === 'interrupted';
  const article: ManagedArticle = {
    ...first.draft,
    articleId,
    pageId: page.id,
    authorId: page.ownerId,
    kind: 'article',
    language: 'en',
    slug: 'seed-library',
    updatedAt: first.revision.createdAt,
    headRevisionId: first.revision.revisionId,
    versionId: id(8),
    current: { revisionId: id(110), visibility: 'public', publishedAt: '2026-12-17T08:15:00.000Z' },
    scheduled: { revisionId: id(101), visibility: 'unlisted', publishedAt: '2030-03-20T13:00:00.000Z' },
  };
  function append(draft: PageResultFor<'draft'>['draft'], createdAt: string) {
    article.headRevisionId = crypto.randomUUID();
    article.title = draft.title;
    entries.unshift({
      draft,
      revision: { editorId: page.ownerId, createdAt, revisionId: article.headRevisionId, title: draft.title },
    });
  }
  function read(input: PageQuery): PageResult {
    const { op } = input;
    switch (op) {
      case 'manage':
        return { op, page: visit === 'author' ? { ...page, role: 'author' } : page };
      case 'draft':
        return {
          op,
          article: { ...article },
          ...entries.find((row) => row.revision.revisionId === (input.revisionId ?? article.headRevisionId))!,
        };
      case 'revisions': {
        const start = Number(input.cursor ?? 0);
        const end = start + Number(input.limit);
        return {
          op,
          items: entries.slice(start, end).map((row) => row.revision),
          next: end < entries.length ? String(end) : null,
        };
      }
      default:
        throw new Error('Unknown editor fixture read');
    }
  }
  return {
    async setFollow() {
      throw new Error('Followers are outside this editor fixture');
    },
    async read<Q extends PageQuery>(query: Q) {
      return read(query) as PageResultFor<Q['op']>;
    },
    async change(_, command, key) {
      if (visit === 'addressTaken' && command.op === 'createArticle')
        throw new BlogClientError({ kind: 'http', status: 412, retryAfter: null });
      if (replay?.key === key) return replay.receipt;
      const now = new Date().toISOString();
      if (changed) {
        changed = false;
        append({ ...first.draft, title: 'A new home for the seed library' }, now);
        article.versionId = crypto.randomUUID();
      }
      if (!('expectedVersionId' in command) || command.expectedVersionId !== article.versionId)
        throw new BlogClientError({ kind: 'http', status: 412, retryAfter: null });
      if (command.op === 'saveArticle') {
        append(command.draft, now);
      } else if (command.op === 'publish') {
        const release = {
          revisionId: command.revisionId,
          visibility: command.visibility,
          publishedAt: command.publishAt ?? now,
        };
        article.scheduled = command.publishAt ? release : null;
        if (!command.publishAt) article.current = release;
      } else if (command.op === 'withdraw' || command.op === 'cancelSchedule') {
        article.scheduled = null;
        if (command.op === 'withdraw') article.current = null;
      } else throw new Error('Unknown editor fixture write');
      article.versionId = crypto.randomUUID();
      const revisionId = command.op === 'publish' ? command.revisionId : article.headRevisionId;
      const receipt = { pageId: page.id, articleId, revisionId, versionId: article.versionId };
      if (interrupted) {
        interrupted = false;
        replay = { key, receipt };
        throw new BlogClientError({ kind: 'transport', status: null, retryAfter: null });
      }
      return receipt;
    },
  };
}

function Example({ visit }: { visit: Visit }) {
  const [api] = useState(() => fixture(visit));
  const creating = visit === 'addressTaken';
  return (
    <PatternStory
      visitor="Signed In"
      accountId={page.ownerId}
      path={'/my/pages/' + page.id + (creating ? '/new?kind=page' : '/edit/' + articleId)}
    >
      <AppShell>
        <BlogEditor
          pageId={page.id}
          {...(creating ? { kind: 'page' as const } : { articleId })}
          locale={getLocale()}
          subject={page.ownerId}
          api={api}
        />
      </AppShell>
    </PatternStory>
  );
}
export const Correction: Story = { render: () => <Example visit="correction" /> };
export const Writer: Story = { render: () => <Example visit="author" /> };
export const LostResponse: Story = { render: () => <Example visit="interrupted" /> };
export const ConcurrentEdit: Story = { render: () => <Example visit="conflict" /> };
export const AddressTaken: Story = { render: () => <Example visit="addressTaken" /> };
