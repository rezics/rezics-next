import { diagnoseText, formatText, literalText } from '../../../../packages/search-text/src/index.ts';
import { usesQueryTextOperators } from './query-text-operators';
import type { SearchLoaderDeps } from './search-params';

// A small, inspectable grammar for explicit requests. Leave operators, titles and ambiguous exclusions alone.
const request =
  /^(?:(?:我)?(?:想|希望)(?:看|找|搜)(?:看|一?[些点點])?(?:关于|關於)?|(?:show me|find me|i (?:want|would like) to (?:read|see|find)|i'm looking for)\s+(?:some |something about )?)/iu;
const exclusion =
  /,?\s+(?:(?:but )?not|without|excluding|except|sans|ohne|sin)\s+|[，,、]?\s*(?:但(?:是)?|不过|不過)?(?:不要|不含|排除|不想看)\s*/iu;
const books = /^(?:books? (?:about|on)|livres? sur|bücher über|libros? sobre)\s+(.+)$|^(.+?)的[书書](?:籍)?$/iu;

export function refineSearch(state: SearchLoaderDeps): SearchLoaderDeps | undefined {
  const text = state.query.trim();
  if (!text || state.cursor || state.invalidInput || usesQueryTextOperators(text)) return;
  const stripped = text.replace(request, '').trim();
  const parts = stripped.split(exclusion);
  if (parts.length > 2) return;
  const [positive, negative] = parts;
  const book = positive?.match(books);
  if (text === stripped && !book && !negative) return;
  if (book && ((state.type && state.type !== 'schema:Book') || state.kinds?.some((k) => k !== 'schema:Book'))) return;
  const include = (book?.[1] ?? book?.[2] ?? positive)?.trim();
  const exclude = negative?.trim();
  if (
    !include ||
    (parts.length === 2 && !exclude) ||
    include === exclude ||
    /[，,、。;；?!？！]/u.test(include + (exclude ?? '')) ||
    diagnoseText(include, 'literal') ||
    (exclude && diagnoseText(exclude, 'literal'))
  )
    return;
  const query = exclude
    ? formatText({ kind: 'and', children: [literalText(include), { kind: 'not', child: literalText(exclude) }] })
    : include;
  if (diagnoseText(query, 'advanced')) return;
  return { ...state, query, ...(exclude && { syntax: 'advanced' }), ...(book && { type: 'schema:Book' }) };
}
