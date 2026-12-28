import { pageDocumentReferences } from '@rezics/composition';
import type { DocumentNode } from '@rezics/document';
import type { Subject } from '../shared';
import { statementDocument } from '../documents';
import { instructionBlocks } from './steps';
import { readPublicSubjectDocument } from '../subject-queries';
import { publicPublicationStatements } from '../subject-metadata';

const property = 'schema:recipeInstructions';

export function recipeMethod(subject: Subject, locale: string) {
  const ref = pageDocumentReferences(subject, [property], locale)[0];
  const row = publicPublicationStatements(subject, property, undefined, locale)[0];
  if (ref && row?.id === ref.candidate) return { ...ref, row, recipe: subject.id, revision: subject.revision, locale };
}

export type Method = NonNullable<ReturnType<typeof recipeMethod>>;
export type ReadMethod = (id: string, signal: AbortSignal) => Promise<unknown>;

// A plain-text guide cannot silently omit a block, an inline object or a concealed direction.
function supported(node: DocumentNode, blocks: Set<string>): boolean {
  if (node.type === 'paragraph') {
    if (
      node.content?.some(
        (part) => !['text', 'hardBreak'].includes(part.type) || part.marks?.some((mark) => mark.type === 'strike'),
      )
    )
      return false;
    if (!node.content?.some((part) => part.text?.trim())) return true;
    return typeof node.attrs?.id === 'string' && blocks.delete(node.attrs.id);
  }
  return (
    ['doc', 'orderedList', 'bulletList', 'listItem', 'taskList', 'taskItem'].includes(node.type) &&
    (node.content ?? []).every((part) => supported(part, blocks))
  );
}

export async function readSteps(method: Method, signal: AbortSignal, read?: ReadMethod) {
  const { document: documentId, language, recipe, row, locale } = method;
  const response = read ? undefined : await readPublicSubjectDocument({ data: { documentId, locale }, signal });
  const value = read ? await read(documentId, signal) : response?.ok ? response.document : undefined;
  const body = statementDocument(recipe, row, { [row.id]: value });
  if (!body) throw new Error('Recipe instructions unavailable');
  const blocks = instructionBlocks(body, language);
  return supported(body.doc, new Set(blocks.keys())) ? [...blocks.values()] : [];
}
