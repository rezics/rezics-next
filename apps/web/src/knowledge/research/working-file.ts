import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import * as v from 'valibot';
import { referenceAddressLimit, sharedPublicationSources, sharedSourceLimit } from '../public-reference';
import { researchTextLimits } from './draft';
import { duplicate, sourceHref, type Source } from './evidence';

export type WorkingComparison = { claim: string; conclusion: string; sources: Source[] };

// Allow for escaping every character of the writing and four individually encoded addresses.
export const workingFileLimit = 80 * 1024;
const format = 'rezics-research-v1';
const writing = (limit: number) => v.pipe(v.string(), v.maxLength(limit), v.regex(/^[^\u0000\r]*$/u));
const file = v.strictObject({
  format: v.literal(format),
  claim: v.pipe(writing(researchTextLimits.claim), v.regex(/^[^\n]*$/u)),
  conclusion: writing(researchTextLimits.conclusion),
  sources: v.pipe(
    v.array(
      v.strictObject({
        path: v.pipe(v.string(), v.maxLength(referenceAddressLimit)),
        finding: v.nullable(v.picklist(['supports', 'challenges', 'unclear'])),
        comment: writing(researchTextLimits.comment),
      }),
    ),
    v.maxLength(sharedSourceLimit),
  ),
});

export function decodeWorkingFile(bytes: Uint8Array, locale: string): WorkingComparison {
  const input = v.parse(file, parseCatalogueJson(bytes, workingFileLimit), { abortEarly: true });
  const { claim, conclusion } = input;
  const sources: Source[] = [];
  for (const { path, comment, finding } of input.sources) {
    // Each pin has its own address budget. The combined URL need not fit in a share link.
    const request = sharedPublicationSources('1|' + path, locale)?.[0];
    if (!request || duplicate(sources, request)) throw new Error('Invalid research citation');
    sources.push({ request, comment, ...(finding ? { previousFinding: finding } : {}) });
  }
  if (!sources.length && !claim && !conclusion) throw new Error('Empty research file');
  return { claim, conclusion, sources };
}

export async function readWorkingFile(input: File, locale: string) {
  if (input.size > workingFileLimit) throw new Error('Research file too large');
  return decodeWorkingFile(new Uint8Array(await input.arrayBuffer()), locale);
}

export function workingFile({ claim, conclusion, sources }: WorkingComparison, locale: string) {
  try {
    const rows = sources.map(({ request, comment, finding, previousFinding }) => ({
      path: sourceHref(request),
      finding: finding ?? previousFinding ?? null,
      comment,
    }));
    const text = JSON.stringify({ format, claim, conclusion, sources: rows }, null, 2);
    const bytes = new TextEncoder().encode(text);
    decodeWorkingFile(bytes, locale);
    return {
      state: 'ready' as const,
      bytes,
      text,
      mediaType: 'application/json',
      filename: 'research-' + Date.now() + '.json',
    };
  } catch {
    return null;
  }
}
