import type { ClientKernel } from './kernel/http/kernel.ts';
import type { CopyConditionValue } from './kernel/library/contract/index.ts';

export type { CopyConditionDisplay, CopyConditionPatch, CopyConditionValue } from './kernel/library/contract/index.ts';

export const COPY_CONDITION_VALUES = [
  'unknown',
  'mint',
  'near_mint',
  'very_good_plus',
  'very_good',
  'good',
  'fair',
  'poor',
] as const satisfies readonly CopyConditionValue[];

type Copies = ClientKernel['~Routes']['v1']['copies'];
type Copy = Copies[':copyId']['get']['response'][200]['copy'];
export type CopyPlatformFields = Pick<Copy, 'platformId' | 'externalItemId' | 'platformAccount'>;
export type CopyInventoryOptions = Copies['get']['response'][200]['filterOptions'];
export type CopyConditionPresentation = Pick<
  NonNullable<Copy['presentation']>,
  'mediaCondition' | 'packagingCondition' | 'conditionEditing'
>;
export type CopyConditionEditing = CopyConditionPresentation['conditionEditing'];
export type CopyConditionChoice = Extract<CopyConditionEditing, { state: 'supported' }>['choices'][number];
