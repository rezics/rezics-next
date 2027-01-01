import { readWithin } from '../kernel/read-deadline';
import { createReadBudget, followReadBatches, waitForReadWindow } from '../search/read-batches';
import { getLocale } from '../paraglide/runtime.js';
import { rememberCursor, seenCursor, type CursorHistory } from '../search/visited-pages';
import type { FolderStep } from './folder-plan';
import {
  inspectKnowledgePrivateReferenceRequest,
  readKnowledgeLifecycleVisit,
  readKnowledgeNavigationVisit,
  readKnowledgePrivateVisit,
  type KnowledgePrivateVisitRead,
} from './private-server';
import type { KnowledgeDocumentReceipt, KnowledgePrivateHead } from './private-knowledge';
import { folderDestination, type FolderDestination } from './folder-transfer';
import { folderFingerprint, pageParent, withReceipts, type FolderClaim, type FolderRecord } from './folder-record';
import { noteTitle, type FolderSource } from './folder-source';

type Finding = 'checked' | 'found' | 'unknown' | 'moved' | 'edited' | 'changed' | 'trashed' | 'absent';
type Owner = { viewer: string; csrfToken: string };
type Claim = FolderClaim & { title: string | null; text: string };
export class SharedFolder extends Error {}
type FolderPage = Pick<KnowledgePrivateHead, 'documentId' | 'revisionId' | 'title' | 'notebookId'>;
export type FolderOriginal = FolderPage & { kind: 'original'; text: string };
export type ReviewedFolderPage = FolderOriginal | (FolderPage & { kind: 'edited' });
export type FolderRecovery = {
  original?: FolderOriginal | undefined;
  record: FolderRecord;
  destination: FolderDestination & { metadataRevisionId: string };
  findings: Map<string, Finding>;
  edited: Map<string, FolderPage>;
  verified: Map<string, KnowledgeDocumentReceipt>;
  references: Map<string, Set<string>>;
  positions: Map<string, string | null>;
};

function byParent(record: FolderRecord, source: FolderSource, findings: FolderRecovery['findings']) {
  const files = new Map(source.notes.map((n) => [n.path, n.source]));
  const groups = new Map<string, Claim[]>();
  for (const row of record.pages) {
    const { path } = row;
    const parent = pageParent(path);
    const links = path.startsWith(':');
    const folder = path.endsWith('/');
    const text = folder ? path : links ? parent : files.get(path);
    if (
      text === undefined ||
      (links && !files.has(parent)) ||
      (folder && !source.notes.some((n) => n.path.startsWith(path)))
    ) {
      findings.set(path, 'absent');
      continue;
    }
    const claims = groups.get(parent) ?? [];
    claims.push({ ...row, text, title: links ? null : folder ? path.slice(parent.length) : noteTitle(path) });
    groups.set(parent, claims);
  }
  return [...groups].sort(([a], [b]) => a.length - b.length);
}

function sameHead(
  { viewer, csrfToken, head }: Extract<KnowledgePrivateVisitRead, { state: 'ready' }>,
  expected: Owner,
  destination: FolderDestination,
  documentId: string,
) {
  return (
    viewer === expected.viewer &&
    csrfToken === expected.csrfToken &&
    head.accountId === expected.viewer &&
    head.notebookId === destination.notebookId &&
    head.documentId === documentId &&
    head.placement?.structureRevisionId === destination.structureRevisionId &&
    head.placement.notebookSubjectId === destination.subjectId
  );
}

// Only a confirmed literal import can supply the saved side of a changed file comparison.
function literalPage(head: Pick<KnowledgePrivateHead, 'body'>) {
  return head.body.doc.content?.every(
    (block) =>
      block.type === 'extensionBlock' ||
      (block.type === 'paragraph' &&
        block.attrs?.conceal !== true &&
        !block.marks?.length &&
        !block.content?.some((child) => child.type !== 'text' || child.attrs?.conceal === true || child.marks?.length)),
  );
}

