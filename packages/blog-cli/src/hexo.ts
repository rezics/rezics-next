import { lstatSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { isArticleSlug, type PageClassification } from '@rezics/blog';
import { classification, filing, headers, selections } from './classification.ts';
import { projection } from './documents.ts';
import {
  digest,
  directory,
  filename,
  frontmatter,
  markdown,
  read,
  save,
  slugs,
  snapshot,
  source,
  type Metadata,
} from './project.ts';

function* files(dir: string): Generator<string> {
  if (!lstatSync(dir).isDirectory()) throw new Error(`Choose an ordinary Hexo source directory at ${dir}.`);
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, file.name);
    if (file.isDirectory() && !file.name.startsWith('.')) yield* files(path);
    if (file.isFile() && /\.(?:md|mdown|markdown)$/i.test(file.name)) yield path;
  }
}

function labels(data: unknown): string[] {
  if (data == null) return [];
  const input: unknown[] = Array.isArray(data) ? data.flat() : [data];
  if (!input.every((value) => typeof value === 'string')) throw new Error('Expected a label or an array of labels.');
  return [...new Set(input.map((label) => label.trim().normalize('NFC')))];
}

/** Hexo's flat list denotes a single branch. In a nested list each item denotes one branch. */
export function hexoPaths(value: unknown): string[][] {
  if (value == null || (Array.isArray(value) && !value.length)) return [];
  const items = Array.isArray(value) ? value : [value];
  const branches: unknown[] = items.some(Array.isArray) ? items : [items];
  return branches.map((branch) => {
    const path: unknown[] = Array.isArray(branch) ? branch : [branch];
    if (!path.length || !path.every((label) => typeof label === 'string' && label.trim()))
      throw new Error('Each Hexo category needs a non-empty path of labels.');
    return path.map((label) => (label as string).trim().normalize('NFC'));
  });
}

function instant(value: unknown, path: string) {
  if (value == null) return lstatSync(path).mtime.toISOString();
  if (typeof value !== 'string') throw new Error(`Check date in ${path}.`);
  const text = value.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
  const date = new Date(/T/.test(text) && !/(Z|[+-]\d\d:?\d\d)$/i.test(text) ? text + 'Z' : text);
  if (!Number.isFinite(date.getTime())) throw new Error(`Check date in ${path}.`);
  return date.toISOString();
}

function convert(path: string, root: string, language: string, warn = false) {
  const raw = read(path)!;

  const stem = basename(path, extname(path));
  const group = relative(root, path).split(/[\\/]/)[0];
  const post = group === '_posts' || group === '_drafts';
  if (!post && !/^---[ \t]*\r?\n/.test(raw)) return;
  const { data, content } = frontmatter(raw);
  const page = data.layout === 'page' || (!post && stem === 'index');
  if (!post && !page) return;
  const name = page && stem === 'index' ? basename(dirname(path)) : stem;
  const slugText = typeof data.slug === 'string' ? data.slug : name;
  const candidate = slugText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const slug = isArticleSlug(candidate) ? candidate : 'entry-' + digest(relative(root, path)).slice(0, 16);
  if (warn && content.includes('{%')) console.warn(`Convert Hexo tags in ${path} to CommonMark before publication.`);
  const meta: Metadata = {
    title: typeof data.title === 'string' ? data.title : name,
    kind: page ? 'page' : 'article',
    date: instant(data.date, path),
    draft: true,
    language: typeof data.lang === 'string' ? data.lang : language,
    categoryPaths: hexoPaths(data.categories ?? data.category),
    tags: labels(data.tags ?? data.tag),
    series: labels(data.series),
    comments: data.comments !== false,
    ...(data.originalDate === null && { originalDate: null }),
    ...(typeof data.author === 'string' && { byline: data.author }),
    ...(typeof data.description === 'string' && { summary: data.description }),
    ...(typeof data.cover === 'string' && { coverUrl: data.cover }),
    ...(typeof data.licence === 'string' && { licence: data.licence }),
    ...(data.subjectIds !== undefined && { subjectIds: labels(data.subjectIds) }),
    ...(data.fields !== undefined && { fields: data.fields as Record<string, string[]> }),
  };
  return { path: filename(slug), text: markdown(meta, content), meta };
}

export function importHexo(root: string, language: string) {
  const pending = new Map<string, { source: string; hash: string }>();
  function* proposed() {
    yield* headers();
    for (const path of files(root)) {
      const item = convert(path, root, language, true);
      if (!item) continue;
      const existing = read(item.path);
      if (existing === item.text) continue;
      if (existing !== undefined || pending.has(item.path))
        throw new Error(`Choose a distinct slug for ${path}. Destination ${item.path} is already taken.`);
      pending.set(item.path, { source: path, hash: digest(item.text) });
      yield item.meta;
    }
  }
  // Check every path first. A conflicting branch in the last post must not half-import the tree.
  classification(proposed());
  for (const [destination, { source: path, hash }] of pending) {
    const item = convert(path, root, language);
    if (!item || item.path !== destination || digest(item.text) !== hash)
      throw new Error(`${path} changed while importing. Review the source and retry.`);
    save(destination, item.text);
    console.log(path, '→', destination);
  }
  console.log(`Imported ${pending.size} draft(s). Originals remain in ${root}.`);
}

export function hexoHeader(slug: string, meta: Metadata, policy: PageClassification) {
  const { kind, draft, title, language, summary, comments, byline, coverUrl, date, licence, subjectIds, originalDate } =
    meta;
  const {
    categoryPaths,
    fields: { Tags, Series, ...fields },
  } = selections(policy, filing(policy, meta));
  return {
    date,
    fields,
    categories: categoryPaths ?? [],
    tags: Tags ?? [],
    series: Series ?? [],
    slug,
    title,
    lang: language,
    published: !draft,
    layout: kind === 'page' ? 'page' : 'post',
    ...(licence !== undefined && { licence }),
    ...(subjectIds !== undefined && { subjectIds }),
    ...(originalDate === null && { originalDate }),
    ...(summary !== undefined && { description: summary }),
    ...(comments !== undefined && { comments }),
    ...(byline !== undefined && { author: byline }),
    ...(coverUrl !== undefined && { cover: coverUrl }),
  };
}

export function exportHexo(root: string) {
  const policy = classification(headers());
  directory(root);
  for (const slug of slugs()) {
    const item = source(slug);
    const { kind, draft, format } = item.meta;
    const body = format === 'document' ? projection(snapshot(item)) : item.content;
    if (body === undefined) throw new Error(`Cannot export ${slug} to Markdown without losing document features.`);
    const dir = join(root, kind === 'page' ? slug : draft ? '_drafts' : '_posts');
    directory(dir);
    const path = join(dir, kind === 'page' ? 'index.md' : slug + '.md');
    const header = hexoHeader(slug, item.meta, policy);
    const text = `---\n${Bun.YAML.stringify(header, null, 2).trimEnd()}\n---\n${body}`;
    if (read(path) !== text) save(path, text);
    console.log(path);
  }
}
