import { candidateContext } from './candidate-context';
import { referenceId as uuid } from '../../subject/pasted-reference';

export type ValueAddress = {
  id: string;
  property: string;
  statement: string;
  context?: string;
  realm?: string;
  /** Original relation window. Candidate pagination uses a separate cursor. */
  relationCursor?: string;
};
export type ValueRequest = ValueAddress & {
  locale: string;
  cursor?: string;
  session?: string;
  expectedReader?: string | null;
};

export function valueRequest(value: unknown): ValueRequest {
  if (!value || typeof value !== 'object') throw new Error('Invalid value address');
  const input = value as Record<string, unknown>;
  if (
    typeof input.id !== 'string' ||
    !uuid.test(input.id) ||
    typeof input.statement !== 'string' ||
    !uuid.test(input.statement) ||
    (input.context !== undefined && (typeof input.context !== 'string' || !uuid.test(input.context))) ||
    (input.relationCursor !== undefined &&
      (typeof input.relationCursor !== 'string' ||
        !input.relationCursor ||
        input.relationCursor.length > 4096 ||
        /[\u0000-\u001f\u007f]/u.test(input.relationCursor) ||
        !input.context)) ||
    (input.realm !== undefined &&
      (typeof input.realm !== 'string' ||
        !uuid.test(input.realm) ||
        input.realm !== input.realm.toLowerCase() ||
        input.context === undefined ||
        input.context === candidateContext ||
        input.cursor !== undefined ||
        input.session !== undefined)) ||
    typeof input.property !== 'string' ||
    !input.property ||
    input.property.length > 256 ||
    typeof input.locale !== 'string' ||
    input.locale.length > 35 ||
    (input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 8192)) ||
    (input.session !== undefined && (typeof input.session !== 'string' || input.session.length > 16384)) ||
    (input.expectedReader !== undefined &&
      input.expectedReader !== null &&
      (typeof input.expectedReader !== 'string' || !uuid.test(input.expectedReader)))
  )
    throw new Error('Invalid value address');
  return {
    id: input.id,
    statement: input.statement,
    property: input.property,
    locale: input.locale,
    ...(typeof input.context === 'string' ? { context: input.context } : {}),
    ...(typeof input.relationCursor === 'string' ? { relationCursor: input.relationCursor } : {}),
    ...(typeof input.realm === 'string' ? { realm: input.realm } : {}),
    ...(typeof input.cursor === 'string' ? { cursor: input.cursor } : {}),
    ...(typeof input.session === 'string' ? { session: input.session } : {}),
    ...(input.expectedReader !== undefined ? { expectedReader: input.expectedReader as string | null } : {}),
  };
}

export const valueField = /^[a-zA-Z][\w-]*:[\w.-]+$/;
export const valueFieldPrefix = '#field-evidence=';
export const valueCitations = '#value-citations';

export function valueEvidenceFragment(hash: string) {
  if (!hash.startsWith(valueFieldPrefix) || hash.length > valueFieldPrefix.length + 256 + 65) return;
  const [property, token, extra] = hash.slice(valueFieldPrefix.length).split('~');
  if (!property || !valueField.test(property) || !token || !/^[a-f0-9]{64}$/.test(token) || extra !== undefined) return;
  return { property, token };
}
