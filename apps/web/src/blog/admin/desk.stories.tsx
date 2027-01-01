import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  defaultBlogTheme,
  type ManagedArticle,
  type ManagedPage,
  type PageQuery,
  type PageResult,
  type PageResultFor,
} from '@rezics/blog';
import { BlogClientError, type BlogClient } from '@rezics/client/blog';
import { fromPlainText } from '@rezics/document';
import { useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { AppShell } from '../../shell/shell';
import { PatternStory } from '../../stories/page';
import { BlogDesk, PageDesk } from './index';

const meta = {
  title: 'Blog/Publishing desk',
  id: 'patterns-blog-desk',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = (n: number) => '0197ac30-26e1-72a7-9b6d-' + String(n).padStart(12, '0');
const page: ManagedPage = {
  name: 'Common Ground',
  description: 'The people who keep the city growing.',
  language: 'en',
  visibility: 'public',
  blogEnabled: true,
  commentsEnabled: true,
  id: id(1),
  versionId: id(2),
  ownerId: id(3),
  role: 'owner',
  theme: defaultBlogTheme,
  classification: { fields: [], revision: 0 },
  grants: [
    { accountId: id(4), role: 'editor' },
    { accountId: id(5), role: 'designer' },
  ],
};
const titles = [
  'A roof garden, one flight above the 8:15 train',
  'The fruit trees that belong to everyone',
  'About Common Ground',
  'Five neighbours on starting a seed library',
  'Waiting for the last frost',
  'A roof garden, one flight above the 8:15 train',
  'What we learn from the first rain',
  'Notes from the potting shed',
  'Watering the old orchard',
  'A map of secret gardens',
  'Growing on a borrowed balcony',
  'Growing basil in winter',
  'Wind tunnels and raised beds',
  'The first lettuce harvest',
  'Compost in a small kitchen',
  'The garden behind the pharmacy',
  'The plum tree in the schoolyard',
  'A quiet morning',
  'A field guide to urban bees',
  'What is blooming in February?',
  'The city’s oldest cherry tree',
];
const articles = titles.map((title, index): ManagedArticle => {
  const updatedAt = new Date(Date.UTC(2026, 11, 21 - index, 12)).toISOString();
  const revisionId = id(index + 50);
  return {
    articleId: id(index + 20),
    headRevisionId: index === 2 ? id(200) : revisionId,
    versionId: id(index + 100),
    pageId: page.id,
    kind: index === 2 ? 'page' : 'article',
    language: page.language,
    slug: 'garden-' + (index + 1),
    title,
    summary: '',
    authorId: page.ownerId,
    commentsEnabled: true,
    updatedAt,
    filing: { choices: [], policyRevision: 0 },
    scheduled: index === 1 ? { revisionId, visibility: 'public', publishedAt: '2027-01-01T12:00:00.000Z' } : null,
    current: index < 2 ? null : { revisionId, visibility: 'public', publishedAt: updatedAt },
  };
});

function fixture(changed = false): BlogClient {
  const section = {
    id: id(80),
    name: 'Section',
    required: false,
    maximum: 1,
    options: [{ id: id(81), label: 'Gardens', managerOnly: false }],
  };
  let site = changed ? { ...page, classification: { revision: 1, fields: [section] } } : page;
  const trash = new Set<string>();
  const following = new Map([[site.id, true]]);
  function read(input: PageQuery): PageResult {
    const { op } = input;
    switch (op) {
      case 'mine':
        if (!input.cursor) return { op, items: [], next: 'after-retired-grants' };
        if (input.cursor !== 'after-retired-grants') throw new Error('Unexpected Page cursor');
        return { op, items: [site, { ...site, id: id(14), role: 'author', blogEnabled: false }], next: null };
      case 'following':
        return {
          op,
          items: following.has(site.id) ? [{ ...site, subscribed: !!following.get(site.id), latest: null }] : [],
          next: null,
        };
      case 'manage':
        return { op, page: site };
      case 'articles': {
        const offset = Number(input.cursor ?? 0);
        const limit = Number(input.limit);
        const matches = articles.filter(
          (item) =>
            trash.has(item.articleId) === !!input.deleted &&
            (!input.kind || input.kind === item.kind) &&
            (!input.status ||
              (input.status === 'changes'
                ? item.current && item.current.revisionId !== item.headRevisionId
                : input.status === 'draft'
                  ? !item.current && !item.scheduled
                  : input.status === 'published'
                    ? item.current
                    : item.scheduled)) &&
            (!input.query || (item.title + item.slug).toLowerCase().includes(input.query.toLowerCase())),
        );
        return {
          op,
          items: matches.slice(offset, offset + limit),
          next: offset + limit < matches.length ? String(offset + limit) : null,
        };
      }
      case 'analytics':
        return { op, followers: 529, subscribers: 116, comments: 831 };
      case 'moderation':
        return { op, items: [], next: null };
      case 'entries':
      case 'entry': {
        const items = articles.slice(3, 6).map((article) => ({ ...article, ...article.current! }));
        const common = { page: site, stamp: '1' };
        return op === 'entries'
          ? { ...common, op, items, next: null }
          : {
              ...common,
              op,
              article: {
                ...items[0]!,
                licence: 'CC BY',
                subjectIds: [],
                body: fromPlainText('The new seed library was already full by August.'),
              },
            };
      }
      default:
        throw new Error('Unsupported story read');
    }
  }
  return {
    async read<Q extends PageQuery>(input: Q) {
      return read(input) as PageResultFor<Q['op']>;
    },
    async setFollow(_, pageId, follow, subscribed) {
      if (follow) following.set(pageId, subscribed);
      else following.delete(pageId);
      return { pageId };
    },
    async change(_, command) {
      if (changed) {
        changed = false;
        site = {
          ...site,
          versionId: id(82),
          description: 'A neighbourhood garden journal.',
          theme: { ...site.theme, accent: '#3a6755' },
          classification: {
            revision: 2,
            fields: [
              { ...section, options: [...section.options, { id: id(83), label: 'Members only', managerOnly: true }] },
              { ...section, id: id(84), name: 'Region', options: [{ id: id(85), label: 'North', managerOnly: false }] },
            ],
          },
        };
        throw new BlogClientError({ kind: 'http', status: 412, retryAfter: null });
      }
      if (
        ('expectedVersionId' in command &&
          ['setTheme', 'setTeam', 'updatePage'].includes(command.op) &&
          command.expectedVersionId !== site.versionId) ||
        (command.op === 'setFields' && command.policy.revision !== site.classification.revision)
      )
        throw new BlogClientError({ kind: 'http', status: 412, retryAfter: null });
      switch (command.op) {
        case 'setTheme':
          site = { ...site, theme: command.theme };
          break;
        case 'setFields':
          site = { ...site, classification: { ...command.policy, revision: command.policy.revision + 1 } };
          break;
        case 'setTeam':
          site = { ...site, grants: command.grants };
          break;
        case 'updatePage':
          site = { ...site, ...command.settings };
          break;
        case 'trashArticle':
          trash.add(command.articleId);
          break;
        case 'restoreArticle':
          trash.delete(command.articleId);
          break;
        default:
          throw new Error('Unsupported story write');
      }
      site = { ...site, versionId: crypto.randomUUID() };
      return { pageId: site.id, versionId: site.versionId };
    },
  };
}

function Desk({ section, changed }: { section: string; changed?: boolean }) {
  const [api] = useState(() => fixture(changed));
  const owner = { api, subject: page.ownerId, locale: getLocale() };
  return (
    <PatternStory visitor="Signed In" path="/my/pages">
      <AppShell>
        {section === 'create' ? (
          <BlogDesk {...owner} create="blog" />
        ) : section === 'mine' ? (
          <BlogDesk {...owner} />
        ) : (
          <PageDesk {...owner} pageId={page.id} initialSection={section} />
        )}
      </AppShell>
    </PatternStory>
  );
}

export const ChangedCategories: Story = { render: () => <Desk section="fields" changed /> };
export const ChangedAppearance: Story = { render: () => <Desk section="appearance" changed /> };
export const ChangedSettings: Story = { render: () => <Desk section="settings" changed /> };
export const Inventory: Story = { render: () => <Desk section="articles" /> };
export const StartBlog: Story = { render: () => <Desk section="create" /> };
export const Team: Story = { render: () => <Desk section="team" /> };
export const SameName: Story = { render: () => <Desk section="mine" /> };
