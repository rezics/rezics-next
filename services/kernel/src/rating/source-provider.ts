export {
  SOURCE_OBSERVATION_PAYLOAD_VERSION,
  sourceObservation,
  type SourceObservation,
} from '@rezics/definitions/source-statistic-observation';

/** Admission is provider policy; a configured fence alias never selects a profile. */
export const SOURCE_PROVIDERS = {
  // Existing VNDB callers carry their own scale and record keys. Keep that wire contract.
  vndb: {
    record: (id: string) => id.length > 0,
    scale: (min: number, max: number) => min >= 0 && max <= 4096 && max > min,
  },
  // Bangumi converters use String(positive safe integer), never URLs, prefixes or padded IDs.
  bangumi: {
    record: (id: string) => /^[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id)),
    scale: (min: number, max: number) => min === 0 && max === 10,
  },
} as const;
export type SourceProvider = keyof typeof SOURCE_PROVIDERS;
export const SOURCE_PROVIDER_IDS = Object.freeze(Object.keys(SOURCE_PROVIDERS) as SourceProvider[]);
export function sourceProvider(value: string) {
  return Object.hasOwn(SOURCE_PROVIDERS, value) ? SOURCE_PROVIDERS[value as SourceProvider] : null;
}
