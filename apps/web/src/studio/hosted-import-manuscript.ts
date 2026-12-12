import type { StudioResult } from './contract';
import {
  hostedOpeningRevisionId,
  sameHostedSource,
  sameHostedTarget,
  type HostedOutlineWindowNative,
  type HostedDocumentTarget,
  type HostedOwnedBook,
} from './hosted-contract';
import {
  matchesImportTarget,
  type HostedImportCreate,
  type HostedImportDestination,
  type HostedImportRead,
} from './hosted-import-write';
import type { ManuscriptPort } from './manuscript-contract';

type Author = Pick<ManuscriptPort<[]>, 'readDocument' | 'createDocument'>;

/** A fresh private owner admission is required for each operation, including retries. */
export function manuscriptImport(author: Author, { item, viewer }: HostedOwnedBook, signal: AbortSignal) {
  const { catalogueId } = item;
  const address = { expectedViewer: viewer, catalogueId };
  const unavailable = {
    ok: false,
    error: { kind: 'unavailable', message: 'The exact private manuscript could not be confirmed.' },
  } as const;

  async function destination(): Promise<StudioResult<HostedImportDestination>> {
    const opening = await author.readDocument({ ...address, documentId: catalogueId }, signal);
    if (!opening.ok) return opening;
    const current = opening.value;
    if (
      current.authorId !== viewer.accountId ||
      current.catalogueId !== catalogueId ||
      current.documentId !== catalogueId ||
      current.visibility !== 'draft' ||
      current.revisionId !== hostedOpeningRevisionId(item) ||
      current.headRevisionId !== current.revisionId
    )
      return unavailable;
    return {
      ok: true,
      value: {
        headRevisionId: item.headRevisionId,
        placeId: null,
        licence: current.licence,
        subjectIds: current.subjectIds,
      },
    };
  }

  async function create(input: HostedImportCreate): Promise<StudioResult<HostedDocumentTarget>> {
    // The native command verifies the canonical body digest before returning its receipt.
    const receipt = await author.createDocument(
      {
        ...address,
        idempotencyKey: input.createKey,
        body: { title: input.title, body: input.document, licence: input.licence, subjectIds: input.subjectIds },
      },
      signal,
    );
    if (!receipt.ok) return receipt;
    if (!matchesImportTarget(item, receipt.value))
      return { ok: false, error: { kind: 'uncertain', message: 'The saved chapter could not be confirmed.' } };
    return receipt;
  }

  async function confirm(target: HostedDocumentTarget): Promise<StudioResult<HostedDocumentTarget>> {
    if (!matchesImportTarget(item, target)) return unavailable;
    const { documentId, revisionId } = target;
    const exact = await author.readDocument({ ...address, documentId, revisionId }, signal);
    if (!exact.ok) return exact;
    if (
      exact.value.authorId !== viewer.accountId ||
      exact.value.visibility !== 'draft' ||
      !sameHostedTarget(target, exact.value)
    )
      return unavailable;
    return { ok: true, value: target };
  }

  /** Only an explicit continuation after a stale append needs to reconcile a saved chapter. */
  async function resume(
    outline: HostedOutlineWindowNative,
    { target, page }: NonNullable<HostedImportRead['resume']>,
  ): Promise<StudioResult<HostedImportDestination>> {
    if (page && page.headRevisionId !== item.headRevisionId)
      return { ok: false, error: { kind: 'stale', message: 'The Book changed while checking the outline.' } };
    const current = await destination();
    if (!current.ok) return current;
    const saved = await confirm(target);
    if (!saved.ok) return saved;
    const revision = {
      catalogueId,
      kind: 'structure' as const,
      revisionId: item.headRevisionId,
      sourceRevisionId: null,
    };
    const cursor = page?.cursor ?? null;
    const window = await outline.readOutlineWindow({ revision, cursor }, signal);
    if (!window.ok) return window;
    if (signal.aborted) return unavailable;
    for (const row of window.value.items) {
      if (row.kind !== 'chapter') continue;
      if (row.availability !== 'available') return unavailable;
      if (!sameHostedSource(row.target, target)) continue;
      if (row.parentId !== null || !sameHostedTarget(row.target, target))
        return { ok: false, error: { kind: 'invalid', message: 'Review the chapter already in the outline.' } };
      return { ok: true, value: { ...current.value, pinned: { target, title: row.title } } };
    }
    const { nextCursor } = window.value;
    if (nextCursor === null) return current;
    if (nextCursor === cursor) return unavailable;
    return { ok: true, value: { ...current.value, nextCursor } };
  }

  return { destination, create, confirm, resume };
}