// A different head alone says nothing about the revision claimed by the file. Only inspect
// the owner's explicitly selected note. Managed links change the full digest, so fail closed.
async function checkEarlierSave(claim: Claim, expected: Owner, notebookId: string) {
  if (!claim.receipt || claim.receipt.notebookId !== notebookId) throw new Error();
  const { revisionId, documentId } = claim.receipt;
  const target = { kind: 'revision' as const, documentId, revisionId, sha256: claim.fingerprint };
  const earlier = await inspectKnowledgePrivateReferenceRequest({
    data: { target, notebookId, locale: getLocale(), expected },
    headers: { 'X-CSRF-Token': expected.csrfToken },
  });
  if (
    earlier.state !== 'ready' ||
    earlier.mediaSelection?.representation !== 'authoring' ||
    earlier.documentId !== documentId ||
    earlier.revisionId !== revisionId ||
    earlier.title !== claim.title ||
    earlier.sha256 !== claim.fingerprint ||
    !literalPage(earlier) ||
    (await folderFingerprint(earlier.body))?.fingerprint !== claim.fingerprint
  )
    throw new Error();
}

async function checkDestination(
  record: FolderRecord,
  expected: Owner,
  current: () => boolean,
  previous?: FolderRecovery['destination'],
  signal?: AbortSignal,
) {
  if (!current() || record.viewer !== expected.viewer) throw new Error();
  const target = await folderDestination(record.notebookId, expected, signal);
  if (
    !current() ||
    !target ||
    target.subjectId !== record.subjectId ||
    (previous &&
      (previous.notebookId !== target.notebookId ||
        previous.structureRevisionId !== target.structureRevisionId ||
        previous.metadataRevisionId !== target.metadataRevisionId ||
        previous.title !== target.title))
  )
    throw new Error();
  if (!target.unshared) throw new SharedFolder();
  return target;
}

export type FolderReadWindow = { scope: AbortSignal; pause: AbortSignal; budget?: ReturnType<typeof createReadBudget> };
export type FolderCheck = AsyncGenerator<{ examined: number; interrupted: boolean }, FolderRecovery>;

export function checkFolderPages(
  scan: FolderCheck,
  window: FolderReadWindow,
  current: () => boolean,
  now?: () => number,
) {
  // A single continuation can cross several page groups but never renews its own time.
  const budget = createReadBudget(45_000, now);
  window.budget = budget;
  return followReadBatches({
    current,
    signal: window.scope,
    limit: 3,
    step: () => scan.next(),
    more: (step) => !step.done && !step.value.interrupted && !window.pause.aborted && !budget.exhausted,
  });
}

