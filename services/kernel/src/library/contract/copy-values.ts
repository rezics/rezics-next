/** Library vocabulary, independent of catalogue labels, sellers and valuations. */
export const COPY_CONDITION_VOCABULARY = 'physical-v1';
export const COPY_CONDITION_CHOICES = Object.freeze([
  Object.freeze({ id: 'unknown', label: 'Unknown', description: 'Assessed without a known grade.' }),
  Object.freeze({ id: 'mint', label: 'Mint', description: 'No observable wear or defects.' }),
  Object.freeze({ id: 'near_mint', label: 'Near mint', description: 'Almost no observable wear.' }),
  Object.freeze({ id: 'very_good_plus', label: 'Very good plus', description: 'Minor observable wear.' }),
  Object.freeze({ id: 'very_good', label: 'Very good', description: 'Noticeable wear, still fully usable.' }),
  Object.freeze({ id: 'good', label: 'Good', description: 'Substantial wear, still usable.' }),
  Object.freeze({ id: 'fair', label: 'Fair', description: 'Damage limits ordinary use.' }),
  Object.freeze({ id: 'poor', label: 'Poor', description: 'Severe damage prevents ordinary use.' }),
] as const);

export type CopyConditionValue = (typeof COPY_CONDITION_CHOICES)[number]['id'];
export type CopyConditionField = 'mediaCondition' | 'packagingCondition';
export type CopyConditionPatch = Readonly<{
  mediaCondition?: CopyConditionValue | null;
  packagingCondition?: CopyConditionValue | null;
}>;

export const MAX_COPY_FILTER_OPTIONS = 64;
export const COPY_FILTER_OPTION_QUERY_LIMIT = 65;
export const MAX_COPY_FILTER_OPTIONS_BYTES = 65_536;
export const COPY_DEFAULT_LIMIT = 20;
export const COPY_MAX_LIMIT = 100;

// A private owner answer, independent of store transactions and free-text source.
export const COPY_PURCHASE_ANSWERS = ['purchased', 'other', null] as const;
export type CopyPurchase = (typeof COPY_PURCHASE_ANSWERS)[number];
export function isCopyPurchase(value: unknown): value is CopyPurchase {
  return COPY_PURCHASE_ANSWERS.some((answer) => answer === value);
}

export type CopyPageOptions = {
  purchaseSummary?: boolean;
  cursor?: string;
  limit?: number;
  subjectId?: string;
  platformId?: string;
  kind?: string;
  status?: string;
  /** Omitted selects any location. Null selects only copies with no saved location. */
  location?: string | null;
};
export type CopyFields = {
  status: string;
  platformId?: string | null;
  externalItemId?: string | null;
  platformAccount?: string | null;
  location: string | null;
  source: string | null;
  purchase: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
};
export type CopyInput = CopyFields &
  CopyConditionPatch & {
    subjectId: string;
    kind: string;
  };
export type CopyPatch = { revision: number } & Partial<CopyFields> & CopyConditionPatch;

export class CopyInvalidError extends Error {
  constructor(readonly field: string) {
    super(`Invalid copy field: ${field}`);
    this.name = 'CopyInvalidError';
  }
}
export class CopyConflictError extends Error {
  constructor() {
    super('Copy revision conflicts');
    this.name = 'CopyConflictError';
  }
}

export type CopyConditionDisplay = Readonly<
  | { state: 'not_recorded' }
  | { state: 'unavailable' }
  | { state: 'cleared' }
  | { state: 'recorded'; id: CopyConditionValue; label: string }
>;

export type CopyConditionEditing = Readonly<
  | {
      state: 'supported';
      currentness: 'current';
      choices: readonly Readonly<{ id: CopyConditionValue; label: string; description: string }>[];
    }
  | {
      state: 'unavailable';
      currentness: 'current' | 'retired' | 'unavailable';
      reason: 'unsupported' | 'unrecognized_vocabulary' | 'retired' | 'current_source_unavailable';
    }
>;

/** Opt-in private owner detail. Accepting identities and pins never enter this DTO. */
export type CopyPresentation = Readonly<{
  meaning: 'known' | 'unknown' | 'unavailable';
  kindLabel?: string;
  kindLabelLanguage?: string;
  statusLabel?: string;
  statusLabelLanguage?: string;
  statusEditing: Readonly<
    | { state: 'supported'; statuses: readonly Readonly<{ id: string; label: string; labelLanguage: string }>[] }
    | { state: 'unsupported' | 'unavailable' }
  >;
  mediaCondition: CopyConditionDisplay;
  packagingCondition: CopyConditionDisplay;
  conditionEditing: CopyConditionEditing;
}>;

export type CopyInventoryChoice = Readonly<{
  id: string;
  label: string;
  labelLanguage?: string;
  meaning: 'available' | 'unsupported' | 'unavailable';
}>;
export type CopyInventoryFacet = Readonly<{
  state: 'available' | 'unavailable';
  choices: readonly CopyInventoryChoice[];
}>;
export type CopyInventory = Readonly<{
  kinds: CopyInventoryFacet;
  statuses: CopyInventoryFacet;
}>;
export type CopyInventoryValue = Readonly<{
  dimension: 'kind' | 'status';
  id: string;
  copyId: string;
  copyKind: string | null;
  profilePin: unknown;
}>;
