import { serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { hostedImportLimits, openHostedEpubArchive } from '../studio/hosted-import-archive';
import { admitWriting, portableWritingLimits } from '../threads/portable-writing';
import { readPageFiles } from './notebook-markdown';

export const folderLimits = { entries: 128, bytes: 4 * 1024 * 1024, placements: 32, links: 64 };
export type FolderLink = { raw: string; target?: string; ambiguous?: boolean };
export type FolderNote = { path: string; source: string; body: DocumentSnapshot; links: FolderLink[] };
export type FolderSource = {
  name: string;
  notes: FolderNote[];
  skipped: { path: string; issue: 'unsupported' | 'invalid' | 'size' | 'empty' | 'expanded' }[];
};
const markdown = /\.(?:md|markdown)$/iu;
const stem = (path: string) => path.replace(markdown, '');
const leaf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const noteTitle = (path: string) => stem(leaf(path)).trim();
export const parentPath = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

function relative(path: string, href: string) {
  const parts = path.split('/').slice(0, -1);
  for (const part of href.split('/')) {
    if (!part) return;
    if (part === '..') {
      if (!parts.pop()) return;
    } else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

// Build the index before eligibility and selection. Skipping a namesake must never disambiguate a link.
function resolver(paths: string[]) {
  const byPath = new Map<string, string | null>();
  const wikiPaths = new Map<string, string | null>();
  function index(map: Map<string, string | null>, key: string, path: string) {
    map.set(key, map.has(key) ? null : path);
  }
  for (const path of paths.filter((file) => markdown.test(file))) {
    for (const key of [path, stem(path)]) {
      index(byPath, key, path);
      index(wikiPaths, leaf(key).toLowerCase(), path);
      if (key.includes('/')) index(wikiPaths, key.toLowerCase(), path);
    }
  }
  return (path: string, raw: string, wiki: string | undefined, href: string): FolderLink => {
    const inert = { raw };
    if (raw.startsWith('!')) return inert;
    let name: string;
    try {
      name = wiki === undefined ? decodeURIComponent(href) : wiki.split('|')[0]!.trim();
    } catch {
      return inert;
    }
    if (!name || /[:?#\\\u0000-\u001f]/u.test(name) || name.startsWith('/')) return inert;
    const key = wiki && !name.startsWith('.') ? name : relative(path, name);
    if (!key) return inert;
    const found = wiki && !name.startsWith('.') ? wikiPaths.get(key.toLowerCase()) : byPath.get(key);
    return found ? { raw, target: found } : { raw, ambiguous: found === null };
  };
}

// A conservative subset of prose links. Never turn source markup into a browser URL or a command.
function linksIn(source: string, path: string, resolve: ReturnType<typeof resolver>) {
  const links: FolderLink[] = [];
  let fence = '';
  let frontMatter = source.startsWith('---\n');
  for (const [i, line] of source.split('\n').entries()) {
    if (frontMatter) {
      if (i && /^(?:---|\.\.\.)\s*$/u.test(line)) frontMatter = false;
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = '';
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    if (/^(?: {4}|\t)/u.test(line)) continue;
    const tokens = /\\.|`+|!?\[\[([^\[\]]{1,512})\]\]|!?\[[^\[\]]{0,512}\]\(([^()]{1,512})\)/gu;
    let ticks = '';
    for (const [raw, wiki, href] of line.matchAll(tokens)) {
      if (raw.startsWith('`')) ticks = !ticks ? raw : ticks === raw ? '' : ticks;
      else if (!ticks && !raw.startsWith('\\')) {
        if (links.length === folderLimits.links) throw new RangeError();
        links.push(resolve(path, raw, wiki, href ?? ''));
      }
    }
  }
  return links;
}

function invalidPath(path: string) {
  return (
    path.length > 512 ||
    /[\\:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(path) ||
    path.split('/').some((part) => !part.trim() || part === '.' || part === '..')
  );
}

export function folderZipEntries(entries: Iterable<string>) {
  const names = [...entries].filter((name) => !name.endsWith('/'));
  if (names.length > folderLimits.entries) throw new RangeError();
  // Finder adds a separate metadata tree. Count and report it under its original paths.
  const contents = names.filter((name) => !name.startsWith('__MACOSX/'));
  const first = contents[0]?.split('/')[0];
  const wrapper =
    first && !first.startsWith('.') && !invalidPath(first) && contents.every((name) => name.startsWith(first + '/'))
      ? first + '/'
      : undefined;
  return names.map((name) => ({
    name,
    path: wrapper && name.startsWith(wrapper) ? name.slice(wrapper.length) : name,
  }));
}

type Entry = { path: string; file: () => Promise<File> };
async function entries(files: File[], zip: boolean, signal: AbortSignal): Promise<Entry[]> {
  if (!files.length || files.length > folderLimits.entries) throw new RangeError();
  if (!zip)
    return files.map((file) => {
      const name = file.webkitRelativePath;
      if (!name || !name.includes('/')) throw new Error();
      return { path: name.slice(name.indexOf('/') + 1), file: async () => file };
    });
  const file = files[0]!;
  if (file.size > hostedImportLimits.archiveBytes) throw new RangeError();
  const buffer = await file.arrayBuffer();
  signal.throwIfAborted();
  const archive = openHostedEpubArchive(buffer);
  return folderZipEntries(archive.names()).map(({ name, path }) => ({
    path,
    file: async () => new File([await archive.read(name, signal)], leaf(name)),
  }));
}

export async function readFolder(files: File[], zip: boolean, signal: AbortSignal): Promise<FolderSource> {
  const items = await entries(files, zip, signal);
  const paths = items.map(({ path }) => path);
  if (new Set(paths).size !== paths.length || paths.some(invalidPath)) throw new Error();
  const resolve = resolver(paths);
  const notes: FolderNote[] = [];
  const skipped: FolderSource['skipped'] = [];
  let bytes = 0;
  let nodes = 0;
  for (const { path, file } of items.sort((a, b) => a.path.localeCompare(b.path))) {
    signal.throwIfAborted();
    const parts = path.split('/');
    if (!markdown.test(path) || !noteTitle(path) || parts.some((part) => part.startsWith('.') || part === '__MACOSX')) {
      skipped.push({ path, issue: 'unsupported' });
      continue;
    }
    if (parts.length > 31) {
      skipped.push({ path, issue: 'expanded' });
      continue;
    }
    const input = await file();
    if (input.size > portableWritingLimits.fileBytes) {
      skipped.push({ path, issue: 'size' });
      continue;
    }
    bytes += input.size;
    if (bytes > folderLimits.bytes) throw new RangeError();
    const [page] = await readPageFiles([input], signal);
    if (!page || 'issue' in page) {
      skipped.push({ path, issue: page?.issue ?? 'invalid' });
      continue;
    }
    const source = page.source.replace(/\r\n?/gu, '\n');
    try {
      const text = admitWriting(source, 'text');
      // Leave room for the bounded manifest's reference blocks before sending any command.
      if (text.text !== source || new TextEncoder().encode(serializeDocument(text.body)).length > 1800000)
        throw new RangeError();
      const links = linksIn(source, path, resolve);
      notes.push({ path, source, body: text.body, links });
      nodes += text.nodes;
    } catch {
      skipped.push({ path, issue: 'expanded' });
    }
    if (nodes > hostedImportLimits.documentNodes * 2) throw new RangeError();
  }
  return { name: zip ? files[0]!.name : files[0]!.webkitRelativePath.split('/')[0]!, notes, skipped };
}

// An omitted namesake on return must not turn an old ambiguous link into a live one.
export function returningFolder(source: FolderSource, earlier: string[]): FolderSource {
  const resolve = resolver([
    ...new Set([...earlier, ...source.notes.map((n) => n.path), ...source.skipped.map((n) => n.path)]),
  ]);
  return {
    ...source,
    notes: source.notes.map((note) => ({ ...note, links: linksIn(note.source, note.path, resolve) })),
  };
}
