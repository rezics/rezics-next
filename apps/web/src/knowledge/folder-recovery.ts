import type { FolderStep } from './folder-plan';
import type { KnowledgePlacementRow } from './navigation-read';
import { readKnowledgeLifecycleVisit, readKnowledgeNavigationVisit, readKnowledgePrivateVisit } from './private-server';
import type { KnowledgeDocumentReceipt } from './private-knowledge';
import { folderDestination, type FolderDestination } from './folder-transfer';
import { folderFingerprint, pageParent, withReceipts, type FolderRecord } from './folder-record';
import { noteTitle, type FolderSource } from './folder-source';

type Finding = 'checked' | 'found' | 'unknown' | 'moved' | 'edited' | 'changed' | 'trashed' | 'absent';
export class SharedFolder extends Error {}
export type FolderOriginal = {
  documentId: string;
  revisionId: string;
  text: string;
  title: string;
  notebookId: string;
};
export type FolderRecovery = {
  original?: FolderOriginal | undefined;
  record: FolderRecord;
  destination: FolderDestination;
  findings: Map<string, Finding>;
  verified: Map<string, KnowledgeDocumentReceipt>;
  references: Map<string, Set<string>>;
};

// Traverse only the expected parents. A truncated or unstable outline can never prove a move.
export async function recoverFolder(
  record: FolderRecord,
  source: FolderSource,
  expected: { viewer: string; csrfToken: string },
  current: () => boolean,
  progress: (count: number) => void,
  inspect?: string,
): Promise<FolderRecovery> {
  const { notebookId } = record;
  const destination = await folderDestination(notebookId, expected);
  if (!destination || destination.subjectId !== record.subjectId || record.viewer !== expected.viewer)
    throw new Error();
  if (!destination.unshared) throw new SharedFolder();
  let original: FolderOriginal | undefined;
  const { structureRevisionId } = destination;
  const headers = { 'X-CSRF-Token': expected.csrfToken };
  const verified = new Map<string, KnowledgeDocumentReceipt>();
  const references = new Map<string, Set<string>>();
  const findings = new Map<string, Finding>();
  const files = new Map(source.notes.map((n) => [n.path, n.source]));
  const branches = new Map<string | null, KnowledgePlacementRow[]>();
  let reads = 0;
  async function branch(parentPlacementId: string | null) {
    const cached = branches.get(parentPlacementId);
    if (cached) return cached;
    const rows: KnowledgePlacementRow[] = [];
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      if (!current() || ++reads > 512) throw new Error();
      const visit = await readKnowledgeNavigationVisit({
        data: { expected, request: { kind: 'outline', notebookId, parentPlacementId, ...(cursor ? { cursor } : {}) } },
        headers,
      });
      if (
        visit.state !== 'ready' ||
        visit.page.kind !== 'outline' ||
        visit.page.structureRevisionId !== structureRevisionId
      )
        throw new Error();
      rows.push(...visit.page.placements);
      cursor = visit.page.next;
      if (cursor && seen.has(cursor)) throw new Error();
      if (cursor) seen.add(cursor);
    } while (cursor);
    branches.set(parentPlacementId, rows);
    return rows;
  }
  const used = new Set<string>();
  let probes = 0;
  for (const row of [...record.pages].sort((a, b) => a.path.length - b.path.length)) {
    if (!current()) throw new Error();
    progress(findings.size);
    const { path, receipt } = row;
    const parent = pageParent(path);
    const links = path.startsWith(':');
    const folder = path.endsWith('/');
    const text = folder ? path : links ? parent : files.get(path);
    const title = folder ? path.slice(parent.length) : noteTitle(path);
    if (
      text === undefined ||
      (links && !files.has(parent)) ||
      (folder && !source.notes.some((n) => n.path.startsWith(path)))
    ) {
      findings.set(path, 'absent');
      continue;
    }
    findings.set(path, 'unknown');
    if (parent && !verified.has(parent)) continue;
    const rows = await branch(verified.get(parent)?.placementId ?? null);
    const candidates = receipt
      ? [receipt.documentId]
      : rows.filter((r) => links || r.title === title).map((r) => r.documentId);
    let match: KnowledgeDocumentReceipt | undefined;
    let targets = new Set<string>();
    for (const documentId of candidates) {
      if (!current() || (!receipt && ++probes > 128)) throw new Error();
      const data = { address: { documentId, notebookId }, expected };
      const visit = await readKnowledgePrivateVisit({ data, headers });
      if (!current()) throw new Error();
      if (visit.state !== 'ready') {
        if (visit.state !== 'not-found') throw new Error();
        if (receipt) {
          const state = await readKnowledgeLifecycleVisit({ data, headers });
          if (state.state === 'ready' && state.lifecycle.state === 'trashed') findings.set(path, 'trashed');
        }
        continue;
      }
      const { head } = visit;
      if (
        head.accountId !== expected.viewer ||
        head.notebookId !== notebookId ||
        head.documentId !== documentId ||
        head.placement?.structureRevisionId !== structureRevisionId ||
        head.placement.notebookSubjectId !== destination.subjectId
      )
        throw new Error();
      const placementId = head.placement.placementId;
      if (
        (receipt && receipt.placementId !== placementId) ||
        !rows.some((r) => r.documentId === documentId && r.placementId === placementId)
      ) {
        if (receipt) findings.set(path, 'moved');
        continue;
      }
      const literal = await folderFingerprint(head.body).catch(() => null);
      if (
        literal?.fingerprint !== row.fingerprint ||
        (!links && head.title !== title) ||
        (receipt && receipt.revisionId !== head.revisionId)
      ) {
        if (receipt) findings.set(path, 'edited');
        continue;
      }
      if (literal.text !== text) {
        // A missing reply can still recover identical text. For differing text we also
        // need the recorded revision and the shape of a literal folder import.
        if (
          receipt &&
          record.files.includes(path) &&
          head.body.doc.content?.every(
            (block) =>
              block.type === 'extensionBlock' ||
              (block.type === 'paragraph' &&
                block.attrs?.conceal !== true &&
                !block.marks?.length &&
                !block.content?.some(
                  (child) => child.type !== 'text' || child.attrs?.conceal === true || child.marks?.length,
                )),
          )
        ) {
          findings.set(path, 'changed');
          if (inspect === path)
            original = {
              notebookId,
              documentId: head.documentId,
              revisionId: head.revisionId,
              title: head.title,
              text: literal.text,
            };
        }
        continue;
      }
      if (match || used.has(documentId)) throw new Error();
      match = { documentId, notebookId, placementId, revisionId: head.revisionId, structureRevisionId };
      targets = new Set(
        (head.references ?? []).flatMap((r) => (r.target?.kind === 'document' ? [r.target.documentId] : [])),
      );
    }
    if (match) {
      used.add(match.documentId);
      verified.set(path, match);
      references.set(path, targets);
      findings.set(path, receipt ? 'checked' : 'found');
    }
  }
  return { destination, record: withReceipts(record, verified), verified, findings, references, original };
}