// Suspend in place, even in the middle of a page. Only the completed check can supply a destination.
export async function* recoverFolder(
  record: FolderRecord,
  source: FolderSource,
  expected: Owner,
  current: () => boolean,
  progress: (count: number) => void,
  inspect?: { path: string; recovery: FolderRecovery },
  window?: FolderReadWindow,
): FolderCheck {
  const { notebookId } = record;
  const headers = { 'X-CSRF-Token': expected.csrfToken };
  let examined = 0;
  async function* wait() {
    if (!window) return;
    while (!(await waitForReadWindow(window.scope, window.pause)) || window.pause.aborted) {
      if (!current()) throw new Error();
      yield { examined, interrupted: false };
    }
  }
  function observe<T>(request: (signal: AbortSignal) => Promise<T>) {
    const attempt = () => readWithin(request, window?.scope, 20_000);
    return window?.budget ? window.budget.measure(attempt) : attempt();
  }
  if (window) yield* wait();
  const destination = await observe((signal) =>
    checkDestination(record, expected, current, inspect?.recovery.destination, signal),
  );
  const { structureRevisionId } = destination;
  const verified = new Map<string, KnowledgeDocumentReceipt>();
  const references = new Map<string, Set<string>>();
  const findings = new Map<string, Finding>();
  const edited = new Map<string, FolderPage>();
  const positions = new Map<string, string | null>();
  const used = new Set<string>();
  let original: FolderOriginal | undefined;
  let reads = 0;
  let probes = 0;
  let retained = 0;

  async function* pause(interrupted = false) {
    if (inspect || !current()) throw new Error();
    retained = verified.size;
    yield { examined, interrupted };
    if (window) yield* wait();
    await observe((signal) => checkDestination(record, expected, current, destination, signal));
    reads = probes = 0;
  }

  async function* read<T extends { state: string }>(
    request: (signal: AbortSignal) => Promise<T>,
    kind?: 'outline' | 'probe',
  ) {
    for (;;) {
      if (window?.budget?.exhausted || (kind === 'outline' && reads === 512) || (kind === 'probe' && probes === 128)) {
        yield* pause();
        continue;
      }
      if (window && !(await waitForReadWindow(window.scope, window.pause))) {
        yield* pause();
        continue;
      }
      if (!current()) throw new Error();
      if (window?.pause.aborted) continue;
      if (kind === 'outline') reads++;
      if (kind === 'probe') probes++;
      const result = await observe(request).catch(() => null);
      if (!current()) throw new Error();
      if (result && result.state !== 'unavailable') return result;
      yield* pause(true);
    }
  }

  async function* readHead(documentId: string, probe: boolean) {
    const data = { address: { documentId, notebookId }, expected };
    const visit = yield* read(
      (signal) => readKnowledgePrivateVisit({ data, headers, signal }),
      probe ? 'probe' : undefined,
    );
    if (visit.state === 'not-found' && !probe) return;
    if (visit.state !== 'ready' || !sameHead(visit, expected, destination, documentId)) throw new Error();
    return visit.head;
  }

  function verify(claim: Claim, head: KnowledgePrivateHead, cursor: string | null) {
    const { path } = claim;
    const { documentId, revisionId } = head;
    if (verified.has(path) || used.has(documentId)) throw new Error();
    used.add(documentId);
    positions.set(path, cursor);
    verified.set(path, {
      documentId,
      notebookId,
      placementId: head.placement!.placementId,
      revisionId,
      structureRevisionId,
    });
    references.set(
      path,
      new Set((head.references ?? []).flatMap((r) => (r.target?.kind === 'document' ? [r.target.documentId] : []))),
    );
    findings.set(path, claim.receipt ? 'checked' : 'found');
  }

  for (const [parent, claims] of byParent(record, source, findings)) {
    if (!current()) throw new Error();
    const completed = findings.size;
    progress(completed);
    for (const claim of claims) findings.set(claim.path, 'unknown');
    if (parent && !verified.has(parent)) continue;
    const parentPlacementId = verified.get(parent)?.placementId ?? null;
    const remaining = new Map<string, Claim>();
    const outlineTitles = new Map<string, string>();
    const missing = new Map<string, Claim>();
    const titles = new Set<string | null>();
    for (const claim of claims) {
      if (claim.receipt) remaining.set(claim.receipt.placementId, claim);
      else {
        missing.set(claim.fingerprint, claim);
        titles.add(claim.title);
      }
    }

    // An unsigned receipt is no evidence of parent membership. Seek its exact supplying
    // page on a later comparison. A receiptless match must survive the whole sibling scan.
    const start = inspect ? inspect.recovery.positions.get(claims[0]!.path) : null;
    if (start === undefined || (inspect && (claims.length !== 1 || missing.size))) throw new Error();
    let cursor: string | null = start;
    let history: CursorHistory | undefined;
    for (;;) {
      const request = { kind: 'outline' as const, notebookId, parentPlacementId, ...(cursor ? { cursor } : {}) };
      const visit = yield* read(
        (signal) => readKnowledgeNavigationVisit({ data: { expected, request }, headers, signal }),
        'outline',
      );
      if (
        visit.state !== 'ready' ||
        visit.page.kind !== 'outline' ||
        visit.page.notebookId !== notebookId ||
        visit.page.parentPlacementId !== parentPlacementId ||
        visit.page.structureRevisionId !== structureRevisionId
      )
        throw new Error();
      const { next, placements } = visit.page;
      if (next && (cursor === next || seenCursor(history, next))) throw new Error();
      for (const row of placements) {
        if (row.parentPlacementId !== parentPlacementId) throw new Error();
        const exact = remaining.get(row.placementId);
        if (exact?.receipt?.documentId === row.documentId) {
          positions.set(exact.path, cursor);
          outlineTitles.set(exact.path, row.title);
          remaining.delete(row.placementId);
        }
        if (titles.has(null) || titles.has(row.title)) {
          const head = yield* readHead(row.documentId, true);
          if (!head || head.placement?.placementId !== row.placementId || head.title !== row.title) throw new Error();
          const literal = await folderFingerprint(head.body);
          const claim = literal && missing.get(literal.fingerprint);
          if (claim && (claim.title === null || claim.title === head.title) && literal?.text === claim.text)
            verify(claim, head, cursor);
        }
        examined++;
      }
      if (!next || (!missing.size && !remaining.size)) break;
      if (inspect) throw new Error();
      history = rememberCursor(history, next);
      cursor = next;
    }

    for (const [index, claim] of claims.entries()) {
      const { path, receipt } = claim;
      if (!receipt) continue;
      progress(completed + index);
      const { documentId } = receipt;
      if (inspect?.path === path && inspect.recovery.edited.has(path)) {
        if (!current() || !outlineTitles.has(path)) throw new Error();
        await checkEarlierSave(claim, expected, notebookId);
      }
      const head = yield* readHead(documentId, false);
      if (!head) {
        const data = { address: { documentId, notebookId }, expected };
        const state = yield* read((signal) => readKnowledgeLifecycleVisit({ data, headers, signal }));
        if (state.state === 'ready') {
          if (state.lifecycle.structureRevisionId !== structureRevisionId) throw new Error();
          if (state.lifecycle.state === 'trashed') findings.set(path, 'trashed');
        } else if (state.state !== 'not-found') throw new Error();
        continue;
      }
      const position = positions.get(path);
      if (position === undefined || head.placement?.placementId !== receipt.placementId) {
        findings.set(path, 'moved');
        continue;
      }
      const literal = await folderFingerprint(head.body);
      if (
        literal?.fingerprint !== claim.fingerprint ||
        (claim.title !== null && head.title !== claim.title) ||
        receipt.revisionId !== head.revisionId
      ) {
        findings.set(path, 'edited');
        if (
          record.files.includes(path) &&
          head.revisionId !== receipt.revisionId &&
          head.publicationId === null &&
          head.placement.notebookTitle === destination.title &&
          head.title === outlineTitles.get(path)
        )
          edited.set(path, {
            notebookId: head.notebookId,
            documentId: head.documentId,
            revisionId: head.revisionId,
            title: head.title,
          });
      } else if (literal.text === claim.text) {
        verify(claim, head, position);
      } else if (record.files.includes(path) && literalPage(head)) {
        findings.set(path, 'changed');
        if (inspect?.path === path)
          original = {
            kind: 'original',
            notebookId,
            documentId,
            revisionId: head.revisionId,
            title: head.title,
            text: literal.text,
          };
      }
    }
  }
  // Heads can change independently of structure while the writer is away.
  for (const [path, page] of [...verified].slice(0, retained)) {
    const head = yield* readHead(page.documentId, findings.get(path) === 'found');
    if (head?.revisionId !== page.revisionId || head.placement?.placementId !== page.placementId) throw new Error();
  }
  if (!current()) throw new Error();
  return {
    destination,
    record: withReceipts(record, verified),
    verified,
    findings,
    edited,
    references,
    positions,
    original,
  };
}

