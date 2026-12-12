import {
  boardDefinition,
  documentVersion,
  normalizeDocument,
  withDocumentIds,
  type DocumentSnapshot,
  type SubjectBoard,
} from '@rezics/document';
import { instantiateTemplate, prepareTemplate, type TemplateDefinition } from '@rezics/document/templates';
import type { TemplateSource } from '@rezics/document/template-library';
import { detailHref } from '../templates/address';
import { parseTemplateJson } from '../templates/portable';

/** A pasted object must fill this exact definition successfully before it can replace local answers. */
export function readTemplateAnswers(definition: TemplateDefinition, source: string): Record<string, unknown> | null {
  const parsed = parseTemplateJson(source);
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') return null;
  try {
    instantiateTemplate(definition, parsed as Record<string, unknown>);
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function boardTemplate(board: SubjectBoard, fallback: string): TemplateDefinition {
  return prepareTemplate({
    version: documentVersion,
    profile: 'blocks',
    doc: withDocumentIds({
      type: 'doc',
      content: [
        { type: 'extensionBlock', attrs: { definition: boardDefinition, version: '1', payload: board, fallback } },
      ],
    }),
  });
}

/** A citation remains ordinary editable content if a later reader loses access to the source. */
export function citeTemplate(
  body: DocumentSnapshot,
  source: TemplateSource,
  origin: string,
  locale: string,
  text: string,
): DocumentSnapshot {
  const href = new URL(detailHref(locale, source.id, source.revision), origin).href;
  return normalizeDocument({
    ...body,
    doc: withDocumentIds({
      ...body.doc,
      content: [
        ...body.doc.content!,
        { type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }] },
      ],
    }),
  });
}
