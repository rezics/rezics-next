import { markdownArchive, type DocumentNode } from '@rezics/document';
import { readFolder } from './folder-source';
import { manualDigest, manualSource } from './manual-file';
import type { KnowledgeOutlineRow, KnowledgeOutlineSnapshot } from './navigation-reading';
import type { KnowledgePrivateHead } from './private-knowledge';
import {
  exportKnowledgeOwnTransferRequest,
  readKnowledgeCollaborationVisit,
  readKnowledgeCollaboratorsVisit,
  readKnowledgePrivateVisit,
} from './private-server';
import { componentReferenceId } from './reference-model';

export const selectionLimit = 8;
export type ExportVisit = {
  notebookId: string;
  viewer: string;
  csrfToken: string;
  current: () => boolean;
};
type Job = ExportVisit & { signal: AbortSignal };
type Problem = 'shared' | 'changed' | 'size' | 'unavailable';
export class ExportProblem extends Error {
  constructor(readonly issue: Problem) {
    super(issue);
  }
}
function active(job: Job) {
  job.signal.throwIfAborted();
  if (!job.current()) throw new ExportProblem('unavailable');
}
function request(job: Job) {
  active(job);
  const { viewer, csrfToken, signal } = job;
  return { expected: { viewer, csrfToken }, headers: { 'X-CSRF-Token': csrfToken }, signal };
}

export async function privateOwner(job: Job) {
  const { expected, headers, signal } = request(job);
  const data = { notebookId: job.notebookId, expected };
  const role = await readKnowledgeCollaborationVisit({ data, headers, signal });
  active(job);
  if (role.state !== 'ready' || role.role !== 'owner') throw new ExportProblem('unavailable');
  const grants = await readKnowledgeCollaboratorsVisit({ data: { ...data, cursor: null }, headers, signal });
  active(job);
  if (grants.state !== 'ready') throw new ExportProblem('unavailable');
  const { collaborators, realms, next } = grants.page;
  if (collaborators.length || realms.length || next !== null) throw new ExportProblem('shared');
  return role.title;
}

function name(title: string) {
  return Array.from(
    title
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, ' ')
      .trim(),
  )
    .slice(0, 32)
    .join('')
    .trim();
}

type Entry = { row: KnowledgeOutlineRow; path: string };
export function orderedSelection(snapshot: KnowledgeOutlineSnapshot, selected: ReadonlySet<string>) {
  const entries: Entry[] = [];
  // Walk only revealed rows. An unchecked parent contributes an ordinal, never its title.
  let ordinal = 0;
  function visit(parent: string | null, prefix: string, depth: number) {
    if (depth > 32) throw new ExportProblem('changed');
    for (const row of snapshot.branches.get(parent)?.rows ?? []) {
      const { placementId, title } = row.placement;
      const include = selected.has(placementId);
      if (include && depth > 30) throw new ExportProblem('size');
      const child = snapshot.branches.get(placementId);
      if (!include && !child) continue;
      const saved = ordinal;
      const number = String(++ordinal).padStart(3, '0');
      const slug = include ? name(title) : '';
      const base = prefix + number + (slug ? '-' + slug : '');
      const previous = entries.length;
      if (include) entries.push({ row, path: base + '.md' });
      if (child?.rows.length) visit(placementId, base + '/', depth + 1);
      if (previous === entries.length) ordinal = saved;
    }
  }
  visit(snapshot.root, '', 0);
  if (
    !entries.length ||
    entries.length !== selected.size ||
    entries.length > selectionLimit ||
    new Set(entries.map(({ row }) => row.placement.documentId)).size !== entries.length
  )
    throw new ExportProblem('changed');
  return entries;
}

async function savedPage(job: Job, title: string, { row }: Entry) {
  const { expected, headers, signal } = request(job);
  const { documentId, placementId } = row.placement;
  const address = { documentId, notebookId: job.notebookId };
  const result = await readKnowledgePrivateVisit({ data: { address, expected }, headers, signal });
  active(job);
  if (result.state !== 'ready') throw new ExportProblem(result.state === 'not-found' ? 'changed' : 'unavailable');
  const { head } = result;
  if (
    !head.sha256 ||
    head.accountId !== job.viewer ||
    head.notebookId !== job.notebookId ||
    head.documentId !== documentId ||
    head.title !== row.placement.title ||
    head.placement?.placementId !== placementId ||
    head.placement.structureRevisionId !== row.frontier.structureRevisionId ||
    head.placement.notebookTitle !== title
  )
    throw new ExportProblem('changed');
  const native = await exportKnowledgeOwnTransferRequest({
    data: { source: manualSource(head), expected },
    headers,
    signal,
  });
  active(job);
  if (native.state !== 'ready') throw new ExportProblem(native.state === 'not-found' ? 'changed' : 'unavailable');
  // The server admitted this exact authoring export. Only use fields also visible on the verified head.
  const { sha256, ...payload } = JSON.parse(native.bytes);
  if (
    payload.selection.sha256 !== head.sha256 ||
    payload.title !== head.title ||
    manualDigest(payload) !== sha256 ||
    manualDigest(payload.snapshot) !== manualDigest(head.body) ||
    manualDigest(payload.references) !== manualDigest(head.references ?? [])
  )
    throw new ExportProblem('changed');
  return { head, stamp: String(sha256) };
}

