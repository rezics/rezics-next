import { expect, test } from 'bun:test';
import { fromMarkdownWithTasks, serializeDocument } from '@rezics/document';
import type { ManagedArticle } from '@rezics/blog';
import { choiceStamp, classification, filing, selections } from '../src/classification.ts';
import { hexoPaths, hexoHeader } from '../src/hexo.ts';
import { compare } from '../src/sync.ts';
import { digest, frontmatter, type Source } from '../src/project.ts';
import { draft as prepareDraft, download } from '../src/documents.ts';

const articleId = crypto.randomUUID();
const revisionId = crypto.randomUUID();
const pageId = crypto.randomUUID();
const versionId = crypto.randomUUID();
const original = 'See this claim.[^1]\n\n[^1]: Supporting detail.\n';
const empty = { revision: 0, fields: [] };
const binding = {
  choices: [],
  choiceStamp: choiceStamp(empty, []),
  pageId,
  articleId,
  versionId,
  revisionId,
  language: 'en',
  kind: 'article' as const,
  digest: digest(original),
};

test('a new release can advance the saved version, but a competing edit needs conflict resolution', () => {
  const scheduled = { articleId, versionId: crypto.randomUUID(), headRevisionId: revisionId };
  const edited = { ...scheduled, headRevisionId: crypto.randomUUID() };
  const changed = original + 'Local correction.';
  expect(compare(scheduled, binding, changed, empty)).toBe('release changed');
  expect(compare(edited, binding, changed, empty)).toBe('conflict');
  expect(compare(edited, binding, original, empty)).toBe('remote changes');
  expect(compare(edited, undefined, original, empty)).toBe('collision');
});

test('keep exact Markdown on a metadata edit and fall back to the native snapshot for a new rich draft', () => {
  const policy = { fields: [], revision: 0 };
  const meta = {
    title: 'Source',
    date: '2026-01-02T00:00:00.000Z',
    language: 'en',
    kind: 'article' as const,
    draft: true,
  };
  const prior: Source = { meta, content: original, digest: binding.digest, slug: 'source' };
  const article: ManagedArticle = {
    articleId,
    versionId,
    pageId,
    authorId: null,
    headRevisionId: revisionId,
    title: 'Revised',
    slug: 'source',
    kind: 'article',
    language: 'en',
    summary: '',
    commentsEnabled: true,
    current: null,
    scheduled: null,
    updatedAt: meta.date,
    filing: { policyRevision: 0, choices: [] },
  };
  const draft = {
    title: article.title,
    body: fromMarkdownWithTasks(original).body,
    licence: 'CC-BY-4.0',
    summary: '',
    subjectIds: [],
    filing: article.filing,
    commentsEnabled: true,
  };
  const preserved = frontmatter(download(article, draft, policy, prior));
  expect(preserved.content).toBe(original);
  expect(preserved.data.title).toBe('Revised');
  const fresh = frontmatter(download(article, draft, policy));
  expect(fresh.data.format).toBe('document');
  expect(fresh.content.trim()).toBe(serializeDocument(draft.body));
});

const front = {
  title: 'Trail',
  kind: 'article' as const,
  draft: true,
  language: 'en',
  date: '2026-01-02T00:00:00.000Z',
};

test('Hexo branches bind only the direct leaf and survive Page filing, pull and export', () => {
  const categoryPaths = [['Travel', 'Coast', 'Footpaths'], ['Notes']];
  const meta = { ...front, categoryPaths: hexoPaths(categoryPaths), tags: ['Footpaths'] };
  const direct = { ...front, categories: ['Footpaths'] };
  const policy = classification([direct, meta]);
  const choices = filing(policy, meta);
  const field = policy.fields.find((f) => f.name === 'Categories')!;
  const leaf = field.options.find((o) => o.label === 'Footpaths')!;
  const coast = field.options.find((o) => o.label === 'Coast')!;
  expect(leaf.parentId).toBe(coast.id);
  expect(choices.choices).toHaveLength(3);
  expect(choices.choices).toContain(leaf.id);
  expect(choices.choices).not.toContain(coast.id);
  expect(filing(policy, direct).choices).toEqual([leaf.id]);
  const pulled = { ...front, ...selections(policy, choices) };
  const header = hexoHeader('trail', pulled, policy);
  expect(header.categories).toEqual(categoryPaths);
  expect(header.tags).toEqual(['Footpaths']);
  expect(hexoPaths(categoryPaths[0])).toEqual([categoryPaths[0]]);
});

test('conflicting labels cannot move an existing branch or reuse a retired identity', () => {
  const meta = { ...front, categoryPaths: [['Travel', 'Footpaths']] };
  const policy = classification([meta]);
  const conflict = { ...front, categoryPaths: [['Maps', 'Footpaths']] };
  expect(() => classification([conflict], policy)).toThrow('Conflicting Categories');
  expect(() => classification([meta, conflict])).toThrow('Conflicting Categories');
  const { choices } = filing(policy, meta);
  const tracked = { ...binding, choices, choiceStamp: choiceStamp(policy, choices) };
  const entry = { articleId, versionId, headRevisionId: revisionId };
  const extended = classification([{ ...front, tags: ['Notes'] }], policy);
  expect(compare(entry, tracked, original, extended)).toBe('in sync');
  expect(compare(entry, tracked, original, classification([meta]))).toBe('remote changes');
});

test('Markdown and cover retain their native image path and reject unrelated private media routes', () => {
  const path = '/media/' + crypto.randomUUID() + '/blog';
  const image = { slug: 'image', digest: '', meta: { ...front, coverUrl: path }, content: '![Map](' + path + ')' };
  const draft = prepareDraft(image, empty);
  expect(draft.coverUrl).toBe(path);
  expect(draft.body.doc.content?.some((node) => node.attrs?.src === path)).toBe(true);
  expect(() => prepareDraft({ ...image, content: image.content.replace('/blog)', '/private)') }, empty)).toThrow(
    'Blog image path',
  );
});
