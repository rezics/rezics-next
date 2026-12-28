import { markdownArchive } from '@rezics/document';
import { readFolder } from './folder-source';
import { manualDigest, manualSource } from './manual-file';
import type { KnowledgeOutlineRow, KnowledgeOutlineSnapshot } from './navigation-reading';
import {
  exportKnowledgeOwnTransferRequest,
  readKnowledgeNotebookMetadataVisit,
  readKnowledgePrivateVisit,
} from './private-server';
import { renderPage, type Page } from './notebook-export-markdown';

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
  const result = await readKnowledgeNotebookMetadataVisit({ data, headers, signal });
  active(job);
  if (result.state !== 'ready' || result.metadata.notebookId !== job.notebookId) throw new ExportProblem('unavailable');
  if (result.metadata.unshared !== true) throw new ExportProblem('shared');
  return result.metadata.title;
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

export type ExportReview = {
  name: string;
  rows: Omit<ReturnType<typeof renderPage>, 'markdown'>[];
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
  // A selection can leave the notebook. Its container must not identify the source.
  const folder = '00-Notes';
  const review: ExportReview = {
    name: 'rezics-notebook-pages.zip',
    rows: files.map(({ path, excerpt, stamp, links, omitted, structure }) => ({
      path,
      excerpt,
      stamp,
      links,
      omitted,
      structure,
    })),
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
  return { review, file, pages: files.map(({ path, markdown }) => ({ path, markdown })) };
}
