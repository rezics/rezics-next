import { aboutPostPath } from '@rezics/definitions/about-post';
import { exactRevisionHref, isExactRevisionCitation } from '../../threads/exact-revision-href';
import { isStatementRecord, type StatementInput } from './statement-editor-contract';

export function introductionFields(draft: StatementInput) {
  const content = draft.value.type === 'value' ? draft.value.content : undefined;
  const record = isStatementRecord(content) ? content : {};
  return {
    text: typeof record.text === 'string' ? record.text : '',
    language: typeof record.language === 'string' ? record.language : '',
  };
}

/** Only a shared link from this site or the stored path can identify a revision. */
function revisionPath(input: string, origin: string) {
  const href = input.startsWith('/') ? origin + input : input;
  return isExactRevisionCitation(href, origin) ? href.slice(href.indexOf('/posts/', origin.length)) : input;
}

function dedicatedCitation(draft: StatementInput, path: string, origin: string) {
  const [reference] = draft.references;
  const part = reference?.parts[0];
  if (draft.references.length !== 1 || reference?.parts.length !== 1 || part?.property.id !== 'schema:url') return false;
  const value = part.value.type === 'value' ? part.value.content : undefined;
  return value === '' ||
    (typeof value === 'string' && isExactRevisionCitation(value, origin) && revisionPath(value, origin) === path);
}

export function changeIntroductionLink(
  draft: StatementInput,
  input: string,
  origin: string,
  locale: string,
): StatementInput {
  const previous = introductionFields(draft);
  const text = revisionPath(input.trim(), origin);
  const next: StatementInput = { ...draft, value: { type: 'value', content: { ...previous, text } } };
  // Keep grouped or separately entered evidence intact. Only the dedicated revision citation follows the link.
  if (draft.references.length && !dedicatedCitation(draft, previous.text, origin)) return next;
  // Parsing the path is independent of the language the contributor will supply.
  const identity = aboutPostPath(text);
  if (!identity && !draft.references.length) return next;
  const citation = identity ? origin + exactRevisionHref(identity, locale) : '';
  next.references = [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: citation } }] }];
  return next;
}
