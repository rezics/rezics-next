import type { StudioResult } from './contract';
import {
  hostedOpeningRevisionId,
  sameHostedTarget,
  type HostedDocumentTarget,
  type HostedOwnedBook,
} from './hosted-contract';
import { matchesImportTarget, type HostedImportCreate, type HostedImportDestination } from './hosted-import-write';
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

  return { destination, create, confirm };
}