// Editing a note need not advance the structure revision. Refresh the heads the batch
// will actually use before showing the final confirmation, including their ancestors.
export async function currentFolderTargets(
  recovery: FolderRecovery,
  steps: readonly FolderStep[],
  expected: { viewer: string; csrfToken: string },
  current: () => boolean,
) {
  const required = new Set<string>();
  for (const step of steps) {
    for (let path of [step.parent, ...step.targets]) {
      while (path && !required.has(path)) {
        required.add(path);
        path = pageParent(path);
      }
    }
  }
  const headers = { 'X-CSRF-Token': expected.csrfToken };
  for (const path of required) {
    const page = recovery.verified.get(path);
    if (!page) continue;
    if (!current()) return false;
    const address = { documentId: page.documentId, notebookId: recovery.destination.notebookId };
    const visit = await readKnowledgePrivateVisit({ data: { address, expected }, headers });
    if (
      visit.state !== 'ready' ||
      visit.head.revisionId !== page.revisionId ||
      visit.head.placement?.structureRevisionId !== recovery.destination.structureRevisionId ||
      visit.head.placement.placementId !== page.placementId
    )
      return false;
  }
  return current();
}

// Repeat only the path to the requested note. The untrusted index never supplies an editor link.
export async function readFolderOriginal(
  recovery: FolderRecovery,
  source: FolderSource,
  path: string,
  expected: { viewer: string; csrfToken: string },
  current: () => boolean,
) {
  if (!current() || recovery.findings.get(path) !== 'changed') throw new Error();
  const paths = new Set<string>();
  for (let part = path; part; part = pageParent(part)) paths.add(part);
  const record = { ...recovery.record, pages: recovery.record.pages.filter((row) => paths.has(row.path)) };
  const result = await recoverFolder(record, source, expected, current, () => {}, path);
  if (
    !current() ||
    !result.original ||
    result.destination.structureRevisionId !== recovery.destination.structureRevisionId ||
    result.destination.title !== recovery.destination.title
  )
    throw new Error();
  // A deep branch can require many reads. Recheck the audience and structure at the end too.
  const latest = await folderDestination(record.notebookId, expected);
  if (
    !current() ||
    !latest ||
    latest.subjectId !== record.subjectId ||
    latest.structureRevisionId !== result.destination.structureRevisionId ||
    latest.title !== result.destination.title
  )
    throw new Error();
  if (!latest.unshared) throw new SharedFolder();
  return result.original;
}
