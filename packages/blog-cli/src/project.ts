import {
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { type Static, type TSchema, Type as t } from 'typebox';
import { Value } from 'typebox/value';
import {
  BlogThemeSettingsSchema,
  PageSettingsSchema,
  defaultBlogTheme,
  parseBlogTheme,
  isArticleSlug,
  isBlogDate,
  isBlogLanguage,
  isBlogUrl,
  type PageSettings,
  pageClassificationLimits,
} from '@rezics/blog';
import { fromMarkdownWithTasks, parseDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';

const closed = { additionalProperties: false };
const ProjectSchema = t.Object(
  {
    siteUrl: t.String(),
    webUrl: t.String(),
    settings: PageSettingsSchema,
    theme: BlogThemeSettingsSchema,
  },
  closed,
);
export type Project = Static<typeof ProjectSchema>;

const label = t.String({ minLength: 1, maxLength: pageClassificationLimits.name });
const labels = t.Array(label, { maxItems: pageClassificationLimits.maximum });
const Header = t.Object(
  {
    title: t.String({ minLength: 1 }),
    kind: t.Union([t.Literal('article'), t.Literal('page')]),
    language: t.String({ minLength: 2 }),
    draft: t.Boolean(),
    date: t.String(),
    originalDate: t.Optional(t.Null()),
    format: t.Optional(t.Union([t.Literal('markdown'), t.Literal('document')])),
    summary: t.Optional(t.String()),
    licence: t.Optional(t.String()),
    subjectIds: t.Optional(t.Array(t.String())),
    coverUrl: t.Optional(t.String()),
    comments: t.Optional(t.Boolean()),
    byline: t.Optional(t.String()),
    categories: t.Optional(labels),
    categoryPaths: t.Optional(
      t.Array(t.Array(label, { minItems: 1, maxItems: pageClassificationLimits.options }), {
        maxItems: pageClassificationLimits.maximum,
      }),
    ),
    tags: t.Optional(labels),
    series: t.Optional(labels),
    fields: t.Optional(t.Record(t.String(), labels)),
  },
  closed,
);
export type Metadata = Static<typeof Header>;
export type Source = { slug: string; meta: Metadata; content: string; digest: string };
export const privateDir = '.rezics';
export const projectFile = 'blog.json';
export const folder = 'content';

export function checked<T extends TSchema>(schema: T, value: unknown, location: string): Static<T> {
  if (!Value.Check(schema, value)) {
    const issue = Value.Errors(schema, value)[0];
    throw new Error(`Invalid ${location} at ${issue?.instancePath || '/'} (${issue?.keyword ?? 'schema'}).`);
  }
  return value as Static<T>;
}

export function directory(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) mkdirSync(path, { mode: 0o700 });
  else if (!info.isDirectory()) throw new Error(`Expected an ordinary directory at ${path}.`);
}

export function read(path: string): string | undefined {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return;
  if (!info.isFile() || info.size > 8 * 1024 * 1024)
    throw new Error(`${path} must be an ordinary file no larger than 8 MiB.`);
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
}

export function digest(text: string) {
  return new Bun.CryptoHasher('sha256').update(text).digest('hex');
}

/** Install complete files only. A new name cannot replace another author's work. */
export function save(path: string, text: string, replace = false) {
  if (Buffer.byteLength(text) > 8 * 1024 * 1024) throw new Error(`${path} exceeds 8 MiB.`);
  const temp = join(dirname(path), '.' + crypto.randomUUID());
  writeFileSync(temp, text, { flag: 'wx', mode: 0o600 });
  try {
    if (replace) renameSync(temp, path);
    else linkSync(temp, path);
  } finally {
    if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
  }
}

export function json(value: unknown) {
  return JSON.stringify(value, null, 2) + '\n';
}

export function origin(value: string, allowPath = false) {
  const url = new URL(value);
  if (
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (!allowPath && url.pathname !== '/')
  )
    throw new Error('Use an HTTPS origin without credentials, query or fragment. HTTP is available on loopback.');
  return allowPath ? url.href : url.origin;
}

function ensurePrivateState() {
  directory(privateDir);
  const ignore = join(privateDir, '.gitignore');
  if (read(ignore) === undefined) save(ignore, '*\n');
}

export function project(): Project {
  const raw = read(projectFile);
  if (!raw) throw new Error('Run rezics-blog init in the project directory first.');
  const settings = checked(ProjectSchema, JSON.parse(raw), projectFile);
  origin(settings.siteUrl, true);
  origin(settings.webUrl);
  parseBlogTheme(settings.theme);
  const { language, avatarUrl, website, coverUrl } = settings.settings;
  if (!isBlogLanguage(language)) throw new Error('Use a BCP 47 language tag in blog.json.');
  if ([avatarUrl, website, coverUrl].some((url) => url !== undefined && !isBlogUrl(url)))
    throw new Error('Use public HTTPS URLs for Page images and website.');
  directory(folder);
  ensurePrivateState();
  return settings;
}

export function init(name: string, language: string, siteUrl: string, webUrl: string) {
  const settings: PageSettings = {
    name,
    language,
    description: '',
    blogEnabled: true,
    commentsEnabled: true,
    visibility: 'private',
  };
  const config = checked(
    ProjectSchema,
    {
      siteUrl: origin(siteUrl, true),
      webUrl: origin(webUrl),
      settings,
      theme: defaultBlogTheme,
    },
    projectFile,
  );
  directory(folder);
  ensurePrivateState();
  save(projectFile, json(config));
  if (read('.gitignore') === undefined) save('.gitignore', '.rezics/\ndist/\n.env*\n');
  else console.warn('Exclude .rezics/, dist/ and .env* from version control.');
}

export function filename(slug: string) {
  if (!isArticleSlug(slug)) throw new Error('Use a lowercase slug with letters, numbers and hyphens.');
  return join(folder, slug + '.md');
}

export function slugs() {
  return readdirSync(folder)
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.slice(0, -3))
    .sort();
}
export function frontmatter(raw: string): { data: Record<string, unknown>; content: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  if (!match || match[1]!.length > 65536)
    throw new Error('Expected a YAML header of at most 64 KiB between --- lines.');
  const data = Bun.YAML.parse(match[1]!);
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Expected a mapping in the YAML header.');
  return { data: data as Record<string, unknown>, content: raw.slice(match[0].length) };
}

export function markdown(meta: Metadata, content: string) {
  checked(Header, meta, 'front matter');
  return `---\n${Bun.YAML.stringify(meta, null, 2).trimEnd()}\n---\n${content}`;
}

export function source(slug: string): Source {
  const path = filename(slug);
  const raw = read(path);
  if (!raw) throw new Error(`No source at ${path}.`);
  const { data, content } = frontmatter(raw);
  const meta = checked(Header, data, path);
  if (!isBlogDate(meta.date)) throw new Error(`${path} needs a UTC date with milliseconds.`);
  return { slug, meta, content, digest: digest(raw) };
}

export function snapshot(item: Source): DocumentSnapshot {
  const body =
    item.meta.format === 'document'
      ? parseDocument(JSON.parse(item.content))
      : fromMarkdownWithTasks(item.content).body;
  if (Buffer.byteLength(serializeDocument(body)) > 2 * 1024 * 1024)
    throw new Error(`${item.slug} exceeds 2 MiB after document conversion.`);
  return body;
}