function literal(value: string) {
  return value
    .replace(/\r\n?/gu, '\n')
    .replace(/[\\\x60*_{}[\]<>#!|~&]/gu, '\\$&')
    .replace(
      /^([ \t]*)([-+]|[0-9]{1,9}[.)])(?=\s|$)/gmu,
      (_, space, token) => space + token.slice(0, -1) + '\\' + token.at(-1),
    );
}
function relative(from: string, to: string) {
  const parent = from.split('/').slice(0, -1);
  const target = to.split('/');
  while (parent.length && parent[0] === target[0]) {
    parent.shift();
    target.shift();
  }
  return '../'.repeat(parent.length) + target.map(encodeURIComponent).join('/');
}
type Page = { path: string; head: KnowledgePrivateHead; stamp: string };
function renderPage(page: Page, pages: Page[]) {
  const { head, path } = page;
  const links: string[] = [];
  let omitted = 0;
  let excerpt = '';
  function text(node: DocumentNode): string {
    if (node.attrs?.conceal === true || node.marks?.some((mark) => mark.type === 'spoiler')) {
      omitted++;
      return ' … ';
    }
    if (node.type === 'text') {
      const visible = node.text ?? '';
      if (!excerpt && visible.trim())
        excerpt = visible
          .trim()
          .slice(0, 96)
          .replace(/[\uD800-\uDBFF]$/u, '');
      return literal(visible);
    }
    if (node.type === 'hardBreak') return '  \n';
    const id = componentReferenceId(node);
    if (id) {
      const target = head.references?.find((ref) => ref.id === id)?.target;
      const other =
        target && (target.kind === 'document' || target.kind === 'revision')
          ? pages.find(
              (p) =>
                p.head.documentId === target.documentId &&
                (target.kind === 'document' ||
                  (!target.blockId && p.head.revisionId === target.revisionId && p.head.sha256 === target.sha256)),
            )
          : undefined;
      const fallback = String(node.attrs?.fallback ?? '');
      const label = literal(fallback || other?.head.title || '…').replace(/\n/gu, ' ');
      const href = other && relative(path, other.path);
      let value = label;
      if (other && href && href.length <= 512 && label.length <= 512 && !/[\[\]]/u.test(label)) {
        value = '[' + label + '](' + href + ')';
        links.push(other.path);
      } else omitted++;
      return node.type === 'extensionBlock' ? value + '\n\n' : value;
    }
    if (node.type === 'image' || node.type === 'media') {
      omitted++;
      return literal(String(node.attrs?.alt ?? node.attrs?.caption ?? '')) + '\n\n';
    }
    if (!node.content) {
      if (node.type === 'paragraph') return '\n\n';
      omitted++;
      return ' … ';
    }
    const children = node.content.map(text).join('');
    return ['paragraph', 'heading', 'codeBlock'].includes(node.type) ? children + '\n\n' : children;
  }
  const markdown = '# ' + literal(head.title).replace(/\n/gu, ' ') + '\n\n' + text(head.body.doc).trim() + '\n';
  return { path, markdown, excerpt, links, omitted, stamp: page.stamp };
}

export type ExportReview = {
  name: string;
  rows: { path: string; excerpt: string; stamp: string; links: string[]; omitted: number }[];
};
export async function prepareArchive(
  job: Job,
  title: string,
  entries: Entry[],
  progress: (done: number) => void,
  previous?: ExportReview,
) {
  if ((await privateOwner(job)) !== title) throw new ExportProblem('changed');
  const pages: Page[] = [];
  for (const entry of entries) {
    const page = await savedPage(job, title, entry);
    if (previous && previous.rows[pages.length]?.stamp !== page.stamp) throw new ExportProblem('changed');
    pages.push({ ...page, path: entry.path });
    progress(pages.length);
  }
  active(job);
  const files = pages.map((page) => renderPage(page, pages));
  const folder = '00-' + (name(title) || 'Notes');
  const review: ExportReview = {
    name: folder + '.zip',
    rows: files.map(({ path, excerpt, stamp, links, omitted }) => ({ path, excerpt, stamp, links, omitted })),
  };
  let file: File;
  try {
    const archive = markdownArchive(files.map(({ path, markdown }) => ({ path: folder + '/' + path, markdown })));
    file = new File([new Uint8Array(archive)], review.name, { type: 'application/zip' });
    const check = await readFolder([file], true, job.signal);
    if (
      check.skipped.length ||
      files.some(({ path, links, markdown }) => {
        const note = check.notes.find((n) => n.path === path);
        return (
          !note ||
          note.source !== markdown ||
          note.links.length !== links.length ||
          links.some((link, i) => note.links[i]?.target !== link)
        );
      })
    )
      throw new RangeError();
  } catch {
    active(job);
    throw new ExportProblem('size');
  }
  if ((await privateOwner(job)) !== title) throw new ExportProblem('changed');
  return { review, file };
}
