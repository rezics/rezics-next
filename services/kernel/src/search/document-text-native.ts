import {
  readCurrentContentDocument,
  type CurrentContentDocumentRequest,
  type CurrentContentDocumentRuntime,
} from '../content/adapters/subject-document.ts';
import { CONTENT_DOCUMENT_BYTES } from '../content/contract/index.ts';
import type { ReadContext } from '../content/reads.ts';
import type { PageDocumentReference } from '@rezics/composition';
import type { DocumentTextRead, DocumentTextView, PublicDocumentTextSource } from './document-text.ts';

type BoundedDocumentRead = (
  dependencies: CurrentContentDocumentRuntime,
  request: Required<CurrentContentDocumentRequest>,
) => Promise<{ document: DocumentTextView } | null>;

/**
 * Compose Content's bounded body reader with the current native selection and rights fence.
 * The current probe is supplied by the native owners so it can check subject selection and
 * document rights without loading bodies a second time.
 */
export function createPublicDocumentTextSource(
  input: Readonly<{
    dependencies: CurrentContentDocumentRuntime;
    context: ReadContext;
    current: PublicDocumentTextSource['current'];
    read?: BoundedDocumentRead;
  }>,
): PublicDocumentTextSource {
  const boundedRead = input.read ?? readCurrentContentDocument;
  const read = async ({
    subject,
    reference,
    maxSourceBytes,
  }: Parameters<PublicDocumentTextSource['read']>[0]): Promise<DocumentTextRead> => {
    if (!Number.isSafeInteger(maxSourceBytes) || maxSourceBytes < 1 || maxSourceBytes > CONTENT_DOCUMENT_BYTES)
      return { status: 'unavailable' };
    try {
      const result = await boundedRead(input.dependencies, {
        id: reference.document,
        actor: input.context.actor,
        deadline: input.context.deadline,
        maxSourceBytes,
      });
      if (!result || !currentReference(result.document, subject, reference)) return { status: 'unavailable' };
      return { status: 'public', document: result.document };
    } catch {
      return { status: 'unavailable' };
    }
  };
  return {
    read,
    current: input.current,
  };
}

function currentReference(document: DocumentTextView, subject: string, reference: PageDocumentReference): boolean {
  return (
    document.availability === 'available' &&
    document.subjectId === subject &&
    document.id === reference.document &&
    document.candidateId === reference.candidate &&
    document.digest === reference.digest &&
    document.language === reference.language &&
    Number.isSafeInteger(document.revision) &&
    document.revision >= 1
  );
}
