import {
  blogThemePresets,
  type BlogComment,
  type PageQuery,
  type PageResultFor,
  type PublishedArticle,
  type PublisherPage,
} from '@rezics/blog';
import type { BlogClient } from '@rezics/client/blog';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { PatternStory } from '../../stories/page';
import { BlogReader } from './reader';

const id = (n: number) => '01940000-0000-7000-8000-' + String(n).padStart(12, '0');
const publisher: PublisherPage = {
  id: id(1),
  versionId: id(2),
  name: 'The Tide Book',
  language: 'en',
  description: 'A field journal from the north coast. Notes on the plants, birds and people of the intertidal zone.',
  blogEnabled: true,
  commentsEnabled: true,
  visibility: 'public',
  theme: blogThemePresets.journal,
  classification: {
    revision: 1,
    fields: [
      {
        id: id(3),
        name: 'Field notes',
        maximum: 2,
        required: false,
        options: [
          { id: id(4), label: 'Habitats', managerOnly: false },
          { id: id(5), label: 'Rock pools', managerOnly: false, parentId: id(4) },
          { id: id(6), label: 'Birds', managerOnly: false },
        ],
      },
    ],
  },
};
const article: PublishedArticle = {
  articleId: id(7),
  revisionId: id(8),
  pageId: id(1),
  authorId: id(9),
  byline: 'Robin Park',
  language: 'en',
  slug: 'ebb',
  title: 'The last pool before low water',
  summary: 'A morning spent measuring the distance between a tide mark and a small, resilient forest.',
  kind: 'article',
  publishedAt: '2026-03-21T16:00:00.000Z',
  updatedAt: '2026-03-21T16:00:00.000Z',
  visibility: 'public',
  filing: { policyRevision: 1, choices: [id(5)] },
  commentsEnabled: true,
  licence: 'CC BY 4.0',
  subjectIds: [],
  body: {
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        'The old boat ramp ends at a ledge of black basalt. At seven this morning, a single finger of water still reached across it.',
        'I set my notebook on the dry steps and waited for the ledge to clear. A patch of bladderwrack rose and sank with each wave. By the time I started the survey, the whole bed lay still.',
        'Three metres below the chalk line we found a patch of young kelp where the winter storms had scoured the rock bare.',
      ].map((text, i) => ({ type: 'paragraph', attrs: { id: id(10 + i) }, content: [{ type: 'text', text }] })),
    },
  },
};

function storyApi(member: boolean): BlogClient {
  const rows: BlogComment[] = [
    'Did the winter storms change the depth of the pool?',
    'The inlet is narrower now. The marker on the west wall is still visible.',
    'We counted six oystercatchers from the path yesterday.',
    'What time was low water on the day of the survey?',
    'I saw the same kelp beds south of the jetty.',
    'The ledge was still under water on Tuesday at eight.',
    'Do you record water temperature at each visit?',
    'I have a photograph of this site from our spring outing in 2003.',
    'The north wall is covered in limpets this year.',
    'Is there a second inlet closer to the boat ramp?',
    'I remember the ledge being almost bare in January.',
    'Our class will be there next Wednesday.',
    'Can you share the transect map in the next field note?',
  ].map((body, i) => ({
    id: id(40 + i),
    articleId: article.articleId,
    authorId: id(20 + (i % 3)),
    authorName: ['Taylor Green', 'Ari Liu', 'P. Stone'][i % 3]!,
    body,
    parentId: null,
    state: 'visible',
    canRemove: member,
    canModerate: member,
    createdAt: new Date(Date.parse(article.publishedAt) + (15 - i) * 3600000).toISOString(),
  }));
  let following = false;
  let subscribed = false;
  return {
    async read<Q extends PageQuery>(query: Q) {
      if (query.op === 'relationship') return { op: 'relationship', following, subscribed } as PageResultFor<Q['op']>;
      if (query.op !== 'comments') throw Error('Unknown visit');
      if (!query.cursor && !query.startAt)
        return {
          op: 'comments',
          items: [],
          next: '0',
          canComment: member,
        } as PageResultFor<Q['op']>;
      const offset = query.cursor
        ? Number(query.cursor)
        : query.startAt
          ? rows.findIndex((row) => row.id === query.startAt)
          : 0;
      if (offset < 0) throw Object.assign(new Error('Unavailable'), { status: 404 });
      const end = offset + Number(query.limit);
      return {
        op: 'comments',
        items: rows.slice(offset, end),
        next: rows.length > end ? String(end) : null,
        canComment: member,
      } as PageResultFor<Q['op']>;
    },
    async setFollow(_accountId, pageId, follow, subscribe) {
      if (!member) throw Error('Signed out');
      following = follow;
      subscribed = subscribe;
      return { pageId };
    },
    async change(accountId, command) {
      if (!member) throw Error('Signed out');
      const pageId = publisher.id;
      if (command.op === 'moderate') {
        rows.splice(
          rows.findIndex((x) => x.id === command.commentId),
          1,
        );
        return { pageId, commentId: command.commentId };
      }
      if (command.op !== 'comment') throw Error('Unexpected action');
      const parent = rows.find((row) => row.id === command.parentId);
      const commentId = crypto.randomUUID();
      rows.unshift({
        id: commentId,
        articleId: article.articleId,
        authorId: accountId,
        authorName: 'Robin Park',
        createdAt: new Date().toISOString(),
        parentId: parent?.id ?? null,
        body: command.body,
        ...(parent && { parentPreview: { authorName: parent.authorName, body: parent.body.slice(0, 180) } }),
        state: 'visible',
        canRemove: true,
        canModerate: true,
      });
      return { pageId, commentId };
    },
  };
}

function Visit({
  member = false,
  archive = false,
  standalone = false,
}: {
  member?: boolean;
  archive?: boolean;
  standalone?: boolean;
}) {
  const [cursor, move] = useState<string | null>(null);
  const api = useMemo(() => storyApi(member), [member]);
  const page = { ...publisher, blogEnabled: !standalone };
  return (
    <PatternStory visitor={member ? 'Signed In' : 'Signed Out'}>
      <main>
        <BlogReader
          api={api}
          subject={member ? id(9) : null}
          state={member ? 'signed-in' : 'signed-out'}
          locale={getLocale()}
          visit={standalone ? 'page' : 'blog'}
          search={archive ? { kind: 'article', filters: id(5), ...(cursor && { cursor }) } : {}}
          {...(archive && {
            listingRoute: {
              owner: 'archive',
              move: (href: string) => move(new URL(href, 'https://example.test').searchParams.get('cursor')),
            },
          })}
          data={
            archive || standalone
              ? {
                  op: 'entries',
                  stamp: 'abc',
                  page,
                  items:
                    archive && (!cursor || cursor === 'gap')
                      ? []
                      : cursor === 'second'
                        ? [{ ...article, articleId: id(39), title: 'Before the tide returns', slug: 'before' }]
                        : [article],
                  next: !archive
                    ? 'page2'
                    : !cursor
                      ? 'first'
                      : cursor === 'first'
                        ? 'gap'
                        : cursor === 'gap'
                          ? 'second'
                          : null,
                }
              : { op: 'entry', stamp: 'abc', page, article }
          }
        />
      </main>
    </PatternStory>
  );
}
const meta = { title: 'Blog/Reader', component: Visit, parameters: { layout: 'fullscreen' } } satisfies Meta<
  typeof Visit
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Article: Story = {};
export const Discussion: Story = { args: { member: true } };
export const Archive: Story = { args: { archive: true } };
export const Page: Story = { args: { standalone: true } };