// Editing a note need not advance the structure revision. Refresh the heads the batch
// will actually use before showing the final confirmation, including their ancestors.
export async function currentFolderTargets(
  recovery: FolderRecovery,
  steps: readonly FolderStep[],
  expected: Owner,
  current: () => boolean,
) {
  if (!current() || recovery.record.viewer !== expected.viewer) return false;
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
      !sameHead(visit, expected, recovery.destination, page.documentId) ||
      visit.head.revisionId !== page.revisionId ||
      visit.head.placement?.placementId !== page.placementId
    )
      return false;
  }
  return current();
}

// Repeat only the path to the requested note. The untrusted index never supplies an editor link.
async function recheckFolderPath(
  recovery: FolderRecovery,
  source: FolderSource,
  path: string,
  expected: Owner,
  current: () => boolean,
) {
  if (!current() || recovery.record.notebookId !== recovery.destination.notebookId) throw new Error();
  const paths = new Set<string>();
  for (let part = path; part; part = pageParent(part)) paths.add(part);
  const record = { ...recovery.record, pages: recovery.record.pages.filter((row) => paths.has(row.path)) };
  const checked = await recoverFolder(record, source, expected, current, () => {}, { path, recovery }).next();
  if (!current() || !checked.done) throw new Error();
  // A deep branch can require many reads. Recheck the audience and structure at the end too.
  await checkDestination(record, expected, current, recovery.destination);
  return checked.value;
}

export async function readFolderOriginal(...args: Parameters<typeof recheckFolderPath>) {
  const [recovery, , path] = args;
  if (recovery.findings.get(path) !== 'changed') throw new Error();
  const { original } = await recheckFolderPath(...args);
  if (!original) throw new Error();
  return original;
}

export async function readEditedPage(...args: Parameters<typeof recheckFolderPath>) {
  const [recovery, , path] = args;
  const seen = recovery.edited.get(path);
  if (!seen || recovery.findings.get(path) !== 'edited') throw new Error();
  const page = (await recheckFolderPath(...args)).edited.get(path);
  if (!page || page.documentId !== seen.documentId || page.revisionId !== seen.revisionId || page.title !== seen.title)
    throw new Error();
  return { ...page, kind: 'edited' as const };
}
