import type { FilterDocument } from '@rezics/filter';
import { classifySubjectInput } from '../subject/pasted-reference';

/** A field either requires its complete predicate or asks for choices within current Search access. */
export function pickerSuggestionRequest(
  text: string,
  locale: string,
  target: FilterDocument | 'work' | 'subject' = 'subject',
) {
  const input = classifySubjectInput(text, globalThis.location?.origin ?? 'https://rezics.com');
  if (input.kind === 'invalid') return;
  const exactId = input.kind === 'exact' ? input.subjectId : undefined;
  const scope =
    typeof target === 'string' ? `picker=${target}` : `filter=${encodeURIComponent(JSON.stringify(target))}`;
  return {
    href: `/api/search/suggestions?q=${encodeURIComponent(exactId ?? text)}&locale=${encodeURIComponent(locale)}&${scope}`,
    exactId,
    matches: ({ id }: { id: string }) => !exactId || id.toLowerCase() === exactId,
  };
}
