/** Copy condition and inventory DTOs mounted beside the generated copies routes. Loan contracts derive from the
 * generated copy-loans route in index.ts, so this module carries no loan types. The write patch and display unions
 * come from the generated copy-condition declarations; editing and inventory shapes have no generated declaration yet.
 */
import type {
  CopyConditionDisplay as GeneratedCopyConditionDisplay,
  CopyConditionPatch as GeneratedCopyConditionPatch,
} from './kernel/library/copy-condition.ts';

export const COPY_CONDITION_VALUES = [
  'unknown',
  'mint',
  'near_mint',
  'very_good_plus',
  'very_good',
  'good',
  'fair',
  'poor',
] as const;

export type CopyConditionValue = (typeof COPY_CONDITION_VALUES)[number];
export type CopyConditionPatch = GeneratedCopyConditionPatch;
export type CopyConditionDisplay = GeneratedCopyConditionDisplay;

export type CopyConditionChoice = { id: CopyConditionValue; label: string; description: string };
export type CopyConditionEditing =
  | { state: 'supported'; currentness: 'current'; choices: readonly CopyConditionChoice[] }
  | {
      state: 'unavailable';
      currentness: 'current' | 'retired' | 'unavailable';
      reason: 'unsupported' | 'unrecognized_vocabulary' | 'retired' | 'current_source_unavailable';
    };

export type CopyConditionPresentation = {
  mediaCondition: CopyConditionDisplay;
  packagingCondition: CopyConditionDisplay;
  conditionEditing: CopyConditionEditing;
};

export type CopyInventoryChoice = {
  id: string;
  label: string;
  labelLanguage?: string;
  meaning: 'available' | 'unsupported' | 'unavailable';
};
export type CopyInventoryFacet = { state: 'available' | 'unavailable'; choices: CopyInventoryChoice[] };
export type CopyInventoryOptions = { kinds: CopyInventoryFacet; statuses: CopyInventoryFacet };

/** Owner-only references on the mounted Copy operations. No account credentials. */
export type CopyPlatformFields = {
  platformId?: string | null;
  externalItemId?: string | null;
  platformAccount?: string | null;
};

type CopyResult<Value> = Value extends { copies: (infer Item)[] }
  ? Omit<Value, 'copies'> & { copies: (Item & CopyPlatformFields & { platformLabel?: string })[] }
  : Value extends { copy: infer Item }
    ? Omit<Value, 'copy'> & { copy: Item & CopyPlatformFields }
    : Value;

type WithPlatform<Route> = Route extends { response: infer Response }
  ? {
      [K in keyof Route]: K extends 'response'
        ? { [Code in keyof Response]: CopyResult<Response[Code]> }
        : K extends 'body'
          ? Route[K] extends { location?: string | null }
            ? Route[K] & CopyPlatformFields
            : Route[K]
          : K extends 'query'
            ? Route[K] extends { location?: string }
              ? Route[K] & { platformId?: string }
              : Route[K]
            : Route[K];
    }
  : { [K in keyof Route]: WithPlatform<Route[K]> };

export type CopyRoutes<Routes> = Routes extends { get: { query: infer Query } }
  ? 'platformId' extends keyof Query
    ? Routes
    : WithPlatform<Routes>
  : Routes;
