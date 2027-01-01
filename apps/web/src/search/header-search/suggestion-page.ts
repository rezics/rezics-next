import { SEARCH_CURSOR_LIMIT } from '../visited-pages';
import { coverCrop } from '../../media/cover-crop';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { SubjectHit } from '../results';
import { admitSuggestionWorkContexts, suggestionWorkContextSchema } from '../suggestion-context';
import { quantityAmount } from '../quantity-amount';

export type NativeSuggestionPage = NonNullable<
  Awaited<ReturnType<KernelClient['subjects']['$suggest']['get']>>['data']
>;

/** The browser receives type labels without reading the definitions release. */
export type SuggestionResult = Omit<NativeSuggestionPage, 'subjects'> & {
  subjects: (NativeSuggestionPage['subjects'][number] & Pick<SubjectHit, 'summary' | 'facts'>)[];
  types: Record<string, Record<string, string>>;
};

const id = v.pipe(v.string(), v.uuid());
const textMap = v.record(v.string(), v.string());
const positiveInteger = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const cover = v.nullable(
  v.strictObject({
    media: id,
    width: positiveInteger,
    height: positiveInteger,
    placeholder: v.strictObject({ thumbhash: v.string(), color: v.string() }),
    variants: v.array(v.strictObject({ format: v.picklist(['avif', 'webp']), width: positiveInteger })),
    ...coverCrop,
    focalPoint: v.nullable(v.strictObject({ x: v.pipe(v.number(), v.finite()), y: v.pipe(v.number(), v.finite()) })),
    credit: v.strictObject({
      rightsHolder: v.string(),
      via: v.strictObject({ name: v.string(), url: v.string() }),
      license: v.string(),
      obligations: v.array(v.string()),
    }),
  }),
);
const summary: v.GenericSchema<NonNullable<NativeSuggestionPage['subjects'][number]['summary']>> = v.strictObject({
  id,
  type: v.string(),
  types: v.array(v.string()),
  label: v.nullable(v.strictObject({ value: v.string(), language: v.string() })),
  description: v.exactOptional(v.strictObject({ value: v.string(), language: v.string() })),
  creativeWork: v.boolean(),
  cover,
});
const fact = v.variant('kind', [
  v.strictObject({ kind: v.literal('item'), id, labels: textMap }),
  v.strictObject({ kind: v.literal('time'), year: v.pipe(v.number(), v.integer()) }),
  v.strictObject({ kind: v.literal('quantity'), amount: quantityAmount, unit: v.string() }),
  v.strictObject({ kind: v.literal('code'), value: v.string() }),
]);
const subject: v.GenericSchema<SuggestionResult['subjects'][number]> = v.strictObject({
  id,
  type: v.string(),
  labels: textMap,
  summary: v.nullable(summary),
  facts: v.exactOptional(v.record(v.string(), v.pipe(v.array(fact), v.maxLength(3)))),
  workContext: v.exactOptional(suggestionWorkContextSchema),
});
const nativeEnvelope = {
  subjects: v.pipe(v.array(subject), v.maxLength(10)),
  as_of: v.pipe(v.string(), v.isoTimestamp()),
};
const nativeSuggestionPage: v.GenericSchema<NativeSuggestionPage> = v.strictObject(nativeEnvelope);
const suggestionPage: v.GenericSchema<SuggestionResult> = v.strictObject({
  ...nativeEnvelope,
  types: v.record(v.string(), textMap),
});

/** Point reads have no search timestamp. Only explicit catalogue reads can advance. */
const pickerPage = v.strictObject({
  pickerTargets: v.exactOptional(v.record(v.string(), v.array(v.string()))),
  subjects: v.pipe(v.array(subject), v.maxLength(8)),
  types: v.record(v.string(), textMap),
  next: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(SEARCH_CURSOR_LIMIT))),
});

export type PickerPage = v.InferOutput<typeof pickerPage>;

export function parsePickerPage(value: unknown, exactId?: string, cursor?: string): PickerPage {
  const page = parsePage(pickerPage, value);
  if (
    (exactId && (page.next || page.subjects.some((item) => item.id.toLowerCase() !== exactId))) ||
    (cursor && page.next === cursor)
  )
    throw new TypeError('Unexpected picker result');
  return page;
}

function admitSuggestionIdentities(subjects: SuggestionResult['subjects']): void {
  const identities = new Set<string>();
  for (const subject of subjects) {
    const identity = subject.id.toLowerCase();
    if (
      identities.has(identity) ||
      (subject.summary !== null &&
        (subject.summary.id.toLowerCase() !== identity || subject.summary.type !== subject.type))
    ) {
      throw new TypeError('Malformed suggestion page');
    }
    identities.add(identity);
  }
  admitSuggestionWorkContexts(subjects);
}

function parsePage<T extends { subjects: SuggestionResult['subjects'] }>(
  schema: v.GenericSchema<T>,
  value: unknown,
): T {
  const parsed = v.safeParse(schema, value);
  if (!parsed.success) throw new TypeError('Malformed suggestion page');
  admitSuggestionIdentities(parsed.output.subjects);
  return parsed.output;
}

/** Admit the complete native suggestion page before BFF truncation or type-label enrichment. */
export function parseNativeSuggestionPage(value: unknown): NativeSuggestionPage {
  return parsePage(nativeSuggestionPage, value);
}

/** Validate the complete BFF page, including type labels, before the header can render a row from it. */
export function parseSuggestionPage(value: unknown): SuggestionResult {
  return parsePage(suggestionPage, value);
}
